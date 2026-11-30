from agents.coach_intelligence import (
    classify_coach_intent,
    enforce_minimum_question_policy,
)


def test_completed_set_classifier_rejects_hypotheticals_and_future_plans():
    question = classify_coach_intent("Can I bench 80kg for 8 reps?")
    future = classify_coach_intent("I will bench 80kg x 8 next week")
    reported = classify_coach_intent("I just benched 80kg x 8")

    assert question["is_set_log"] is False
    assert future["is_set_log"] is False
    assert reported["is_set_log"] is True
    assert reported["primary_intent"] == "set_log"


def test_compact_set_notation_is_treated_as_reported_performance():
    result = classify_coach_intent("Bench press 60kg x 8")
    assert result["is_set_log"] is True
    assert "get_recent_workouts" in result["required_tools"]


def test_soreness_is_recovery_not_an_injury_diagnosis():
    result = classify_coach_intent("I am sore after leg day")
    assert result["primary_intent"] == "recovery"
    assert "injury" not in result["intent_tags"]


def test_injury_question_reads_profile_recovery_and_training_history():
    result = classify_coach_intent("My knee hurts when I squat")
    assert result["primary_intent"] == "injury"
    assert result["required_tools"] == [
        "get_profile_constraints",
        "get_recovery_checkins",
        "get_recent_workouts",
    ]
    assert result["required_follow_up"] is None


def test_unknown_pain_location_gets_one_focused_question():
    result = classify_coach_intent("Something hurts when I train")
    assert result["required_follow_up"]["key"] == "pain_location"


def test_acute_safety_signal_prevents_set_parsing():
    result = classify_coach_intent("I have chest pain and shortness of breath")
    assert result["acute_safety_signal"] is True
    assert result["is_set_log"] is False


def test_greeting_does_not_trigger_data_reads_or_follow_up():
    result = classify_coach_intent("Good morning")
    assert result["primary_intent"] == "general_chat"
    assert result["required_tools"] == []
    assert result["required_follow_up"] is None


def test_nutrition_plan_asks_about_unknown_allergies_once():
    result = classify_coach_intent("What should I eat for dinner?")
    assert result["primary_intent"] == "nutrition_plan"
    assert result["required_follow_up"]["key"] == "dietary_safety"
    assert "get_nutrition_today" in result["required_tools"]


def test_nutrition_plan_uses_allergy_stated_in_the_message():
    result = classify_coach_intent("What should I eat? I have a peanut allergy.")
    assert result["required_follow_up"] is None


def test_home_profile_defaults_to_bodyweight_without_reasking():
    result = classify_coach_intent(
        "Build a workout for me",
        {"gym_or_home": "home", "equipment": []},
    )
    assert result["primary_intent"] == "workout_plan"
    assert result["required_follow_up"] is None


def test_explicit_session_equipment_is_confirmed_without_profile_mutation():
    result = classify_coach_intent("Build a workout at home with dumbbells")
    assert result["required_follow_up"] is None
    assert result["session_constraints"] == {
        "gym_or_home": "home",
        "equipment": ["dumbbell"],
        "confirmed_for_session": True,
    }


def test_unconfigured_workout_setup_is_deferred_until_approved_plan_lookup():
    result = classify_coach_intent("Build me a workout")
    assert result["required_follow_up"] is None
    assert "get_active_training_plan" in result["required_tools"]
    assert "get_profile_constraints" in result["required_tools"]


def test_pending_follow_up_continues_the_original_intent():
    original = classify_coach_intent("Build me a workout")
    original["required_follow_up"] = {
        "key": "training_setup",
        "question": "What setup do you have for this session?",
        "options": ["Home", "Full gym"],
        "response_type": "chat",
    }
    prior = [{
        "role": "assistant",
        "content": original["required_follow_up"]["question"],
        "metadata": {
            "coach_intelligence": original,
            "structured_decision": {
                "follow_up_question": original["required_follow_up"]["question"],
                "question_key": "training_setup",
            },
        },
    }]

    continued = classify_coach_intent("Full gym access", {}, prior_messages=prior)
    assert continued["continuation"] is True
    assert continued["primary_intent"] == "workout_plan"
    assert continued["required_follow_up"] is None
    assert continued["required_tools"] == original["required_tools"]
    assert continued["session_constraints"]["confirmed_for_session"] is True


def test_plain_gym_answer_asks_one_equipment_question_instead_of_assuming_access():
    original = classify_coach_intent("Build me a workout")
    original["required_follow_up"] = {
        "key": "training_setup",
        "question": "What setup do you have for this session?",
        "options": ["Home", "Full gym"],
        "response_type": "chat",
    }
    prior = [{
        "role": "assistant",
        "content": original["required_follow_up"]["question"],
        "metadata": {
            "coach_intelligence": original,
            "structured_decision": {
                "follow_up_question": original["required_follow_up"]["question"],
                "question_key": "training_setup",
            },
        },
    }]

    continued = classify_coach_intent("Gym", {}, prior_messages=prior)
    assert continued["required_follow_up"]["key"] == "available_equipment"
    assert continued["session_constraints"]["confirmed_for_session"] is False


