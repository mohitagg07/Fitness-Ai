"""Deterministic intent and follow-up policy for VYRN.

This module does not generate coaching advice. It classifies the user's request,
selects which first-party records must be retrieved, and identifies the rare
cases where a missing fact blocks a safe/personalized answer. The LLM remains
responsible for natural-language coaching, but it cannot silently skip these
routing and question-minimization rules.
"""
from __future__ import annotations

import re
from typing import Any


GREETING_MESSAGES = {
    "hi", "hello", "hey", "thanks", "thank you", "ok", "okay",
    "good morning", "good afternoon", "good evening", "bye",
}

ACUTE_SAFETY_PHRASES = (
    "sharp pain", "sudden severe pain", "severe pain", "heard a pop",
    "felt a pop", "heard a snap", "felt a snap", "tore something",
    "torn something", "injured badly", "can't move", "cannot move",
    "can't bear weight", "cannot bear weight", "loss of function",
    "visible deformity", "major swelling", "chest pain", "pain in my chest",
    "shortness of breath", "difficulty breathing", "can't breathe", "cannot breathe",
    "breathlessness", "fainted", "passed out",
)

PAIN_TERMS = (
    "pain", "ache", "aching", "hurt", "hurts", "discomfort",
    "injury", "injured", "strain", "swollen",
)

RECOVERY_SORENESS_TERMS = ("sore", "soreness", "doms", "muscle soreness")

BODY_PART_TERMS = (
    "shoulder", "knee", "back", "lower back", "upper back", "neck",
    "wrist", "elbow", "hip", "ankle", "foot", "heel", "hamstring",
    "quad", "quadriceps", "calf", "chest", "rib", "groin",
)

EXERCISE_TERMS = (
    "squat", "bench press", "bench", "deadlift", "overhead press",
    "shoulder press", "row", "lat pulldown", "pull up", "pull-up",
    "push up", "push-up", "lunge", "leg press", "curl", "extension",
    "plank", "hip thrust", "dip", "fly", "face pull", "rdl",
)

FUTURE_OR_HYPOTHETICAL_CUES = (
    "will ", "going to ", "plan to ", "planning to ", "want to ",
    "can i ", "should i ", "could i ", "would i ", "what if ",
    "next time", "next week", "tomorrow ", "next session", "try to ", "aim to ",
    "i'll ", "i can ",
)

PAST_SET_CUES = (
    "i did ", "i just did ", "i completed ", "i finished ",
    "i logged ", "i hit ", "i performed ", "i lifted ",
    "i benched ", "i squatted ", "i got ", "completed ",
    "finished ", "logged ", "just hit ", "my set was ",
)

TOOL_POLICY = {
    "injury": ["get_profile_constraints", "get_recovery_checkins", "get_recent_workouts"],
    "workout_plan": [
        "get_profile_constraints", "get_active_training_plan",
        "get_recent_workouts", "get_recovery_checkins",
    ],
    "exercise_technique": [
        "get_profile_constraints", "get_active_training_plan", "get_recent_workouts",
    ],
    "nutrition_plan": ["get_profile_constraints", "get_nutrition_today"],
    "nutrition_review": ["get_nutrition_today", "get_profile_constraints"],
    "recovery": [
        "get_recovery_checkins", "get_recent_workouts", "get_active_training_plan",
    ],
    "weight_progress": ["get_weight_trend", "get_recent_workouts"],
    "training_progress": [
        "get_recent_workouts", "get_weight_trend", "get_active_training_plan",
    ],
    "weekly_summary": [
        "get_recent_workouts", "get_recovery_checkins", "get_active_training_plan",
    ],
    "consistency": [
        "get_profile_constraints", "get_recent_workouts", "get_active_training_plan",
    ],
    "set_log": ["get_recent_workouts", "get_active_training_plan"],
    "general_education": [],
    "general_chat": [],
}

