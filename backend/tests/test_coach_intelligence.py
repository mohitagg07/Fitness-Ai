from types import SimpleNamespace

import pytest

from agents.coach_intelligence import (
    classify_coach_intent,
    enforce_minimum_question_policy,
)
from db import memory_client


def test_completed_set_classifier_rejects_questions_and_future_hypotheticals():
    question = classify_coach_intent("Can I bench 80kg for 8 reps?")
    future = classify_coach_intent("I will bench 80kg x 8 next week")
    reported = classify_coach_intent("I just benched 80kg x 8")

    assert question["is_set_log"] is False
    assert future["is_set_log"] is False
    assert reported["is_set_log"] is True
    assert "set_log" in reported["intent_tags"]


def test_completed_set_classifier_accepts_compact_set_notation():
    result = classify_coach_intent("Bench press 60kg x 8")
    assert result["is_set_log"] is True
    assert result["primary_intent"] == "set_log"
    assert "get_recent_workouts" in result["required_tools"]


def test_soreness_is_not_automatically_classified_as_an_injury():
    result = classify_coach_intent("I am sore after leg day")
    assert result["primary_intent"] == "recovery"
    assert "injury" not in result["intent_tags"]


def test_injury_intent_retrieves_profile_recovery_and_recent_training():
    result = classify_coach_intent("My knee hurts when I squat")
    assert result["primary_intent"] == "injury"
    assert result["required_tools"] == [
        "get_profile_constraints",
        "get_recovery_checkins",
        "get_recent_workouts",
    ]
    assert result["required_follow_up"] is None


def test_missing_pain_location_asks_one_necessary_question():
    result = classify_coach_intent("Something hurts when I train")
    assert result["required_follow_up"]["key"] == "pain_location"
    assert result["follow_up_required"] is True


def test_acute_safety_signal_prevents_performance_logging():
    result = classify_coach_intent("I have chest pain and shortness of breath")
    assert result["acute_safety_signal"] is True
    assert result["is_set_log"] is False


def test_greeting_does_not_trigger_tools_or_follow_up():
    result = classify_coach_intent("Good morning")
    assert result["primary_intent"] == "general_chat"
    assert result["required_tools"] == []
    assert result["required_follow_up"] is None


def test_nutrition_plan_asks_about_unknown_allergies_once():
    result = classify_coach_intent("What should I eat for dinner?")
    assert result["primary_intent"] == "nutrition_plan"
    assert result["required_follow_up"]["key"] == "dietary_safety"
    assert "get_nutrition_today" in result["required_tools"]


def test_nutrition_plan_does_not_ask_again_when_user_states_allergy():
    result = classify_coach_intent(
        "What should I eat for dinner? I have a peanut allergy."
    )
    assert result["required_follow_up"] is None


def test_known_home_setup_defaults_to_bodyweight_without_reasking():
    result = classify_coach_intent(
        "Build a workout for me",
        {"gym_or_home": "home", "equipment": []},
    )
    assert result["primary_intent"] == "workout_plan"
    assert result["required_follow_up"] is None


def test_explicit_session_setup_is_used_without_follow_up():
    result = classify_coach_intent("Build me a workout at home with dumbbells")
    assert result["required_follow_up"] is None
    assert result["session_constraints"]["confirmed_for_session"] is True
    assert result["session_constraints"]["gym_or_home"] == "home"
    assert result["session_constraints"]["equipment"] == ["dumbbell"]


def test_unknown_workout_setup_asks_one_bounded_question():
    result = classify_coach_intent("Build me a workout")
    question = result["required_follow_up"]
    assert question["key"] == "training_setup"
    assert len(question["options"]) <= 6
    assert len(question["options"]) >= 3


