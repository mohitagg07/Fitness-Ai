"""
Prediction Engine — VYRN

Ordinary least-squares regression over real logged history (bodyweight from
progress_metrics and weekly best lift sets from exercise_logs). Every output
is tied to an explicit athlete-local as-of date, reports R² and sample size,
and is bounded to 12 weeks. It is a trend description, not an ETA or promise.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from math import isfinite

from services.timezone import local_day_start_utc, local_today, safe_zoneinfo

MIN_POINTS = 4
MAX_PROJECTION_WEEKS = 12


def _linreg(xs: list[float], ys: list[float]) -> tuple[float, float, float]:
    """Ordinary least squares. Returns (slope, intercept, r_squared)."""
    n = len(xs)
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    ss_xy = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
    ss_xx = sum((x - mean_x) ** 2 for x in xs)
    if ss_xx == 0:
        return 0.0, mean_y, 0.0
    slope = ss_xy / ss_xx
    intercept = mean_y - slope * mean_x
    predicted = [slope * x + intercept for x in xs]
    ss_res = sum((y - p) ** 2 for y, p in zip(ys, predicted))
    ss_tot = sum((y - mean_y) ** 2 for y in ys)
    r_squared = 1 - (ss_res / ss_tot) if ss_tot > 0 else 0.0
    return slope, intercept, r_squared


def _confidence_from_r2(r_squared: float, n_points: int) -> str:
    if r_squared >= 0.6 and n_points >= 6:
        return "High"
    if r_squared >= 0.3 and n_points >= 4:
        return "Medium"
    return "Low"


def _timestamp_local_date(value: object, timezone_name: str) -> date | None:
    """Interpret timestamp columns in the athlete's timezone, not UTC's date."""
    try:
        raw = str(value)
        timestamp = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if timestamp.tzinfo is None:
            # Database timestamps without an offset are stored as UTC by the
            # API contract; make that assumption explicit before conversion.
            timestamp = timestamp.replace(tzinfo=timezone.utc)
        return timestamp.astimezone(safe_zoneinfo(timezone_name)).date()
    except (TypeError, ValueError, OverflowError):
        return None


def _project_series(
    points: list[tuple[date, float]],
    unit_label: str,
    target_day: date | None = None,
) -> dict:
    """Fit a trend to ascending, unique-date points and project from target_day."""
    if len(points) < MIN_POINTS:
        return {
            "has_data": False,
            "reason": f"Need at least {MIN_POINTS} logged points — currently {len(points)}.",
        }

    ordered = sorted(points, key=lambda point: point[0])
    first_date = ordered[0][0]
    xs = [(day - first_date).days for day, _ in ordered]
    ys = [value for _, value in ordered]
    slope_per_day, intercept, r_squared = _linreg(xs, ys)
    weekly_rate = round(slope_per_day * 7, 2)
    confidence = _confidence_from_r2(r_squared, len(ordered))

    as_of = target_day or local_today("UTC")
    today_x = (as_of - first_date).days
    last_actual = ys[-1]

    projections = []
    for weeks_out in (4, 8, 12):
        if weeks_out > MAX_PROJECTION_WEEKS:
            continue
        future_x = today_x + weeks_out * 7
        value = round(slope_per_day * future_x + intercept, 1)
        projections.append({"weeks": weeks_out, "value": value, "unit": unit_label})

    return {
        "has_data": True,
        "n_points": len(ordered),
        "weekly_rate": weekly_rate,
        "unit": unit_label,
        "r_squared": round(r_squared, 2),
        "confidence": confidence,
        "last_actual": last_actual,
        "last_actual_date": str(ordered[-1][0]),
        "as_of_date": str(as_of),
        "projections": projections,
    }


def predict_bodyweight_trend(
    user_id: str,
    days: int = 56,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> dict:
    """Regression over daily means of real progress_metrics.weight_kg entries."""
    from db.supabase_client import get_supabase

    today = target_date or local_today(timezone_name)
    cutoff = today - timedelta(days=days)
    sb = get_supabase()
    res = (
        sb.table("progress_metrics")
        .select("recorded_date, weight_kg")
        .eq("user_id", user_id)
        .gte("recorded_date", str(cutoff))
        .not_.is_("weight_kg", "null")
        .order("recorded_date")
        .execute()
    )

    # Multiple measurements on one day should not overweight that day in the
    # regression. Date-only values are treated as the athlete's logged date.
    daily_values: dict[date, list[float]] = {}
    for row in res.data or []:
        try:
            recorded_day = date.fromisoformat(str(row.get("recorded_date"))[:10])
            weight = float(row.get("weight_kg"))
        except (TypeError, ValueError):
            continue
        if recorded_day < cutoff or recorded_day > today or weight <= 0 or not isfinite(weight):
            continue
        daily_values.setdefault(recorded_day, []).append(weight)

    points = [
        (day, sum(values) / len(values))
        for day, values in daily_values.items()
        if values
    ]
    return _project_series(points, "kg", today)


def predict_lift_trend(
    user_id: str,
    exercise_name: str,
    days: int = 84,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> dict:
    """Regression over weekly best working sets, grouped by athlete-local week."""
    from db.supabase_client import get_supabase

    today = target_date or local_today(timezone_name)
    cutoff_day = today - timedelta(days=days)
    cutoff_utc = local_day_start_utc(timezone_name, cutoff_day).isoformat()
    sb = get_supabase()
    res = (
        sb.table("exercise_logs")
        .select("weight_kg, logged_at, is_warmup")
        .eq("user_id", user_id)
        .ilike("exercise_name", f"%{exercise_name}%")
        .gte("logged_at", cutoff_utc)
        .order("logged_at")
        .execute()
    )

    weekly_best: dict[str, float] = {}
    for row in res.data or []:
        if row.get("is_warmup") is True:
            continue
        logged_day = _timestamp_local_date(row.get("logged_at"), timezone_name)
        try:
            weight = float(row.get("weight_kg"))
        except (TypeError, ValueError):
            continue
        if (
            logged_day is None
            or logged_day < cutoff_day
            or logged_day > today
            or weight <= 0
            or not isfinite(weight)
        ):
            continue
        monday = logged_day - timedelta(days=logged_day.weekday())
        key = str(monday)
        weekly_best[key] = max(weekly_best.get(key, 0.0), weight)

    points = sorted((date.fromisoformat(day), value) for day, value in weekly_best.items())
    return _project_series(points, "kg", today)


def _top_logged_exercise(
    user_id: str,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> str | None:
    """Pick the most-logged non-warmup exercise in the prior 90 local days."""
    from db.supabase_client import get_supabase

    today = target_date or local_today(timezone_name)
    cutoff_day = today - timedelta(days=90)
    cutoff_utc = local_day_start_utc(timezone_name, cutoff_day).isoformat()
    sb = get_supabase()
    res = (
        sb.table("exercise_logs")
        .select("exercise_name, logged_at, is_warmup")
        .eq("user_id", user_id)
        .gte("logged_at", cutoff_utc)
        .execute()
    )

    counts: dict[str, int] = {}
    for row in res.data or []:
        if row.get("is_warmup") is True:
            continue
        logged_day = _timestamp_local_date(row.get("logged_at"), timezone_name)
        if logged_day is None or not cutoff_day <= logged_day <= today:
            continue
        name = row.get("exercise_name")
        if name:
            counts[name] = counts.get(name, 0) + 1
    return max(counts.items(), key=lambda item: item[1])[0] if counts else None


def run_prediction_engine(
    user_id: str,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> dict:
    """Aggregate bodyweight and most-logged lift trends for one local day."""
    today = target_date or local_today(timezone_name)
    top_exercise = _top_logged_exercise(user_id, today, timezone_name)
    lift_trend = (
        predict_lift_trend(
            user_id,
            top_exercise,
            target_date=today,
            timezone_name=timezone_name,
        )
        if top_exercise
        else {"has_data": False, "reason": "No exercise history yet."}
    )
    return {
        "as_of_date": str(today),
        "timezone_name": timezone_name,
        "bodyweight": predict_bodyweight_trend(
            user_id,
            target_date=today,
            timezone_name=timezone_name,
        ),
        "lift": {"exercise_name": top_exercise, **lift_trend} if top_exercise else lift_trend,
    }