RESPONSE_TYPE_HINTS = {
    "injury": "recovery_advice",
    "workout_plan": "workout_plan",
    "exercise_technique": "chat",
    "nutrition_plan": "nutrition_tip",
    "nutrition_review": "nutrition_tip",
    "recovery": "recovery_advice",
    "weight_progress": "progress_update",
    "training_progress": "progress_update",
    "weekly_summary": "weekly_summary",
    "consistency": "chat",
    "set_log": "live_set",
    "general_education": "chat",
    "general_chat": "chat",
}


def _normalise(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "").lower()).strip()


def _has_any(text: str, phrases: tuple[str, ...] | list[str]) -> bool:
    return any(phrase in text for phrase in phrases)


def _looks_like_completed_set(text: str) -> bool:
    """Recognise reported performance, not questions or future prescriptions."""
    has_metric = bool(
        re.search(r"\b\d+(?:\.\d+)?\s*(?:kg|kgs|lb|lbs)\b", text)
        and re.search(r"\b\d+\s*(?:reps?|sets?|x|rpe)\b|[x×]\s*\d+", text)
    )
    if not has_metric:
        return False

    explicit_past = _has_any(text, PAST_SET_CUES)
    hypothetical = _has_any(text, FUTURE_OR_HYPOTHETICAL_CUES)
    is_question = "?" in text or text.startswith(("can i ", "should i ", "what if "))
    if explicit_past:
        return True
    if hypothetical or is_question:
        return False

    # A compact set-entry format such as "Bench press 60kg x 8" is accepted
    # as an athlete-reported log; a sentence asking whether to try it is not.
    return bool(re.search(r"[x×]", text)) and len(text.split()) <= 14


def _detect_tags(text: str, is_set_log: bool) -> list[str]:
    tags: list[str] = []
    injury = _has_any(text, PAIN_TERMS)
    if injury:
        tags.append("injury")
    elif _has_any(text, RECOVERY_SORENESS_TERMS):
        tags.append("recovery")
    if is_set_log:
        tags.append("set_log")
    if _has_any(text, (
        "workout plan", "training plan", "build me a workout", "make me a workout",
        "today's workout", "todays workout", "workout for today", "training routine",
        "workout routine", "training split", "weekly program", "program for me",
        "plan my week", "adjust my week", "what should i train",
        "restart my routine", "start training again", "build my week", "make my week",
        "workout today", "what's my workout", "whats my workout",
        "what is my workout", "what is on my plan", "what's on my plan",
        "what does my plan say", "my scheduled workout", "what is planned today",
        "today's plan", "todays plan", "what's my split", "what is my split",
    )):
        tags.append("workout_plan")
    elif _has_any(text, ("workout", "routine", "training split", "program")) and _has_any(
        text, ("build", "create", "make", "plan", "adjust", "change", "generate")
    ):
        tags.append("workout_plan")

    if _has_any(text, (
        "meal plan", "diet plan", "what should i eat", "what to eat",
        "plan my meals", "meal prep", "breakfast ideas", "lunch ideas",
        "dinner ideas", "recipe",
    )):
        tags.append("nutrition_plan")
    elif _has_any(text, (
        "nutrition", "protein", "calorie", "calories", "macros",
        "food log", "meal log", "what did i eat", "how much did i eat",
        "i ate ", "i had ", "i drank ", "logged my meal",
        "log breakfast", "log lunch", "log dinner", "log snack",
        "add to my food log", "record my meal", "log my meal",
    )):
        tags.append("nutrition_review")

    asks_technique = _has_any(text, (
        "technique", "form", "how do i perform", "how to perform",
        "how should i do", "is my form", "movement pattern",
        "how do i do", "how to do",
    ))
    if asks_technique or (
        _has_any(text, EXERCISE_TERMS)
        and _has_any(text, ("how do i", "how to", "form check", "my form", "doing this right"))
    ):
        tags.append("exercise_technique")

    if _has_any(text, (
        "recovery", "sleep", "fatigue", "tired", "exhausted",
        "readiness", "rest day", "sore from", "sleep quality",
        "can i train today", "should i train today",
        "can i work out today", "should i work out today",
        "am i ready to train", "am i recovered",
        "low energy", "no energy", "feeling weak",
        "slept badly", "poor sleep",
    )):
        tags.append("recovery")

    if _has_any(text, (
        "body weight", "my weight", "weight trend", "body fat",
        "body composition", "weight loss", "fat loss", "gaining weight",
        "scale is not moving", "weight is not moving", "not losing weight",
        "not gaining weight", "weight stalled",
    )):
        tags.append("weight_progress")
    if _has_any(text, (
        "weekly summary", "week summary", "summarise my week",
        "summarize my week", "how was my week", "how did i do this week",
        "last 7 days", "past 7 days", "weekly training report",
    )):
        tags.append("weekly_summary")

    if _has_any(text, (
        "progress", "plateau", "personal record", "pr", "strength",
        "muscle growth", "muscle gain", "gaining muscle", "not gaining muscle",
        "not building muscle", "getting stronger", "not getting stronger",
        "isn't growing", "is not growing", "not growing", "strength is stuck",
        "last workout", "last session", "recent workouts", "recent sessions",
        "training history", "what did i train", "what have i trained",
        "what did i do last week", "how many workouts", "weekly training",
        "last week training", "this week's training", "this weeks training",
    )):
        tags.append("training_progress")
    if _has_any(text, (
        "missed", "missed workouts", "consistency", "streak", "habit",
        "skipped", "falling off", "can't stay consistent", "schedule",
        "unmotivated", "don't feel like training", "lost motivation",
        "getting back on track", "restart my routine",
    )):
        tags.append("consistency")

    if not tags and _has_any(text, (
        "explain", "what is", "why does", "how many reps", "rest between",
        "sets and reps", "evidence", "research", "benefits of",
    )):
        tags.append("general_education")

    return list(dict.fromkeys(tags))


