"""
Coach Brain — VYRN

The AI Decision Engine. Runs on app open, before the user types anything.

Instead of:
  User → Prompt → LLM → Answer

This does:
  App Opens → Fetch All User Data → Detect Trends → Find Problems
  → Generate Today's Strategy → Render Coach Dashboard

The coach THINKS first. It reasons through 6 steps:
  1. Recovery status
  2. Strength progression
  3. Injury flags
  4. Nutrition adequacy
  5. Sleep / fatigue
  6. Generate today's recommendation with confidence + WHY

Output: ProactiveBrief — a structured object the dashboard renders directly.
"""
from __future__ import annotations
import json
import logging
from dataclasses import dataclass, field

from langchain_groq import ChatGroq
from langchain_core.messages import HumanMessage, SystemMessage

from db.memory_client import recall
from core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


@dataclass
class ReasoningStep:
    label: str
    finding: str
    implication: str


@dataclass
class ProactiveBrief:
    """What the AI coach decided about today — without being asked."""
    coach_message: str              # Personalized greeting + today's plan
    todays_focus: str               # Single most important thing today
    reasoning_steps: list[ReasoningStep]   # Transparent chain of thought
    recommendation: str            # The actual recommendation
    confidence: str                # "Low" | "Medium" | "High"
    confidence_pct: int            # 0-100
    why_summary: str               # 1-2 sentences explaining the reasoning
    suggested_top_set: str | None  # e.g. "Bench Press 82.5kg × 3"
    proactive_notices: list[str]   # Things coach noticed without being asked


def _build_reasoning_steps(
    recovery_decision,
    workout_decision,
    nutrition_decision,
    progress_decision,
    consumed: dict,
    targets: dict,
    profile: dict,
    agent_state_from_profile: dict = None,
) -> list[ReasoningStep]:
    """Build transparent reasoning chain shown in the 'Why?' section."""
    steps = []

    # Step 1: Recovery. Use the explicit action, not a missing score's zero default.
    action = getattr(recovery_decision, "action", None)
    score_pct = getattr(recovery_decision, "score_pct", None)
    recovery_message = str(getattr(recovery_decision, "message", "") or "").strip()
    if action == "pain_review":
        rec_finding = recovery_message or "A recent pain report needs review."
        rec_impl = "Pause the provoking movement and review symptoms before loading it again."
    elif action == "check_in" or score_pct is None:
        rec_finding = "Readiness is unavailable because key recovery inputs are missing."
        rec_impl = "Complete today's check-in; keep the approved workout prescription unchanged."
    elif action == "rest":
        rec_finding = recovery_message or f"Recovery estimate is {score_pct}%."
        rec_impl = "Take a rest day; do not perform the scheduled loading session."
    elif action == "deload":
        rec_finding = recovery_message or f"Recovery estimate is {score_pct}%."
        rec_impl = "Review a deload with Coach; do not change the approved plan automatically."
    elif action == "replace_with_light":
        rec_finding = recovery_message or f"Recovery estimate is {score_pct}%."
        rec_impl = "Review a lighter alternative; the scheduled heavy session is not cleared."
    else:
        rec_score = recovery_decision.recovery_score
        if rec_score >= 7:
            rec_finding = f"Recovery estimate is {rec_score}/10 from available inputs."
            rec_impl = "The recovery policy permits the planned session; use normal effort judgment."
        elif rec_score >= 4:
            rec_finding = f"Recovery estimate is {rec_score}/10 from available inputs."
            rec_impl = "Proceed conservatively and adjust effort if the warm-up feels abnormal."
        else:
            rec_finding = f"Recovery estimate is {rec_score}/10 from available inputs."
            rec_impl = "Keep effort conservative and stop if pain or unusual symptoms occur."

    steps.append(ReasoningStep(
        label="Recovery Status",
        finding=rec_finding,
        implication=rec_impl,
    ))

    # Step 2: Workout plan. Recovery actions take precedence over the calendar.
    wtype = workout_decision.recommended_type or "rest"
    if action == "pain_review":
        workout_finding = "The scheduled workout is paused for pain review."
        workout_implication = "Keep the plan unchanged and avoid the movement linked to the pain report."
    elif action == "check_in":
        workout_finding = "The scheduled workout has not been cleared by a readiness check."
        workout_implication = "Complete the recovery check-in before deciding on training intensity."
    elif action == "rest":
        workout_finding = "Recovery recommends a rest day."
        workout_implication = "Do not perform the scheduled loading session today."
    elif action == "deload":
        workout_finding = "Recovery recommends reviewing a deload."
        workout_implication = "Ask Coach to prepare a proposal; the approved plan remains unchanged."
    elif action == "replace_with_light":
        workout_finding = "Recovery recommends reviewing a lighter session."
        workout_implication = "Do not treat the scheduled heavy prescription as cleared."
    elif workout_decision.rescheduled:
        workout_finding = f"Missed session detected — a {wtype.replace('_', ' ').title()} proposal is available."
        workout_implication = "Review the schedule change before approving it."
    elif wtype.lower() == "rest":
        workout_finding = "Scheduled rest day."
        workout_implication = "Recovery is part of the adaptation — take it."
    else:
        workout_finding = f"{wtype.replace('_', ' ').title()} day on schedule."
        workout_implication = "Follow the approved plan and use progressive overload only when performance supports it."

    steps.append(ReasoningStep(
        label="Workout Plan",
        finding=workout_finding,
        implication=workout_implication,
    ))

    # Step 3: Nutrition. Fallback demographic values are estimates, not personal targets.
    measurements_complete = all(
        profile.get(key) is not None
        for key in ("weight_kg", "height_cm", "age", "gender")
    )
    protein_target = targets.get("protein_g") if measurements_complete else None
    if protein_target is None or protein_target <= 0:
        steps.append(ReasoningStep(
            label="Nutrition",
            finding="A personalized protein target is not available yet.",
            implication="Complete profile measurements before treating macro targets as individualized.",
        ))
    else:
        protein_pct = round(consumed.get("protein_g", 0) / max(1, protein_target) * 100)
        if protein_pct >= 80:
            steps.append(ReasoningStep(
                label="Nutrition",
                finding=f"Protein at {protein_pct}% of target today",
                implication="Protein intake is tracking against the personalized target.",
            ))
        else:
            remaining_g = round(protein_target - consumed.get("protein_g", 0))
            steps.append(ReasoningStep(
                label="Nutrition",
                finding=f"Only {protein_pct}% protein logged so far today",
                implication=f"About {remaining_g}g remains against the personalized target.",
            ))

    # Step 4: Progress trend
    if progress_decision.stalled:
        adj = progress_decision.suggested_calorie_adjustment
        direction = "Reduce" if adj < 0 else "Add"
        steps.append(ReasoningStep(
            label="Progress Trend",
            finding="Weight progress stalled",
            implication=f"{direction} {abs(adj)} kcal/day to restart progress",
        ))
    else:
        steps.append(ReasoningStep(
            label="Progress Trend",
            finding="Weight moving in the right direction",
            implication="Keep current targets — don't change what's working",
        ))

    return steps