def test_pending_setup_answer_continues_original_intent_and_reads():
    original = classify_coach_intent("Build me a workout")
    prior = [{
        "role": "assistant",
        "content": "What setup do you have for this session?",
        "metadata": {
            "coach_intelligence": original,
            "structured_decision": {
                "follow_up_question": "What setup do you have for this session?",
                "question_key": "training_setup",
            },
        },
    }]

    continued = classify_coach_intent(
        "Full gym access",
        {},
        prior_messages=prior,
    )

    assert continued["continuation"] is True
    assert continued["primary_intent"] == "workout_plan"
    assert continued["required_follow_up"] is None
    assert continued["required_tools"] == original["required_tools"]
    assert continued["session_constraints"]["confirmed_for_session"] is True
    assert "barbell" in continued["session_constraints"]["equipment"]


def test_required_question_overrides_llm_plan_and_clears_actions():
    intent = classify_coach_intent("Build me a workout")
    decision = {
        "response_type": "workout_plan",
        "coach_message": "Here is your workout.",
        "exercises": [{"name": "Bench Press"}],
        "summary": {"intensity": "Moderate"},
        "next_action": "Start now",
        "coach_insight": "Insight",
        "follow_up_question": None,
        "question_options": [],
    }

    result = enforce_minimum_question_policy(decision, intent)

    assert result["response_type"] == "chat"
    assert result["follow_up_question"] == intent["required_follow_up"]["question"]
    assert result["exercises"] == []
    assert result["summary"] is None
    assert result["next_action"] is None


def test_greeting_suppresses_optional_model_questions():
    intent = classify_coach_intent("Hey")
    result = enforce_minimum_question_policy(
        {"follow_up_question": "What is your goal?", "question_options": ["Bulk", "Cut"]},
        intent,
    )
    assert result["follow_up_question"] is None
    assert result["question_options"] == []


class _FakeMemoryQuery:
    def __init__(self, client):
        self.client = client
        self.operation = "select"
        self.filters = []
        self.payload = None

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, key, value):
        self.filters.append((key, value))
        return self

    def limit(self, *_args, **_kwargs):
        return self

    def order(self, *_args, **_kwargs):
        return self

    def insert(self, payload):
        self.operation = "insert"
        self.payload = payload
        return self

    def delete(self):
        self.operation = "delete"
        return self

    def upsert(self, payload, **_kwargs):
        self.operation = "insert"
        self.payload = payload
        return self

    def execute(self):
        if self.operation == "insert":
            row = {"id": "memory-new", **self.payload}
            self.client.memories.append(row)
            return SimpleNamespace(data=[{"id": row["id"]}])
        if self.operation == "delete":
            before = len(self.client.memories)
            self.client.memories = [
                row for row in self.client.memories
                if not all(row.get(key) == value for key, value in self.filters)
            ]
            deleted = before - len(self.client.memories)
            return SimpleNamespace(data=[{"id": "memory-deleted"}] if deleted else [])
        rows = [
            row for row in self.client.memories
            if all(row.get(key) == value for key, value in self.filters)
        ]
        return SimpleNamespace(data=rows)


class _FakeMemorySupabase:
    def __init__(self):
        self.memories = []
        self.queries = []

    def table(self, name):
        assert name == "coach_memories"
        query = _FakeMemoryQuery(self)
        self.queries.append(query)
        return query


def test_memory_writes_are_user_scoped_and_record_opt_in_source(monkeypatch):
    user_id = "athlete-123"
    client = _FakeMemorySupabase()
    memory_client._legacy_migration_checked.add(user_id)
    monkeypatch.setattr("db.supabase_client.get_supabase", lambda: client)

    memory_id = memory_client.remember(
        user_id,
        "I prefer evening training",
        category="schedule",
        source="automatic",
    )

    assert memory_id == "memory-new"
    row = client.memories[0]
    assert row["user_id"] == user_id
    assert row["source"] == "automatic"
    assert row["category"] == "schedule"