def _missing_detail(primary_intent: str, text: str, profile: dict) -> dict | None:
    if primary_intent == "injury":
        if not _has_any(text, BODY_PART_TERMS):
            return {
                "key": "pain_location",
                "question": "Where exactly are you feeling the discomfort?",
                "options": [],
                "coach_message": (
                    "Avoid the movement that brings it on for now. I can't assess "
                    "the cause from chat, so I need one detail before suggesting a "
                    "training adjustment."
                ),
                "response_type": "recovery_advice",
            }

    if primary_intent == "exercise_technique":
        if not _has_any(text, EXERCISE_TERMS):
            return {
                "key": "technique_exercise",
                "question": "Which exercise are you working on?",
                "options": [],
                "coach_message": "Tell me the movement and I'll give you specific setup and execution cues.",
                "response_type": "chat",
            }

    if primary_intent == "nutrition_plan":
        allergies = profile.get("allergies")
        restrictions = profile.get("food_restrictions")
        allergy_or_diet_detail_in_message = _has_any(text, (
            "allerg", "intoleran", "celiac", "gluten-free", "lactose intolerant",
            "vegetarian", "vegan", "pescatarian", "no dairy", "no meat",
        ))
        if allergies is None and restrictions is None and not allergy_or_diet_detail_in_message:
            return {
                "key": "dietary_safety",
                "question": "Any food allergies or dietary restrictions I should account for?",
                "options": ["None", "Yes — I'll list them"],
                "coach_message": "Before I suggest a full meal plan, I need to check one safety detail.",
                "response_type": "chat",
            }

    return None


def _pending_follow_up(prior_messages: list[dict] | None) -> tuple[dict, dict] | None:
    """Find an unanswered structured Coach question at the end of the thread."""
    if not prior_messages:
        return None
    last = prior_messages[-1]
    if last.get("role") != "assistant":
        return None
    metadata = last.get("metadata") if isinstance(last.get("metadata"), dict) else {}
    decision = metadata.get("structured_decision") if isinstance(metadata.get("structured_decision"), dict) else {}
    if not decision.get("follow_up_question"):
        return None
    return decision, metadata


