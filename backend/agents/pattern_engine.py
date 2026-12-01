"""
Pattern Detection Engine — VYRN

Runs nightly (or on-demand) to detect:
  - Strength plateaus (no new PR in N weeks for a given exercise)
  - Missed workout patterns (consistently skipping certain days)
  - Recovery decline trend (score dropping for 5+ consecutive days)
  - Under-eating patterns (protein/calories below target for 3+ days)
  - PR opportunities (recovery high + strength trending up)

Returns a list of PatternInsight objects the dashboard/mission uses for
proactive alerts and the Weekly AI Review uses for narrative generation.
"""
from __future__ import annotations
from datetime import date, datetime, timedelta, timezone
from dataclasses import dataclass, field
from typing import Literal
import logging

from db.supabase_client import get_supabase
from services.agent_state_store import get_agent_state
from agents.recovery_agent import run_recovery_agent
from services.timezone import local_today, local_day_start_utc, safe_zoneinfo

logger = logging.getLogger(__name__)


@dataclass
class PatternInsight:
    category: Literal[
        "plateau", "missed_workout", "recovery_decline",
        "under_eating", "pr_opportunity", "protein_deficit",
        "great_streak", "volume_increase",
        "weekend_nutrition_dip", "workout_time_drift"
    ]
    severity: Literal["info", "warning", "critical"]
    title: str
    detail: str
    recommendation: str
    confidence: Literal["Low", "Medium", "High"]
    data: dict = field(default_factory=dict)