def test_memory_retrieval_is_user_scoped(monkeypatch):
    user_id = "athlete-123"
    client = _FakeMemorySupabase()
    client.memories = [
        {"id": "mine", "user_id": user_id, "fact": "I prefer evening workouts", "category": "schedule"},
        {"id": "other", "user_id": "athlete-456", "fact": "Likes morning cardio", "category": "schedule"},
    ]
    memory_client._legacy_migration_checked.add(user_id)
    monkeypatch.setattr("db.supabase_client.get_supabase", lambda: client)

    facts = memory_client.recall_all(user_id)

    assert [row["id"] for row in facts] == ["mine"]
    assert ("user_id", user_id) in client.queries[-1].filters


def test_memory_deletion_is_scoped_by_both_id_and_user(monkeypatch):
    user_id = "athlete-123"
    client = _FakeMemorySupabase()
    client.memories = [
        {"id": "memory-1", "user_id": user_id, "fact": "I like walking"},
        {"id": "memory-2", "user_id": "athlete-456", "fact": "I like running"},
    ]
    monkeypatch.setattr("db.supabase_client.get_supabase", lambda: client)

    with pytest.raises(LookupError):
        memory_client.forget(user_id, "memory-2")

    assert len(client.memories) == 2
    assert ("id", "memory-2") in client.queries[-1].filters
    assert ("user_id", user_id) in client.queries[-1].filters


def test_memory_table_missing_detection_is_specific():
    assert memory_client._is_missing_memory_table(
        RuntimeError("PGRST205: Could not find the table 'public.coach_memories' in schema cache")
    )
    assert not memory_client._is_missing_memory_table(RuntimeError("network timeout"))


def test_memory_recall_ranks_relevant_personal_facts(monkeypatch):
    monkeypatch.setattr(
        memory_client,
        "recall_all",
        lambda _user_id: [
            {"fact": "I prefer evening workouts"},
            {"fact": "I avoid peanuts and dairy"},
            {"fact": "I train at home with dumbbells"},
        ],
    )
    result = memory_client.recall("athlete-123", "build an evening workout", n_results=2)
    assert result[0] == "I prefer evening workouts"


def test_memory_storage_status_reports_durable_supabase_table(monkeypatch):
    client = _FakeMemorySupabase()
    monkeypatch.setattr("db.supabase_client.get_supabase", lambda: client)

    status = memory_client.get_memory_storage_status()

    assert status == {"status": "durable", "migration_required": False}


def test_memory_storage_status_reports_missing_migration(monkeypatch):
    class MissingTableQuery:
        def select(self, *_args, **_kwargs):
            return self

        def limit(self, *_args, **_kwargs):
            return self

        def execute(self):
            raise RuntimeError(
                "PGRST205: Could not find the table 'public.coach_memories' in schema cache"
            )

    class MissingTableSupabase:
        def table(self, name):
            assert name == "coach_memories"
            return MissingTableQuery()

    monkeypatch.setattr(
        "db.supabase_client.get_supabase",
        lambda: MissingTableSupabase(),
    )

    status = memory_client.get_memory_storage_status()

    assert status["status"] == "migration_required"
    assert status["migration_required"] is True
    assert status["migration_file"] == "MIGRATION_v16_coach_memories_supabase.sql"


def test_memory_write_fails_closed_when_durable_table_is_missing(monkeypatch):
    class MissingTableQuery:
        def select(self, *_args, **_kwargs):
            return self

        def eq(self, *_args, **_kwargs):
            return self

        def limit(self, *_args, **_kwargs):
            return self

        def execute(self):
            raise RuntimeError(
                "PGRST205: Could not find the table 'public.coach_memories' in schema cache"
            )

    class MissingTableSupabase:
        def table(self, name):
            assert name == "coach_memories"
            return MissingTableQuery()

    user_id = "athlete-migration-pending"
    monkeypatch.setattr(memory_client, "_migrate_legacy_memories", lambda *_args: None)
    monkeypatch.setattr(
        "db.supabase_client.get_supabase",
        lambda: MissingTableSupabase(),
    )
    monkeypatch.setattr(
        memory_client,
        "get_memory_collection",
        lambda: (_ for _ in ()).throw(AssertionError("must not write to ephemeral Chroma")),
    )

    result = memory_client.remember(
        user_id,
        "I prefer evening training",
        category="schedule",
        source="manual",
    )

    assert result is None