def _intent_from_pending_question(decision: dict, metadata: dict) -> dict | None:
    saved = metadata.get("coach_intelligence")
    if isinstance(saved, dict):
        return dict(saved)
    key = decision.get("question_key")
    mapping = {
        "pain_location": "injury",
        "training_setup": "workout_plan",
        "training_location": "workout_plan",
        "available_equipment": "workout_plan",
        "dietary_safety": "nutrition_plan",
        "technique_exercise": "exercise_technique",
    }
    primary = mapping.get(key)
    if not primary:
        return None
    tools = TOOL_POLICY.get(primary, [])
    return {
        "primary_intent": primary,
        "intent_tags": [primary],
        "response_type_hint": RESPONSE_TYPE_HINTS.get(primary, "chat"),
        "required_tools": tools,
        "requires_research": bool(tools),
        "requires_evidence": primary == "exercise_technique",
    }


def _recent_workout_proposal_reference(
    prior_messages: list[dict] | None,
    current_text: str,
) -> dict | None:
    """Resolve brief edit requests against the most recent structured workout proposal."""
    cues = (
        "make it easier", "make this easier", "too difficult", "too hard",
        "make it harder", "more challenging", "less intense", "reduce the volume",
        "increase the volume", "replace the second exercise", "change the second exercise",
        "swap the exercise", "replace this exercise", "change this workout",
        "adjust this plan", "modify this plan", "change this plan",
        "use dumbbells instead", "use machines instead", "i don't like this exercise",
        "i do not like this exercise", "that workout", "this workout",
    )
    if not _has_any(current_text, cues):
        return None

    for turn in reversed(prior_messages or []):
        if turn.get("role") != "assistant":
            continue
        metadata = turn.get("metadata") if isinstance(turn.get("metadata"), dict) else {}
        decision = metadata.get("structured_decision") if isinstance(metadata.get("structured_decision"), dict) else {}
        if not decision:
            continue
        # Do not resurrect a stale workout proposal after a later unrelated
        # structured answer has moved the conversation to another topic.
        if decision.get("response_type") != "workout_plan":
            return None
        return {
            "primary_intent": "workout_plan",
            "intent_tags": ["workout_plan", "proposal_revision"],
            "response_type_hint": "workout_plan",
            "required_tools": TOOL_POLICY["workout_plan"],
            "requires_research": True,
            "requires_evidence": False,
            "is_set_log": False,
            "acute_safety_signal": False,
            "follow_up_required": False,
            "required_follow_up": None,
            "continuation": True,
            "continuation_of": "recent_workout_proposal",
            "follow_up_answer": str(turn.get("content") or "")[:300],
            "proposal_revision_request": current_text[:300],
            "session_constraints": (
                decision.get("session_constraints")
                if isinstance(decision.get("session_constraints"), dict)
                else {}
            ),
        }
    return None