def test_weekly_summary_is_a_distinct_data_grounded_intent():
    result = classify_coach_intent("Give me my weekly summary")
    assert result["primary_intent"] == "weekly_summary"
    assert result["response_type_hint"] == "weekly_summary"
    assert "get_recent_workouts" in result["required_tools"]


def test_compound_workout_and_meal_request_retrieves_both_domains():
    result = classify_coach_intent("Build my workout and meal plan for today")
    assert result["primary_intent"] == "workout_plan"
    assert "get_active_training_plan" in result["required_tools"]
    assert "get_nutrition_today" in result["required_tools"]
    assert len(result["required_tools"]) <= 5


def test_required_follow_up_overrides_a_model_generated_plan():
    # Equipment follow-up is decided after profile + approved-plan retrieval.
    # This unit test isolates the downstream enforcement of a required question.
    intent = classify_coach_intent("Build me a workout")
    intent["required_follow_up"] = {
        "key": "training_setup",
        "question": "What setup do you have for this session?",
        "options": ["Home", "Full gym access"],
        "coach_message": "I need your training setup to choose suitable exercises.",
        "response_type": "chat",
    }
    decision = {
        "response_type": "workout_plan",
        "coach_message": "Here is a workout.",
        "exercises": [{"name": "Bench Press"}],
        "summary": {"intensity": "Moderate"},
        "next_action": "Start now",
        "coach_insight": "A generic insight",
        "follow_up_question": None,
        "question_options": [],
    }

    result = enforce_minimum_question_policy(decision, intent)
    assert result["response_type"] == "chat"
    assert result["follow_up_question"] == intent["required_follow_up"]["question"]
    assert result["exercises"] == []
    assert result["summary"] is None
    assert result["next_action"] is None


def test_greeting_suppresses_optional_model_question():
    intent = classify_coach_intent("Hey")
    result = enforce_minimum_question_policy(
        {"follow_up_question": "What is your goal?", "question_options": ["Bulk", "Cut"]},
        intent,
    )
    assert result["follow_up_question"] is None
    assert result["question_options"] == []


def test_home_follow_up_chip_with_em_dash_is_parsed_correctly():
    result = classify_coach_intent("Build me a workout")
    result["required_follow_up"] = {
        "key": "training_setup",
        "question": "What setup do you have for this session?",
        "options": ["Home — dumbbells only"],
        "response_type": "chat",
    }
    prior = [{
        "role": "assistant",
        "content": result["required_follow_up"]["question"],
        "metadata": {
            "coach_intelligence": result,
            "structured_decision": {
                "follow_up_question": result["required_follow_up"]["question"],
                "question_key": "training_setup",
            },
        },
    }]

    continued = classify_coach_intent("Home — dumbbells only", {}, prior_messages=prior)

    assert continued["session_constraints"]["gym_or_home"] == "home"
    assert continued["session_constraints"]["equipment"] == ["dumbbell"]
    assert continued["session_constraints"]["confirmed_for_session"] is True


def test_resistance_band_only_follow_up_chip_is_parsed_correctly():
    result = classify_coach_intent("Build me a workout")
    result["required_follow_up"] = {
        "key": "training_setup",
        "question": "What setup do you have for this session?",
        "options": ["Resistance bands only"],
        "response_type": "chat",
    }
    prior = [{
        "role": "assistant",
        "content": result["required_follow_up"]["question"],
        "metadata": {
            "coach_intelligence": result,
            "structured_decision": {
                "follow_up_question": result["required_follow_up"]["question"],
                "question_key": "training_setup",
            },
        },
    }]

    continued = classify_coach_intent("Resistance bands only", {}, prior_messages=prior)

    assert continued["session_constraints"]["equipment"] == ["resistance_bands"]
    assert continued["session_constraints"]["confirmed_for_session"] is True


def test_short_workout_revision_uses_recent_structured_proposal():
    prior = [{
        "role": "assistant",
        "content": "Here is your proposed workout.",
        "metadata": {
            "structured_decision": {
                "response_type": "workout_plan",
                "workout_type": "push",
                "session_constraints": {
                    "gym_or_home": "home",
                    "equipment": ["dumbbell"],
                    "confirmed_for_session": True,
                },
            },
            "coach_intelligence": {
                "primary_intent": "workout_plan",
            },
        },
    }]

    result = classify_coach_intent("Make it easier", {}, prior_messages=prior)

    assert result["primary_intent"] == "workout_plan"
    assert result["continuation"] is True
    assert result["required_tools"]
    assert result["session_constraints"]["equipment"] == ["dumbbell"]



def test_seven_day_audit_routes_to_required_read_only_sources():
    prompt = (
        "Run an audit of my last 7 days. Check my recent completed workouts, "
        "recovery check-ins and today's logged nutrition. Compare the data, "
        "identify one bottleneck, then give me the three highest-value actions "
        "for the next week. Use only returned data and keep this read-only."
    )

    result = classify_coach_intent(prompt)

    assert result["primary_intent"] == "weekly_summary"
    assert {
        "get_recent_workouts",
        "get_recovery_checkins",
        "get_nutrition_today",
        "get_active_training_plan",
    }.issubset(set(result["required_tools"]))
    assert len(result["required_tools"]) <= 5
    assert result["requires_research"] is True