def _get_recent_sessions(
    user_id: str,
    days: int,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> list[dict]:
    sb = get_supabase()
    cutoff = str((target_date or local_today(timezone_name)) - timedelta(days=days))
    res = (
        sb.table("workout_sessions")
        .select("session_date, completed, workout_type, day_label, total_volume_kg")
        .eq("user_id", user_id)
        .gte("session_date", cutoff)
        .order("session_date")
        .execute()
    )
    return res.data or []


def _get_exercise_bests(
    user_id: str,
    exercise: str,
    weeks: int,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> list[dict]:
    """Get the max weight logged per week for a given exercise."""
    sb = get_supabase()
    cutoff_day = (target_date or local_today(timezone_name)) - timedelta(weeks=weeks)
    cutoff = local_day_start_utc(timezone_name, cutoff_day).isoformat()
    res = (
        sb.table("exercise_logs")
        .select("weight_kg, reps, logged_at, is_warmup")
        .eq("user_id", user_id)
        .eq("exercise_name", exercise)
        .gte("logged_at", cutoff)
        .order("logged_at")
        .execute()
    )
    return [row for row in (res.data or []) if not row.get("is_warmup")]


def _get_nutrition_recent(
    user_id: str,
    days: int,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> list[dict]:
    sb = get_supabase()
    cutoff = str((target_date or local_today(timezone_name)) - timedelta(days=days))
    res = (
        sb.table("nutrition_logs")
        .select("log_date, calories, protein_g")
        .eq("user_id", user_id)
        .gte("log_date", cutoff)
        .order("log_date")
        .execute()
    )
    return res.data or []


def _get_prs(user_id: str) -> dict:
    """Return the most recently achieved record for each exercise.

    The table stores one row per exercise + rep-count pair. Plateau detection
    is exercise-level, so it uses the most recent achieved_at date across all
    rep schemes and never asks PostgREST for the non-existent set_at column.
    """
    sb = get_supabase()
    res = (
        sb.table("personal_records")
        .select("exercise_name, weight_kg, reps, achieved_at")
        .eq("user_id", user_id)
        .execute()
    )

    latest_by_exercise: dict[str, dict] = {}
    for row in res.data or []:
        name = row.get("exercise_name")
        if not name:
            continue
        existing = latest_by_exercise.get(name)
        row_date = str(row.get("achieved_at") or "")
        existing_date = str(existing.get("achieved_at") or "") if existing else ""
        if existing is None or row_date > existing_date:
            latest_by_exercise[name] = row
    return latest_by_exercise


def detect_strength_plateaus(
    user_id: str,
    weeks: int = 4,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> list[PatternInsight]:
    """Detect if a key lift hasn't improved in N weeks."""
    today = target_date or local_today(timezone_name)
    insights = []
    prs = _get_prs(user_id)

    for exercise, pr_data in prs.items():
        achieved_at_str = pr_data.get("achieved_at", "")
        if not achieved_at_str:
            continue
        try:
            set_at = date.fromisoformat(achieved_at_str[:10])
        except Exception:
            continue

        days_since_pr = (today - set_at).days
        if days_since_pr >= weeks * 7:
            logs = _get_exercise_bests(
                user_id, exercise, weeks=weeks,
                target_date=today, timezone_name=timezone_name,
            )
            if len(logs) >= 3:
                recent_weights = [l.get("weight_kg", 0) for l in logs[-3:]]
                variation = max(recent_weights) - min(recent_weights)
                if variation < 2.5:
                    insights.append(PatternInsight(
                        category="plateau",
                        severity="warning",
                        title=f"{exercise} plateau detected",
                        detail=f"No new PR in {days_since_pr} days. Last {weeks} weeks: weight variation < 2.5kg.",
                        recommendation=f"Try a deload week, then increase intensity by 5% or change rep scheme (e.g. 5×5 → 4×6).",
                        confidence="High" if days_since_pr > 21 else "Medium",
                        data={"exercise": exercise, "days_since_pr": days_since_pr, "recent_weights": recent_weights}
                    ))
    return insights


def detect_missed_workout_patterns(
    user_id: str,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> list[PatternInsight]:
    """Detect if certain days are consistently skipped."""
    sessions = _get_recent_sessions(
        user_id, days=28, target_date=target_date, timezone_name=timezone_name
    )
    insights = []

    if len(sessions) < 4:
        return insights

    # Count missed (not completed) vs completed by day of week
    day_stats: dict[str, dict] = {}
    for s in sessions:
        try:
            d = date.fromisoformat(s["session_date"])
            day_name = d.strftime("%A")
        except Exception:
            continue
        if day_name not in day_stats:
            day_stats[day_name] = {"completed": 0, "missed": 0}
        if s.get("completed"):
            day_stats[day_name]["completed"] += 1
        else:
            day_stats[day_name]["missed"] += 1

    for day, stats in day_stats.items():
        total = stats["completed"] + stats["missed"]
        if total >= 2 and stats["missed"] >= 2 and stats["missed"] > stats["completed"]:
            insights.append(PatternInsight(
                category="missed_workout",
                severity="info",
                title=f"Consistently skipping {day}s",
                detail=f"Missed {stats['missed']} of {total} planned {day} sessions in the last 4 weeks.",
                recommendation=f"Consider moving your {day} workout to a different day that fits your schedule better.",
                confidence="Medium",
                data={"day": day, "missed": stats["missed"], "completed": stats["completed"]}
            ))
    return insights


def detect_recovery_decline(user_id: str, recovery_decision) -> list[PatternInsight]:
    """Surface current policy and measured multi-day fatigue without zero defaults."""
    action = getattr(recovery_decision, "action", None)
    score_pct = getattr(recovery_decision, "score_pct", None)
    coverage = getattr(recovery_decision, "data_completeness_pct", 0) or 0
    insights: list[PatternInsight] = []

    if action in {"rest", "deload", "replace_with_light"}:
        message = str(getattr(recovery_decision, "message", "") or "").strip()
        title = {
            "rest": "Recovery recommends a rest day",
            "deload": "Recovery recommends reviewing a deload",
            "replace_with_light": "Recovery recommends a lighter session",
        }[action]
        insights.append(PatternInsight(
            category="recovery_decline",
            severity="warning",
            title=title,
            detail=message or "The current recovery assessment recommends adjusting today's training.",
            recommendation="Review the recovery guidance with Coach. The approved training plan has not been changed.",
            confidence="Medium",
            data={"action": action, "score_pct": score_pct, "data_completeness_pct": coverage},
        ))
        return insights

    # Preserve the historical multi-day trend signal, but only when both
    # measurements actually exist. Missing state is not interpreted as zero
    # fatigue or as a healthy trend.
    state = get_agent_state(user_id)
    raw_cns = state.get("cns_fatigue_score")
    raw_high_rpe_days = state.get("consecutive_high_rpe_days")
    if raw_cns is None or raw_high_rpe_days is None:
        return insights
    try:
        cns = float(raw_cns)
        high_rpe_days = int(raw_high_rpe_days)
    except (TypeError, ValueError, OverflowError):
        return insights

    if not (0 <= cns <= 10 and high_rpe_days >= 0):
        return insights
    if cns >= 7 and high_rpe_days >= 4:
        insights.append(PatternInsight(
            category="recovery_decline",
            severity="critical",
            title="Recovery declining across multiple days",
            detail=f"Recorded CNS fatigue is {cns:g}/10 with {high_rpe_days} consecutive high-RPE days.",
            recommendation="Review workload and recovery with Coach. Consider a rest day or deload if this pattern persists.",
            confidence="Medium",
            data={"cns_fatigue": cns, "high_rpe_days": high_rpe_days},
        ))
    elif cns >= 5 and high_rpe_days >= 3:
        insights.append(PatternInsight(
            category="recovery_decline",
            severity="warning",
            title="Recovery trend needs attention",
            detail=f"Recorded CNS fatigue is {cns:g}/10 with {high_rpe_days} consecutive high-RPE days.",
            recommendation="Review recent training volume, sleep and soreness before increasing workload.",
            confidence="Medium",
            data={"cns_fatigue": cns, "high_rpe_days": high_rpe_days},
        ))
    return insights


def detect_nutrition_patterns(
    user_id: str,
    protein_target_g: float | None,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> list[PatternInsight]:
    """Detect under-protein patterns only when a personalized target exists."""
    if protein_target_g is None or protein_target_g <= 0:
        return []
    logs = _get_nutrition_recent(
        user_id, days=7, target_date=target_date, timezone_name=timezone_name
    )
    insights = []

    if len(logs) < 3:
        return insights

    # Group by date and sum
    by_date: dict[str, dict] = {}
    for l in logs:
        d = l.get("log_date", "")
        if d not in by_date:
            by_date[d] = {"protein_g": 0.0, "calories": 0}
        by_date[d]["protein_g"] += l.get("protein_g") or 0
        by_date[d]["calories"] += l.get("calories") or 0

    if len(by_date) < 3:
        return insights

    days_below_protein = sum(
        1 for d in by_date.values()
        if d["protein_g"] < protein_target_g * 0.8
    )
    avg_protein = sum(d["protein_g"] for d in by_date.values()) / len(by_date)
    deficit_g = protein_target_g - avg_protein

    if days_below_protein >= 4:
        insights.append(PatternInsight(
            category="protein_deficit",
            severity="warning",
            title="Protein below target most days",
            detail=f"Averaged {avg_protein:.0f}g protein — {deficit_g:.0f}g below target for {days_below_protein} of last {len(by_date)} days.",
            recommendation=f"Add one high-protein snack daily (e.g. Greek yogurt + whey = ~40g). This alone will close most of the gap.",
            confidence="High",
            data={"avg_protein": avg_protein, "target": protein_target_g, "days_below": days_below_protein}
        ))
    return insights


def detect_weekend_nutrition_dip(
    user_id: str,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> list[PatternInsight]:
    """
    Habit detector: compares average weekday vs weekend protein/calorie
    intake over the last 4 weeks. Needs at least 2 weekend days and 4
    weekday days logged to say anything real — small samples on either
    side make the average meaningless.
    """
    logs = _get_nutrition_recent(
        user_id, days=28, target_date=target_date, timezone_name=timezone_name
    )
    insights = []
    if len(logs) < 6:
        return insights

    by_date: dict[str, dict] = {}
    for l in logs:
        d = l.get("log_date", "")
        if d not in by_date:
            by_date[d] = {"protein_g": 0.0, "calories": 0}
        by_date[d]["protein_g"] += l.get("protein_g") or 0
        by_date[d]["calories"] += l.get("calories") or 0

    weekday_protein, weekend_protein = [], []
    for d, vals in by_date.items():
        try:
            is_weekend = date.fromisoformat(d).weekday() >= 5  # Sat/Sun
        except Exception:
            continue
        (weekend_protein if is_weekend else weekday_protein).append(vals["protein_g"])

    if len(weekday_protein) < 4 or len(weekend_protein) < 2:
        return insights

    avg_weekday = sum(weekday_protein) / len(weekday_protein)
    avg_weekend = sum(weekend_protein) / len(weekend_protein)
    if avg_weekday <= 0:
        return insights

    drop_pct = round(100 * (avg_weekday - avg_weekend) / avg_weekday)
    if drop_pct >= 20:
        insights.append(PatternInsight(
            category="weekend_nutrition_dip",
            severity="info",
            title="Protein drops on weekends",
            detail=f"Weekday avg {avg_weekday:.0f}g vs weekend avg {avg_weekend:.0f}g — a {drop_pct}% dip.",
            recommendation="Prep a weekend high-protein staple in advance (e.g. batch-cooked chicken/paneer) so eating out doesn't cost you the day's target.",
            confidence="Medium",
            data={"avg_weekday": round(avg_weekday), "avg_weekend": round(avg_weekend), "drop_pct": drop_pct},
        ))
    return insights


def detect_workout_time_drift(
    user_id: str,
    target_date: date | None = None,
    timezone_name: str = "UTC",
) -> list[PatternInsight]:
    """
    Habit detector: flags a day-of-week where logged workout times are
    consistently late (after 8 PM), based on completed session
    created_at timestamps — the closest real signal to "when did this
    session actually happen" the schema has (no dedicated start_time
    column). Feeds the same "recognize the pattern" half of Calendar
    Intelligence; the "act on it" half (actually sending a reminder
    before the usual time) lives in services/calendar_intelligence.py.
    """
    sb = get_supabase()
    cutoff = str((target_date or local_today(timezone_name)) - timedelta(days=28))
    res = (
        sb.table("workout_sessions")
        .select("session_date, created_at, completed")
        .eq("user_id", user_id)
        .eq("completed", True)
        .gte("session_date", cutoff)
        .execute()
    )
    sessions = res.data or []
    insights = []
    if len(sessions) < 4:
        return insights

    by_day: dict[str, list[int]] = {}
    for s in sessions:
        created = s.get("created_at")
        if not created:
            continue
        try:
            timestamp = datetime.fromisoformat(str(created).replace("Z", "+00:00"))
            if timestamp.tzinfo is None:
                timestamp = timestamp.replace(tzinfo=timezone.utc)
            hour = timestamp.astimezone(safe_zoneinfo(timezone_name)).hour
            day_name = date.fromisoformat(s["session_date"][:10]).strftime("%A")
        except Exception:
            continue
        by_day.setdefault(day_name, []).append(hour)

    for day, hours in by_day.items():
        if len(hours) < 3:
            continue
        late_count = sum(1 for h in hours if h >= 20)
        if late_count / len(hours) >= 0.7:
            avg_hour = round(sum(hours) / len(hours))
            insights.append(PatternInsight(
                category="workout_time_drift",
                severity="info",
                title=f"{day} sessions run late",
                detail=f"{late_count} of {len(hours)} {day} workouts logged after 8 PM, averaging ~{avg_hour}:00.",
                recommendation=f"A late session eats into sleep before the next day's training. Consider shifting {day} earlier if your schedule allows.",
                confidence="Medium",
                data={"day": day, "avg_hour": avg_hour, "late_count": late_count, "total": len(hours)},
            ))
    return insights



def detect_pr_opportunity(user_id: str, recovery_decision=None) -> list[PatternInsight]:
    """Suggest a PR only when current recovery evidence explicitly supports it.

    The optional argument preserves the legacy callable signature. Without
    an injected, current recovery decision the safe result is no suggestion;
    cached CNS defaults are not evidence that a PR attempt is appropriate.
    """
    if recovery_decision is None:
        return []
    action = getattr(recovery_decision, "action", None)
    score_pct = getattr(recovery_decision, "score_pct", None)
    if action != "proceed" or score_pct is None or score_pct < 80:
        return []
    agent_state = get_agent_state(user_id)
    streak = agent_state.get("workout_streak", 0) or 0
    if streak < 3:
        return []
    prs = _get_prs(user_id)
    if not prs:
        return []
    top_exercises = list(prs.keys())[:2]
    ex_list = " and ".join(top_exercises)
    return [PatternInsight(
        category="pr_opportunity",
        severity="info",
        title="Possible performance opportunity",
        detail=f"Recovery estimate is {int(score_pct)}% with a {streak}-session consistency streak.",
        recommendation=f"Consider a controlled performance attempt on {ex_list} only if warm-up sets feel normal. Do not test a one-rep max by default.",
        confidence="Medium",
        data={"recovery_score_pct": int(score_pct), "streak": streak},
    )]


def run_pattern_engine(
    user_id: str,
    protein_target_g: float | None = None,
    target_date: date | None = None,
    timezone_name: str = "UTC",
    recovery_decision=None,
) -> list[PatternInsight]:
    """
    Run all detectors against one athlete-local date and return consolidated,
    de-duplicated insights ordered by severity.
    """
    athlete_today = target_date or local_today(timezone_name)
    if recovery_decision is None:
        recovery_decision = run_recovery_agent(
            user_id, sleep_hours=None, target_date=athlete_today, timezone_name=timezone_name
        )
    all_insights: list[PatternInsight] = []

    detectors = (
        ("strength_plateaus", lambda: detect_strength_plateaus(user_id, target_date=athlete_today, timezone_name=timezone_name)),
        ("missed_workouts", lambda: detect_missed_workout_patterns(user_id, target_date=athlete_today, timezone_name=timezone_name)),
        ("recovery_decline", lambda: detect_recovery_decline(user_id, recovery_decision)),
        ("nutrition_patterns", lambda: detect_nutrition_patterns(user_id, protein_target_g, target_date=athlete_today, timezone_name=timezone_name)),
        ("pr_opportunity", lambda: detect_pr_opportunity(user_id, recovery_decision)),
        ("weekend_nutrition_dip", lambda: detect_weekend_nutrition_dip(user_id, target_date=athlete_today, timezone_name=timezone_name)),
        ("workout_time_drift", lambda: detect_workout_time_drift(user_id, target_date=athlete_today, timezone_name=timezone_name)),
    )
    for detector_name, detector in detectors:
        try:
            all_insights.extend(detector())
        except Exception:
            logger.exception("Pattern detector %s failed for user %s", detector_name, user_id)

    severity_order = {"critical": 0, "warning": 1, "info": 2}
    all_insights.sort(key=lambda i: severity_order.get(i.severity, 3))
    return all_insights