def _session_constraints_from_answer(question_key: str | None, answer: str) -> dict:
    text = _normalise(answer)
    if question_key in {"training_setup", "training_location", "available_equipment"}:
        is_home = _has_any(text, ("at home", "home workout", "home gym", "home setup")) or bool(re.search(r"\bhome\b", text))
        if is_home:
            equipment = []
            equipment_terms = (
                (("dumbbell", "dumbbells"), "dumbbell"),
                (("band", "bands", "resistance band"), "resistance_bands"),
                (("barbell", "barbells"), "barbell"),
                (("kettlebell", "kettlebells"), "kettlebell"),
                (("pull up bar", "pull-up bar"), "pull_up_bar"),
                (("bench",), "bench"),
            )
            for phrases, equipment_name in equipment_terms:
                if _has_any(text, phrases) and equipment_name not in equipment:
                    equipment.append(equipment_name)
            return {
                "gym_or_home": "home",
                "equipment": equipment,
                "confirmed_for_session": True,
            }

        if _has_any(text, ("full gym", "full gym access", "complete gym", "commercial gym with full equipment")):
            return {
                "gym_or_home": "gym",
                "equipment": ["barbell", "dumbbell", "machine", "cable", "squat_rack", "pull_up_bar", "bench"],
                "confirmed_for_session": True,
            }
        if _has_any(text, ("machines and cables", "machines only", "cables only")):
            return {"gym_or_home": "gym", "equipment": ["machine", "cable"], "confirmed_for_session": True}
        if _has_any(text, ("barbell and rack", "barbell only", "barbell with rack")):
            return {"gym_or_home": "gym", "equipment": ["barbell", "squat_rack"], "confirmed_for_session": True}
        if _has_any(text, ("dumbbells only", "just dumbbells")):
            return {"gym_or_home": None, "equipment": ["dumbbell"], "confirmed_for_session": True}
        if _has_any(text, ("resistance bands only", "bands only", "resistance band only")):
            return {"gym_or_home": None, "equipment": ["resistance_bands"], "confirmed_for_session": True}
        if _has_any(text, ("bodyweight only", "no equipment")):
            return {"gym_or_home": None, "equipment": [], "confirmed_for_session": True}
        if _has_any(text, ("gym", "at a gym", "in the gym", "gym access")):
            # Location is known, but the exact equipment is not. Ask one
            # targeted follow-up instead of pretending a full gym is available.
            return {"gym_or_home": "gym", "equipment": [], "confirmed_for_session": False}
    return {}


def classify_coach_intent(
    user_message: str,
    user_profile: dict | None = None,
    prior_messages: list[dict] | None = None,
) -> dict[str, Any]:
    """Return deterministic intent tags, minimum data reads and any essential question."""
    text = _normalise(user_message)
    profile = user_profile if isinstance(user_profile, dict) else {}
    acute = _has_any(text, ACUTE_SAFETY_PHRASES)

    # A short answer to the Coach's last question continues that request; it
    # must not be reclassified as a new greeting or lose the original tool plan.
    pending = _pending_follow_up(prior_messages)
    if pending and not acute:
        decision, metadata = pending
        previous_intent = _intent_from_pending_question(decision, metadata)
        if previous_intent:
            continued = dict(previous_intent)
            question_key = decision.get("question_key")
            session_constraints = _session_constraints_from_answer(question_key, str(user_message))
            next_question = None
            if (
                previous_intent.get("primary_intent") == "workout_plan"
                and question_key in {"training_setup", "training_location", "available_equipment"}
                and session_constraints.get("gym_or_home") == "gym"
                and not session_constraints.get("equipment")
            ):
                next_question = {
                    "key": "available_equipment",
                    "question": "Which equipment can you use at that gym?",
                    "options": [
                        "Full gym equipment",
                        "Machines and cables only",
                        "Dumbbells only",
                        "Barbell and rack",
                    ],
                    "coach_message": "Got it — you train at a gym. I just need to confirm the equipment before choosing exercises.",
                    "response_type": "chat",
                }
            continued.update({
                "continuation": True,
                "continuation_of": question_key or previous_intent.get("primary_intent"),
                "follow_up_answer": str(user_message)[:300],
                "required_follow_up": next_question,
                "follow_up_required": next_question is not None,
                "is_set_log": False,
                "acute_safety_signal": False,
                "session_constraints": session_constraints,
            })
            return continued

    proposal_reference = _recent_workout_proposal_reference(prior_messages, text)
    if proposal_reference and not acute:
        return proposal_reference

    is_set_log = _looks_like_completed_set(text)

    if text in GREETING_MESSAGES:
        tags = ["greeting"]
        primary = "general_chat"
    else:
        tags = _detect_tags(text, is_set_log)
        if "injury" in tags:
            primary = "injury"
        elif "set_log" in tags:
            primary = "set_log"
        elif "workout_plan" in tags:
            primary = "workout_plan"
        elif "nutrition_plan" in tags:
            primary = "nutrition_plan"
        elif "nutrition_review" in tags:
            primary = "nutrition_review"
        elif "exercise_technique" in tags:
            primary = "exercise_technique"
        elif "weight_progress" in tags:
            primary = "weight_progress"
        elif "weekly_summary" in tags:
            primary = "weekly_summary"
        elif "training_progress" in tags:
            primary = "training_progress"
        elif "recovery" in tags:
            primary = "recovery"
        elif "consistency" in tags:
            primary = "consistency"
        elif "general_education" in tags:
            primary = "general_education"
        else:
            primary = "general_chat"

    # Use the primary intent's deterministic read policy first, then union in
    # secondary tags without issuing duplicate calls. Keep server reads bounded.
    required_tools: list[str] = []
    ordered_intents = [primary] + [tag for tag in tags if tag != primary]
    for intent in ordered_intents:
        for tool_name in TOOL_POLICY.get(intent, []):
            if tool_name not in required_tools:
                required_tools.append(tool_name)
    if any(tag in tags for tag in ("nutrition_plan", "nutrition_review")):
        if "get_nutrition_today" not in required_tools:
            required_tools.append("get_nutrition_today")
    required_tools = required_tools[:5]

    question = _missing_detail(primary, text, profile)
    session_constraints = (
        _session_constraints_from_answer("training_setup", user_message)
        if primary == "workout_plan"
        else {}
    )
    if session_constraints.get("confirmed_for_session"):
        question = None
    response_type_hint = RESPONSE_TYPE_HINTS.get(primary, "chat")
    return {
        "primary_intent": primary,
        "intent_tags": tags,
        "response_type_hint": response_type_hint,
        "required_tools": required_tools,
        "requires_research": bool(required_tools),
        "requires_evidence": primary in {"exercise_technique", "general_education"},
        "is_set_log": is_set_log and not acute,
        "acute_safety_signal": acute,
        "follow_up_required": question is not None,
        "required_follow_up": question,
        "continuation": False,
        "session_constraints": session_constraints,
    }


