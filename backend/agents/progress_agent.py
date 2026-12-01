"""
Evidence-based weight-trend check for VYRN's daily performance context.

This is a review signal, not a dietary prescription. Daily scale readings are
noisy, so a potential plateau is only surfaced when there are enough recorded
measurements in two separated seven-day windows. The agent never changes
nutrition targets or applies a calorie adjustment.
"""
from __future__ import annotations

from datetime import date, timedelta

from schemas.models import Goal, ProgressDecision
from db.supabase_client import get_supabase

# Compare an early and recent 7-day mean within a 21-day observation window.
STALL_WINDOW_DAYS = 21
WINDOW_DAYS = 7
MIN_POINTS_PER_WINDOW = 2
STALL_THRESHOLD_KG = 0.3


def _recent_weights(
    user_id: str,
    days: int,
    target_date: date | None = None,
) -> list[dict]:
    today = target_date or date.today()
    cutoff = str(today - timedelta(days=days - 1))
    sb = get_supabase()
    res = (
        sb.table("progress_metrics")
        .select("recorded_date, weight_kg")
        .eq("user_id", user_id)
        .gte("recorded_date", cutoff)
        .lte("recorded_date", str(today))
        .not_.is_("weight_kg", "null")
        .order("recorded_date")
        .execute()
    )
    return res.data or []


def _daily_weight_averages(rows: list[dict]) -> dict[date, float]:
    """Collapse multiple weigh-ins on one calendar day to one daily mean."""
    totals: dict[date, list[float]] = {}
    for row in rows:
        try:
            recorded = row.get("recorded_date")
            day = date.fromisoformat(str(recorded)[:10])
            weight = float(row.get("weight_kg"))
        except (TypeError, ValueError):
            continue
        if weight <= 0:
            continue
        totals.setdefault(day, []).append(weight)
    return {
        day: sum(values) / len(values)
        for day, values in totals.items()
        if values
    }


def _compare_weight_windows(
    rows: list[dict],
    target_day: date,
) -> dict | None:
    """Return two seven-day means only when both windows have enough dates."""
    daily = _daily_weight_averages(rows)
    early_start = target_day - timedelta(days=STALL_WINDOW_DAYS - 1)
    early_end = early_start + timedelta(days=WINDOW_DAYS - 1)
    recent_start = target_day - timedelta(days=WINDOW_DAYS - 1)

    early_values = [
        value for day, value in daily.items()
        if early_start <= day <= early_end
    ]
    recent_values = [
        value for day, value in daily.items()
        if recent_start <= day <= target_day
    ]
    if (
        len(early_values) < MIN_POINTS_PER_WINDOW
        or len(recent_values) < MIN_POINTS_PER_WINDOW
    ):
        return None

    early_average = sum(early_values) / len(early_values)
    recent_average = sum(recent_values) / len(recent_values)
    return {
        "early_average_kg": round(early_average, 2),
        "recent_average_kg": round(recent_average, 2),
        "delta_kg": round(recent_average - early_average, 2),
        "early_points": len(early_values),
        "recent_points": len(recent_values),
    }


def run_progress_agent(
    user_id: str,
    goal: Goal,
    target_date: date | None = None,
) -> ProgressDecision:
    today = target_date or date.today()
    rows = _recent_weights(user_id, STALL_WINDOW_DAYS, target_date=today)
    comparison = _compare_weight_windows(rows, today)

    if comparison is None:
        return ProgressDecision(
            message=(
                "There isn't enough recent weigh-in data to assess a weight trend yet. "
                "Log at least two weigh-in days in each of the early and recent 7-day windows. "
                "No nutrition targets have been changed."
            ),
            stalled=False,
            suggested_calorie_adjustment=0,
            trend="insufficient_data",
        )

    delta = comparison["delta_kg"]
    early = comparison["early_average_kg"]
    recent = comparison["recent_average_kg"]

    if goal == Goal.cut:
        if delta <= -STALL_THRESHOLD_KG:
            return ProgressDecision(
                message=(
                    f"Your recent 7-day average is {abs(delta):.2f} kg below the earlier average "
                    f"({early:.2f} to {recent:.2f} kg). The logged trend is moving toward your "
                    "cut goal; keep current targets and review the trend over time."
                ),
                stalled=False,
                suggested_calorie_adjustment=0,
                trend="losing",
            )
        if delta < 0:
            trend_message = "The average is moving down, but by less than the trend threshold."
            trend = "stalled"
        elif delta > 0:
            trend_message = "The recent average is higher than the earlier average."
            trend = "gaining"
        else:
            trend_message = "The two averages are effectively unchanged."
            trend = "stalled"
        return ProgressDecision(
            message=(
                f"{trend_message} This may indicate a short plateau, but weigh-ins alone cannot "
                "explain why. Review consistent measurement conditions, nutrition logging and "
                "adherence with Coach before considering any target change. No targets were changed."
            ),
            stalled=True,
            suggested_calorie_adjustment=0,
            trend=trend,
        )

    if goal == Goal.bulk:
        if delta >= STALL_THRESHOLD_KG:
            return ProgressDecision(
                message=(
                    f"Your recent 7-day average is {delta:.2f} kg above the earlier average "
                    f"({early:.2f} to {recent:.2f} kg). The logged trend is moving toward your "
                    "gain goal; keep current targets and review the trend over time."
                ),
                stalled=False,
                suggested_calorie_adjustment=0,
                trend="gaining",
            )
        if delta < 0:
            trend_message = "The recent average is lower than the earlier average."
            trend = "losing"
        else:
            trend_message = "The average has not increased beyond the trend threshold."
            trend = "stalled"
        return ProgressDecision(
            message=(
                f"{trend_message} This may indicate a short plateau, but weigh-ins alone cannot "
                "explain why. Review consistent measurement conditions, nutrition logging and "
                "adherence with Coach before considering any target change. No targets were changed."
            ),
            stalled=True,
            suggested_calorie_adjustment=0,
            trend=trend,
        )

    return ProgressDecision(
        message=(
            f"Your two recent 7-day weight averages are {early:.2f} kg and {recent:.2f} kg. "
            "For maintenance or recomposition, weight alone is not enough to judge progress; "
            "review strength, measurements and adherence together. No nutrition targets were changed."
        ),
        stalled=False,
        suggested_calorie_adjustment=0,
        trend="stable",
    )