def test_readiness_question_reads_recovery_and_recent_training():
    result = classify_coach_intent("Can I train today?")
    assert result["primary_intent"] == "recovery"
    assert result["required_tools"] == [
        "get_recovery_checkins",
        "get_recent_workouts",
    ]


def test_training_history_question_reads_recent_sessions():
    result = classify_coach_intent("What did I train last week?")
    assert result["primary_intent"] == "training_progress"
    assert "get_recent_workouts" in result["required_tools"]


def test_motivation_and_consistency_question_uses_training_context():
    result = classify_coach_intent("I don't feel like training today")
    assert result["primary_intent"] == "consistency"
    assert "get_recent_workouts" in result["required_tools"]


def test_home_with_barbell_is_a_session_only_constraint():
    result = classify_coach_intent("Build a workout at home with a barbell")
    assert result["required_follow_up"] is None
    assert result["session_constraints"] == {
        "gym_or_home": "home",
        "equipment": ["barbell"],
        "confirmed_for_session": True,
    }


def test_plain_gym_answer_asks_for_equipment_instead_of_assuming_full_gym():
    original = classify_coach_intent("Build me a workout")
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

    result = classify_coach_intent("Gym", {}, prior_messages=prior)

    assert result["continuation"] is True
    assert result["required_follow_up"]["key"] == "available_equipment"
    assert result["required_follow_up"]["question"] == "Which equipment can you use at that gym?"
    assert result["session_constraints"]["confirmed_for_session"] is False


def test_agentic_nutrition_result_is_the_single_source_for_the_card():
    import json
    from agents.coach_agent import load_nutrition_and_weight_node

    state = {
        "emergency": False,
        "agent_tool_context": [{
            "tool": "get_nutrition_today",
            "available": True,
            "result": json.dumps({
                "available": True,
                "date": "2026-11-28",
                "logged": True,
                "totals": {
                    "calories": 620,
                    "protein_g": 42,
                    "carbs_g": 70,
                    "fat_g": 18,
                    "water_ml": 400,
                },
            }),
        }],
    }

    load_nutrition_and_weight_node(state)

    assert state["nutrition_today"]["available"] is True
    assert state["nutrition_today"]["protein_g"] == 42
    assert state["nutrition_today"]["date"] == "2026-11-28"


def test_failed_nutrition_tool_does_not_become_an_empty_log_card():
    from agents.coach_agent import load_nutrition_and_weight_node

    state = {
        "emergency": False,
        "agent_tool_context": [{
            "tool": "get_nutrition_today",
            "available": False,
            "result": '{"available": false, "message": "Supabase unavailable"}',
        }],
    }

    load_nutrition_and_weight_node(state)

    assert state["nutrition_today"]["available"] is False
    assert state["nutrition_today"]["logged"] is False


def test_successful_empty_weight_tool_is_not_reported_as_unavailable():
    import json
    from agents.coach_agent import load_nutrition_and_weight_node

    state = {
        "emergency": False,
        "agent_tool_context": [{
            "tool": "get_weight_trend",
            "available": True,
            "result": json.dumps({
                "available": True,
                "has_data": False,
                "window_days": 30,
                "message": "No body-weight entries were logged in this window.",
            }),
        }],
    }

    load_nutrition_and_weight_node(state)

    assert state["weight_trend"]["available"] is True
    assert state["weight_trend"]["has_data"] is False


def test_compound_workout_and_meal_plan_prefetches_all_essential_sources():
    result = classify_coach_intent("Build my workout and meal plan for today")

    assert result["primary_intent"] == "workout_plan"
    assert result["required_tools"] == [
        "get_profile_constraints",
        "get_recent_workouts",
        "get_recovery_checkins",
        "get_nutrition_today",
    ]