def enforce_minimum_question_policy(decision: dict, intent: dict) -> dict:
    """Enforce one focused question at most and honor deterministic blockers."""
    question = intent.get("required_follow_up")
    if not isinstance(question, dict):
        # Do not turn greetings, direct education answers or completed set
        # reports into onboarding. For other intents, retain a single model
        # question when it is genuinely needed and bound its choices.
        if (
            intent.get("primary_intent") in {"greeting", "general_education", "set_log"}
            or "greeting" in (intent.get("intent_tags") or [])
        ):
            decision["follow_up_question"] = None
            decision["question_options"] = []
            decision["question_key"] = None
            return decision

        existing_question = decision.get("follow_up_question")
        if not isinstance(existing_question, str) or not existing_question.strip():
            decision["follow_up_question"] = None
            decision["question_options"] = []
            decision["question_key"] = None
            return decision

        decision["follow_up_question"] = existing_question.strip()[:240]
        options = decision.get("question_options")
        decision["question_options"] = [
            value.strip()[:90]
            for value in (options if isinstance(options, list) else [])
            if isinstance(value, str) and value.strip()
        ][:5]
        key = decision.get("question_key")
        decision["question_key"] = key.strip()[:64] if isinstance(key, str) and key.strip() else None
        return decision

    decision["response_type"] = question.get("response_type") or "chat"
    decision["coach_message"] = question.get("coach_message") or decision.get("coach_message")
    decision["exercises"] = []
    decision["summary"] = None
    decision["follow_up_question"] = question["question"]
    decision["question_options"] = question.get("options") or []
    decision["question_key"] = question.get("key")
    decision["next_action"] = None
    decision["coach_insight"] = None
    return decision
