from schemas.models import PerformanceLog, ResponseType, StructuredDecision


def _valid_exercise(name: str):
    return {
        "name": name,
        "sets": 3,
        "reps": "8-10",
        "weight": "RPE 7",
        "rest": "90 sec",
        "focus": "Controlled eccentric",
    }


def test_complete_workout_plan_and_server_metadata_survive_schema():
    decision = StructuredDecision.model_validate({
        "response_type": "workout_plan",
        "coach_message": "This session matches your available equipment and current training focus.",
        "workout_type": "full_body",
        "exercises": [
            _valid_exercise("Goblet Squat"),
            _valid_exercise("Dumbbell Row"),
            _valid_exercise("Push-up"),
        ],
        "summary": {
            "intensity": "Moderate",
            "estimated_time": "40 min",
            "reason": "A balanced session for the current training context.",
        },
        "knowledge_sources": [
            {"title": "WHO activity guidance", "url": "https://www.who.int/initiatives/behealthy/physical-activity", "category": "activity"},
            {"title": "Untrusted URL", "url": "javascript:alert(1)", "category": "invalid"},
        ],
        "agent_activity": {"tools_used": ["get_recent_workouts"], "tool_rounds": 1},
    })

    output = decision.model_dump(mode="json")
    assert output["response_type"] == "workout_plan"
    assert len(output["exercises"]) == 3
    assert output["knowledge_sources"] == [
        {
            "title": "WHO activity guidance",
            "url": "https://www.who.int/initiatives/behealthy/physical-activity",
            "category": "activity",
        }
    ]
    assert output["agent_activity"]["tools_used"] == ["get_recent_workouts"]


def test_incomplete_workout_is_downgraded_instead_of_displayed_as_a_plan():
    decision = StructuredDecision.model_validate({
        "response_type": "workout_plan",
        "coach_message": "Here is your plan.",
        "workout_type": "legs",
        "exercises": [_valid_exercise("Squat"), _valid_exercise("Lunge")],
        "summary": {"intensity": "High", "estimated_time": "35 min", "reason": "Leg day"},
    })

    assert decision.response_type == ResponseType.chat
    assert decision.exercises == []
    assert "couldn't validate" in (decision.coach_message or "").lower()


def test_invalid_exercises_are_filtered_before_plan_validation():
    decision = StructuredDecision.model_validate({
        "response_type": "workout_plan",
        "coach_message": "A workout suggestion.",
        "workout_type": "upper",
        "exercises": [
            _valid_exercise("Press"),
            {"name": "Bad Row", "sets": -4, "reps": ""},
            _valid_exercise("Row"),
            _valid_exercise("Pulldown"),
        ],
        "summary": {"intensity": "Moderate", "estimated_time": "40 min", "reason": "Upper body"},
    })

    assert decision.response_type == ResponseType.workout_plan
    assert [exercise.name for exercise in decision.exercises] == ["Press", "Row", "Pulldown"]


def test_weekly_summary_is_a_supported_public_response_type():
    decision = StructuredDecision.model_validate({
        "response_type": "weekly_summary",
        "coach_message": "Here is your weekly summary.",
    })
    assert decision.response_type == ResponseType.weekly_summary


def test_performance_log_rejects_negative_weights_and_invalid_rpe():
    valid = PerformanceLog.model_validate({
        "exercise_name": "Bench Press",
        "weight_kg": 60,
        "reps_completed": 8,
        "user_reported_rpe": 8.5,
    })
    assert valid.weight_kg == 60

    for payload in (
        {"exercise_name": "Bench Press", "weight_kg": -60, "reps_completed": 8},
        {"exercise_name": "Bench Press", "weight_kg": 60, "reps_completed": 0},
        {"exercise_name": "Bench Press", "weight_kg": 60, "reps_completed": 8, "user_reported_rpe": 12},
    ):
        try:
            PerformanceLog.model_validate(payload)
        except Exception:
            pass
        else:
            raise AssertionError("Invalid workout log unexpectedly passed validation")

def test_nutrition_snapshot_accepts_only_structured_server_intake():
    decision = StructuredDecision.model_validate({
        "response_type": "nutrition_tip",
        "coach_message": "I reviewed your logged food.",
        "nutrition_today": {
            "date": "2026-11-28",
            "logged": True,
            "consumed": {"calories": 450, "protein_g": 25, "carbs_g": 55, "fat_g": 12, "water_ml": 300},
            "targets": {},
            "remaining": {},
        },
    })
    assert decision.nutrition_today is not None
    assert decision.nutrition_today.consumed["protein_g"] == 25
    assert decision.nutrition_today.targets == {}


def test_weekly_summary_schema_distinguishes_unlogged_from_rest():
    decision = StructuredDecision.model_validate({
        "response_type": "weekly_summary",
        "coach_message": "Here is your verified training week.",
        "days": [
            {"label": "Mon", "date": "2026-11-23", "trained": False, "rest": False, "status": "unlogged"},
            {"label": "Tue", "date": "2026-11-24", "trained": False, "rest": True, "status": "rest"},
        ],
        "stats": {"sessions": 0},
    })
    assert decision.days[0].status == "unlogged"
    assert decision.days[0].rest is False
    assert decision.days[1].status == "rest"


def test_weekly_summary_builder_uses_only_authenticated_workout_tool_rows():
    from datetime import timedelta
    from agents.coach_agent import _build_verified_weekly_summary
    from services.timezone import local_today
    import json

    today = local_today("Asia/Kolkata")
    trained_date = (today - timedelta(days=4)).isoformat()
    rest_date = (today - timedelta(days=3)).isoformat()
    active_date = (today - timedelta(days=1)).isoformat()
    unlogged_date = (today - timedelta(days=2)).isoformat()

    result = _build_verified_weekly_summary({
        "user_profile": {"timezone": "Asia/Kolkata"},
        "agent_tool_context": [{
            "tool": "get_recent_workouts",
            "result": json.dumps({
                "available": True,
                "window_days": 7,
                "sessions": [
                    {"session_date": trained_date, "status": "completed", "completed": True, "workout_type": "push", "total_volume_kg": 5000},
                    {"session_date": rest_date, "status": "completed", "completed": True, "workout_type": "rest", "total_volume_kg": 0},
                    {"session_date": active_date, "status": "active", "completed": False, "workout_type": "legs", "total_volume_kg": 0},
                ],
            }),
        }],
    })

    assert result is not None
    assert result["stats"]["sessions"] == 1
    assert result["stats"]["total_volume_kg"] == 5000
    by_date = {day["date"]: day for day in result["days"]}
    assert by_date[trained_date]["status"] == "trained"
    assert by_date[rest_date]["status"] == "rest"
    assert by_date[active_date]["status"] == "in_progress"
    assert by_date[unlogged_date]["status"] == "unlogged"


def test_weekly_summary_builder_fails_closed_without_available_tool_data():
    from agents.coach_agent import _build_verified_weekly_summary
    import json

    result = _build_verified_weekly_summary({
        "user_profile": {"timezone": "Asia/Kolkata"},
        "agent_tool_context": [{
            "tool": "get_recent_workouts",
            "result": json.dumps({"available": False, "message": "not available"}),
        }],
    })
    assert result is None