def generate_proactive_brief(
    user_id: str,
    profile: dict,
    workout_decision,
    recovery_decision,
    nutrition_decision,
    progress_decision,
    consumed: dict,
    targets: dict,
    training_window: dict | None = None,
) -> dict:
    """
    Generate the proactive coach brief.
    Returns a dict (JSON-serializable) for the mission endpoint.
    """
    name = (profile.get("full_name") or "Athlete").split()[0]
    goal = profile.get("goal") or "maintain"
    injuries = profile.get("injuries") or []
    injury_note = ""
    if injuries:
        parts = [f"{i.get('body_part', '')} ({i.get('issue_type', '')})" for i in injuries if isinstance(i, dict)]
        injury_note = f"Injuries on file: {', '.join(parts[:2])}. " if parts else ""

    # Build reasoning steps
    reasoning_steps = _build_reasoning_steps(
        recovery_decision, workout_decision, nutrition_decision,
        progress_decision, consumed, targets, profile,
    )

    # Pull memories for personalization
    memories = []
    try:
        memories = recall(user_id, "training preference schedule nutrition", n_results=4)
    except Exception:
        pass
    memories_text = "\n".join(f"- {m}" for m in memories) if memories else "None stored yet."

    # Context for LLM. Missing inputs remain unknown; recovery action is policy.
    rec_score_pct = getattr(recovery_decision, "score_pct", None)
    recovery_action = getattr(recovery_decision, "action", "unknown")
    recovery_coverage = getattr(recovery_decision, "data_completeness_pct", 0) or 0
    recovery_score_text = (
        f"{round(float(rec_score_pct))}% estimate"
        if rec_score_pct is not None else "unavailable (insufficient evidence)"
    )
    wtype = (workout_decision.recommended_type or "rest").replace("_", " ").title()
    measurements_complete = all(
        profile.get(key) is not None
        for key in ("weight_kg", "height_cm", "age", "gender")
    )
    protein_remaining = (
        round(targets.get("protein_g", 0) - consumed.get("protein_g", 0), 1)
        if measurements_complete else None
    )
    calories_remaining = (
        targets.get("calories", 0) - int(consumed.get("calories", 0))
        if measurements_complete else None
    )

    prs = profile.get("personal_records") or {}
    top_pr_str = ""
    if isinstance(prs, dict) and prs:
        top_ex = list(prs.keys())[0]
        top_pr_str = f"Current {top_ex} PR: {prs[top_ex]}kg. "

    training_window = training_window or {}
    window_display = training_window.get("display_label")
    window_label = training_window.get("label") or "not set"
    window_context = (
        f"Preferred training window: {window_label} ({window_display}). "
        "This is a broad profile preference, not a confirmed appointment."
        if window_display else
        "Preferred training window: not set. Do not invent an exact gym time."
    )

    context = f"""ATHLETE: {name} | Goal: {goal}
Recovery estimate: {recovery_score_text} | Recovery policy action: {recovery_action}
Recovery evidence coverage: {recovery_coverage}% | Recovery guidance: {recovery_decision.message}
Workout today: {wtype} {"(RESCHEDULED)" if workout_decision.rescheduled else ""}
Nutrition targets: {"personalized from profile measurements" if measurements_complete else "estimated fallback values only; do not describe as personalized"}
Protein remaining: {f"{max(0, protein_remaining):.0f}g" if protein_remaining is not None else "not available as a personalized target"} | Calories remaining: {f"{max(0, calories_remaining)} kcal" if calories_remaining is not None else "not available as a personalized target"}
{injury_note}{top_pr_str}
Progress stalled: {progress_decision.stalled}
{window_context}
Memories: {memories_text}"""

    prompt = f"""You are VYRN — the athlete's personal coach. You think about them before they even open the app.

Based on this data, generate a PROACTIVE coach brief — what you've decided for them today.

{context}

Hard constraints:
- The deterministic Recovery policy action is authoritative. Never recommend a more intense action than it allows.
- If the recovery action is not "proceed", "suggested_top_set" MUST be null.
- For "check_in", readiness is unknown; never describe missing inputs as poor recovery or a green light.
- For "pain_review", pause the provoking movement and review the report.
- For "rest", "deload", and "replace_with_light", follow recovery guidance and never imply the approved plan has changed.
- Do not describe estimated fallback nutrition targets as personalized.

Return ONLY valid JSON (no markdown fences):
{{
  "coach_message": "A warm, specific 2-3 sentence message. Reference actual numbers. First-person coach voice. State the preferred training window when one is available. Never imply an exact booking. Never say 'I will provide' or 'generating'. Max 60 words.",
  "todays_focus": "The single most important thing they should do today (one sentence, concrete).",
  "recommendation": "The specific training recommendation and preferred time window when configured (never invent an exact appointment).",
  "suggested_top_set": "A specific set suggestion like 'Bench Press 82.5kg × 3' or null if rest day.",
  "confidence_pct": 85,
  "why_summary": "1-2 sentences explaining WHY you made this recommendation, citing specific data.",
  "proactive_notices": ["Thing coach noticed #1", "Thing coach noticed #2"]
}}

Keep coach_message under 60 words. Make it feel like a real coach who has been thinking about them."""

    try:
        llm = ChatGroq(
            model=settings.groq_model,
            api_key=settings.groq_api_key,
            temperature=0.3,
        )
        response = llm.invoke([
            SystemMessage(content="You are VYRN. Return only valid JSON, no markdown."),
            HumanMessage(content=prompt),
        ])
        raw = response.content.strip().replace("```json", "").replace("```", "").strip()
        result = json.loads(raw)
    except Exception as e:
        logger.warning(f"Coach brain LLM failed: {e}")
        result = {
            "coach_message": (f"Recovery at {rec_score}/10 — {wtype} day is on schedule. " + (f"Your preferred training window is {window_display}." if window_display and wtype.lower() != "rest" else "Let's keep the day focused.")),
            "todays_focus": wtype if wtype.lower() != "rest" else "Full recovery — sleep and hydration today.",
            "recommendation": workout_decision.message,
            "suggested_top_set": None,
            "confidence_pct": 70,
            "why_summary": f"Recovery score {rec_score}/10 and {wtype} scheduled for today.",
            "proactive_notices": [],
        }

    # Serialize reasoning steps
    result["reasoning_steps"] = [
        {
            "label": s.label,
            "finding": s.finding,
            "implication": s.implication,
        }
        for s in reasoning_steps
    ]

    # Derive confidence label
    pct = result.get("confidence_pct", 70)
    result["confidence"] = "High" if pct >= 80 else "Medium" if pct >= 55 else "Low"

    return result
