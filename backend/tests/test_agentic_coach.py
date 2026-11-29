import json
from datetime import date
from types import SimpleNamespace

from agents.agentic_research import MAX_TOOL_ROUNDS, route_after_agent
from agents.coach_tools import build_coach_tools
from db import memory_client


def test_agentic_research_routes_only_tool_calls_and_caps_tool_rounds():
    plain = SimpleNamespace(tool_calls=[])
    call = SimpleNamespace(tool_calls=[{"name": "get_recent_workouts", "args": {}, "id": "t1"}])

    assert route_after_agent({"messages": [plain], "tool_rounds": 1}) == "__end__"
    assert route_after_agent({"messages": [call], "tool_rounds": 1}) == "tools"
    assert route_after_agent({"messages": [call], "tool_rounds": MAX_TOOL_ROUNDS}) == "tools"
    assert route_after_agent({"messages": [call], "tool_rounds": MAX_TOOL_ROUNDS + 1}) == "limit"


def test_coach_tool_registry_is_read_only_and_user_scoped():
    tools = build_coach_tools(
        user_id="athlete-123",
        profile={
            "goal": "bulk",
            "equipment": ["dumbbell"],
            "password": "must-not-be-returned",
        },
    )
    by_name = {tool.name: tool for tool in tools}

    assert set(by_name) == {
        "get_recent_workouts",
        "get_nutrition_today",
        "get_recovery_checkins",
        "get_weight_trend",
        "get_profile_constraints",
        "get_active_training_plan",
        "search_fitness_evidence",
    }
    profile = json.loads(by_name["get_profile_constraints"].invoke({}))
    assert profile["goal"] == "bulk"
    assert profile["equipment"] == ["dumbbell"]
    assert "password" not in profile


def test_nutrition_tool_scopes_query_to_authenticated_user(monkeypatch):
    class Query:
        def __init__(self):
            self.filters = []
        def select(self, *_args, **_kwargs):
            return self
        def eq(self, key, value):
            self.filters.append((key, value))
            return self
        def order(self, *_args, **_kwargs):
            return self
        def execute(self):
            return SimpleNamespace(data=[{
                "meal_name": "Lunch",
                "calories": 500,
                "protein_g": 30,
                "carbs_g": 50,
                "fat_g": 10,
                "water_ml": 250,
            }])

    class Supabase:
        def __init__(self):
            self.query = Query()
        def table(self, name):
            assert name == "nutrition_logs"
            return self.query

    client = Supabase()
    monkeypatch.setattr("agents.coach_tools.get_supabase", lambda: client)
    tool = next(t for t in build_coach_tools("athlete-123") if t.name == "get_nutrition_today")
    result = json.loads(tool.invoke({}))

    assert ("user_id", "athlete-123") in client.query.filters
    assert result["logged"] is True
    assert result["totals"]["protein_g"] == 30


def test_auto_memory_is_disabled_for_new_users_and_persisted_in_profile(monkeypatch):
    class ProfileQuery:
        def __init__(self, client):
            self.client = client
            self.operation = "read"
            self.payload = None
            self.filters = []

        def table(self, name):
            assert name == "profiles"
            return self

        def select(self, *_args, **_kwargs):
            return self

        def update(self, payload):
            self.operation = "update"
            self.payload = payload
            return self

        def eq(self, key, value):
            self.filters.append((key, value))
            return self

        def limit(self, _value):
            return self

        def execute(self):
            if self.operation == "update":
                self.client.profile.update(self.payload)
            return SimpleNamespace(data=[self.client.profile] if self.client.profile else [])

    class Supabase:
        def __init__(self):
            self.profile = {"id": "athlete-123", "coach_auto_memory_enabled": False}
            self.queries = []

        def table(self, _name):
            query = ProfileQuery(self)
            self.queries.append(query)
            return query

    client = Supabase()
    monkeypatch.setattr("db.supabase_client.get_supabase", lambda: client)

    assert memory_client.get_auto_memory_enabled("athlete-123") is False
    memory_client.set_auto_memory_enabled("athlete-123", True)
    assert memory_client.get_auto_memory_enabled("athlete-123") is True
    memory_client.set_auto_memory_enabled("athlete-123", False)
    assert memory_client.get_auto_memory_enabled("athlete-123") is False
    assert all(("id", "athlete-123") in query.filters for query in client.queries)
    assert client.profile["coach_auto_memory_enabled"] is False

def test_langgraph_executes_a_requested_tool_and_returns_its_result(monkeypatch):
    import asyncio
    from langchain_core.messages import AIMessage
    from langchain_core.tools import StructuredTool
    from agents import agentic_research

    def fake_lookup() -> str:
        """Return a deterministic test record."""
        return '{"available": true, "sessions": 2}'

    tool = StructuredTool.from_function(
        fake_lookup,
        name="fake_lookup",
        description="Read the deterministic test record.",
    )

    class FakeModel:
        def __init__(self):
            self.calls = 0
        def bind_tools(self, _tools):
            return self
        async def ainvoke(self, _messages):
            self.calls += 1
            if self.calls == 1:
                return AIMessage(
                    content="",
                    tool_calls=[{
                        "name": "fake_lookup",
                        "args": {},
                        "id": "call-test-1",
                        "type": "tool_call",
                    }],
                )
            return AIMessage(content="The data lookup returned two sessions.")

    fake_model = FakeModel()
    monkeypatch.setattr(agentic_research, "build_coach_tools", lambda **_kwargs: [tool])
    result = asyncio.run(
        agentic_research.run_agentic_research(
            llm=fake_model,
            user_id="athlete-123",
            user_message="How many recent workouts do I have?",
        )
    )

    assert result["available"] is True
    assert result["tools_used"] == ["fake_lookup"]
    assert result["tool_rounds"] == 1
    assert "sessions" in result["findings"][0]["result"]
    assert "two sessions" in result["research_note"]

def test_recent_workout_tool_excludes_drafts_and_future_sessions(monkeypatch):
    class Query:
        def __init__(self, table_name):
            self.table_name = table_name
            self.filters = []
        def select(self, *_args, **_kwargs):
            return self
        def eq(self, key, value):
            self.filters.append(("eq", key, value))
            return self
        def gte(self, key, value):
            self.filters.append(("gte", key, value))
            return self
        def lte(self, key, value):
            self.filters.append(("lte", key, value))
            return self
        def in_(self, key, values):
            self.filters.append(("in", key, values))
            return self
        def order(self, *_args, **_kwargs):
            return self
        def limit(self, *_args, **_kwargs):
            return self
        def execute(self):
            if self.table_name == "workout_sessions":
                return SimpleNamespace(data=[{
                    "id": "session-1",
                    "session_date": "2026-11-20",
                    "status": "completed",
                    "completed": True,
                }])
            return SimpleNamespace(data=[{
                "session_id": "session-1",
                "exercise_name": "Squat",
                "weight_kg": 60,
                "reps": 8,
                "rpe": 8,
                "is_warmup": False,
            }])

    class Supabase:
        def __init__(self):
            self.queries = {}
        def table(self, name):
            query = Query(name)
            self.queries[name] = query
            return query

    client = Supabase()
    monkeypatch.setattr("agents.coach_tools.get_supabase", lambda: client)
    tool = next(t for t in build_coach_tools("athlete-123") if t.name == "get_recent_workouts")
    result = json.loads(tool.invoke({"days": 7, "limit": 8}))

    session_filters = client.queries["workout_sessions"].filters
    assert ("eq", "user_id", "athlete-123") in session_filters
    assert any(item[0:2] == ("in", "status") and "draft" not in item[2] for item in session_filters)
    assert any(item[0:2] == ("lte", "session_date") for item in session_filters)
    assert result["count"] == 1
    assert result["exercise_logs"][0]["exercise_name"] == "Squat"


def test_recovery_tool_uses_local_date_window_and_user_scope(monkeypatch):
    class Query:
        def __init__(self):
            self.filters = []
        def select(self, *_args, **_kwargs):
            return self
        def eq(self, key, value):
            self.filters.append(("eq", key, value))
            return self
        def gte(self, key, value):
            self.filters.append(("gte", key, value))
            return self
        def lte(self, key, value):
            self.filters.append(("lte", key, value))
            return self
        def order(self, *_args, **_kwargs):
            return self
        def limit(self, *_args, **_kwargs):
            return self
        def execute(self):
            return SimpleNamespace(data=[])

    class Supabase:
        def __init__(self):
            self.query = Query()
        def table(self, name):
            assert name == "recovery_checkins"
            return self.query

    client = Supabase()
    monkeypatch.setattr("agents.coach_tools.get_supabase", lambda: client)
    tool = next(t for t in build_coach_tools(
        "athlete-123",
        profile={"timezone": "Asia/Kolkata"},
    ) if t.name == "get_recovery_checkins")
    result = json.loads(tool.invoke({"days": 7}))

    assert ("eq", "user_id", "athlete-123") in client.query.filters
    assert any(item[0:2] == ("gte", "local_date") for item in client.query.filters)
    assert any(item[0:2] == ("lte", "local_date") for item in client.query.filters)
    assert result["source_type"] == "athlete_reported"

def test_nutrition_tool_uses_the_athletes_local_calendar_date(monkeypatch):
    class Query:
        def __init__(self):
            self.filters = []
        def select(self, *_args, **_kwargs):
            return self
        def eq(self, key, value):
            self.filters.append((key, value))
            return self
        def order(self, *_args, **_kwargs):
            return self
        def execute(self):
            return SimpleNamespace(data=[{
                "meal_name": "Breakfast",
                "calories": 450,
                "protein_g": 25,
                "carbs_g": 55,
                "fat_g": 12,
                "water_ml": 300,
                "log_date": "2026-11-28",
            }])

    class Supabase:
        def __init__(self):
            self.query = Query()
        def table(self, name):
            assert name == "nutrition_logs"
            return self.query

    client = Supabase()
    monkeypatch.setattr("agents.coach_tools.get_supabase", lambda: client)
    monkeypatch.setattr("agents.coach_tools.local_today", lambda _timezone: date(2026, 11, 28))
    tool = next(t for t in build_coach_tools(
        "athlete-123",
        profile={"timezone": "Asia/Kolkata"},
    ) if t.name == "get_nutrition_today")
    result = json.loads(tool.invoke({}))

    assert ("user_id", "athlete-123") in client.query.filters
    assert ("log_date", "2026-11-28") in client.query.filters
    assert result["date"] == "2026-11-28"
    assert result["totals"]["protein_g"] == 25

def test_agentic_research_marks_unavailable_tool_results_separately(monkeypatch):
    import asyncio
    from langchain_core.messages import AIMessage
    from langchain_core.tools import StructuredTool
    from agents import agentic_research

    def unavailable_lookup() -> str:
        """Simulate a data source that is unavailable."""
        return '{"available": false, "message": "not available"}'

    tool = StructuredTool.from_function(
        unavailable_lookup,
        name="unavailable_lookup",
        description="Read a source that may be unavailable.",
    )

    class FakeModel:
        def __init__(self):
            self.calls = 0
        def bind_tools(self, _tools):
            return self
        async def ainvoke(self, _messages):
            self.calls += 1
            if self.calls == 1:
                return AIMessage(
                    content="",
                    tool_calls=[{
                        "name": "unavailable_lookup",
                        "args": {},
                        "id": "call-unavailable-1",
                        "type": "tool_call",
                    }],
                )
            return AIMessage(content="That source was unavailable.")

    monkeypatch.setattr(agentic_research, "build_coach_tools", lambda **_kwargs: [tool])
    result = asyncio.run(
        agentic_research.run_agentic_research(
            llm=FakeModel(),
            user_id="athlete-123",
            user_message="Review the relevant record.",
        )
    )

    assert result["tools_used"] == []
    assert result["tools_unavailable"] == ["unavailable_lookup"]


def test_coach_nutrition_snapshot_marks_database_errors_unavailable(monkeypatch):
    from agents import coach_agent

    def fail_query():
        raise RuntimeError("database unavailable")

    monkeypatch.setattr("db.supabase_client.get_supabase", fail_query)
    result = coach_agent._load_nutrition_today("athlete-123", "Asia/Kolkata")

    assert result["available"] is False
    assert result["logged"] is False
    assert "calories" not in result


def test_coach_weight_snapshot_marks_database_errors_unavailable(monkeypatch):
    from agents import coach_agent

    def fail_query():
        raise RuntimeError("database unavailable")

    monkeypatch.setattr("db.supabase_client.get_supabase", fail_query)
    result = coach_agent._load_weight_trend(
        "athlete-123",
        timezone_name="Asia/Kolkata",
    )

    assert result["available"] is False
    assert result["has_data"] is False


def test_coach_empty_nutrition_snapshot_is_distinct_from_unavailable(monkeypatch):
    from agents import coach_agent

    class Query:
        def select(self, *_args, **_kwargs):
            return self

        def eq(self, *_args, **_kwargs):
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    class Supabase:
        def table(self, name):
            assert name == "nutrition_logs"
            return Query()

    monkeypatch.setattr("db.supabase_client.get_supabase", lambda: Supabase())
    monkeypatch.setattr(
        coach_agent,
        "local_today",
        lambda _timezone: date(2026, 11, 28),
    )
    result = coach_agent._load_nutrition_today("athlete-123", "Asia/Kolkata")

    assert result["available"] is True
    assert result["logged"] is False
    assert result["calories"] == 0


def test_coach_empty_weight_snapshot_is_distinct_from_unavailable(monkeypatch):
    from agents import coach_agent

    class Query:
        @property
        def not_(self):
            return self

        def select(self, *_args, **_kwargs):
            return self

        def eq(self, *_args, **_kwargs):
            return self

        def is_(self, *_args, **_kwargs):
            return self

        def gte(self, *_args, **_kwargs):
            return self

        def lte(self, *_args, **_kwargs):
            return self

        def order(self, *_args, **_kwargs):
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    class Supabase:
        def table(self, name):
            assert name == "progress_metrics"
            return Query()

    monkeypatch.setattr("db.supabase_client.get_supabase", lambda: Supabase())
    monkeypatch.setattr(
        coach_agent,
        "local_today",
        lambda _timezone: date(2026, 11, 28),
    )
    result = coach_agent._load_weight_trend(
        "athlete-123",
        timezone_name="Asia/Kolkata",
    )

    assert result["available"] is True
    assert result["has_data"] is False
    assert result["window_days"] == 30


def test_nutrition_card_assembly_does_not_turn_failed_query_into_empty_card(monkeypatch):
    from agents.coach_agent import _assemble_nutrition_snapshot

    snapshot, unavailable = _assemble_nutrition_snapshot(
        {"available": False, "logged": False},
        "Asia/Kolkata",
    )

    assert snapshot is None
    assert unavailable is True


def test_nutrition_card_assembly_keeps_successful_empty_query_available(monkeypatch):
    from agents.coach_agent import _assemble_nutrition_snapshot

    monkeypatch.setattr(
        "agents.coach_agent.local_today",
        lambda _timezone: date(2026, 11, 28),
    )
    snapshot, unavailable = _assemble_nutrition_snapshot(
        {"available": True, "logged": False, "calories": 0},
        "Asia/Kolkata",
    )

    assert unavailable is False
    assert snapshot["logged"] is False
    assert snapshot["consumed"] == {}
    assert snapshot["date"] == "2026-11-28"


def test_nutrition_card_assembly_preserves_verified_values(monkeypatch):
    from agents.coach_agent import _assemble_nutrition_snapshot

    monkeypatch.setattr(
        "agents.coach_agent.local_today",
        lambda _timezone: date(2026, 11, 28),
    )
    snapshot, unavailable = _assemble_nutrition_snapshot(
        {
            "available": True,
            "logged": True,
            "calories": 420,
            "protein_g": 32.25,
            "carbs_g": 45,
            "fat_g": 12,
            "water_ml": 350,
        },
        "Asia/Kolkata",
    )

    assert unavailable is False
    assert snapshot["consumed"] == {
        "calories": 420.0,
        "protein_g": 32.2,
        "carbs_g": 45.0,
        "fat_g": 12.0,
        "water_ml": 350.0,
    }



def test_active_plan_tool_is_user_scoped_and_returns_approved_prescriptions(monkeypatch):
    class Query:
        def __init__(self, table_name, client):
            self.table_name = table_name
            self.client = client
            self.filters = []
            self.limit_value = None

        def select(self, *_args, **_kwargs):
            return self

        def eq(self, key, value):
            self.filters.append((key, value))
            return self

        def order(self, *_args, **_kwargs):
            return self

        def limit(self, value):
            self.limit_value = value
            return self

        def execute(self):
            if self.table_name == "workout_plans":
                return SimpleNamespace(data=[{
                    "id": "plan-1",
                    "name": "Upper Lower",
                    "phase": "hypertrophy",
                    "weeks": 8,
                    "schedule": {"mon": "upper", "tue": "rest"},
                    "current_version_id": "version-1",
                }])
            return SimpleNamespace(data=[{
                "id": "version-1",
                "version_number": 3,
                "status": "approved",
                "approved_at": "2026-11-28T09:00:00Z",
                "snapshot": {
                    "schedule": {"mon": "upper", "tue": "rest"},
                    "workouts_by_day": {
                        "mon": {
                            "label": "Upper A",
                            "workout_type": "upper",
                            "warmup_notes": "5 minutes easy row",
                            "exercises": [
                                {"name": "Bench Press", "sets": 3, "reps": "8-10", "weight": "RPE 7"},
                            ],
                        },
                    },
                },
            }])

    class Supabase:
        def __init__(self):
            self.queries = []

        def table(self, name):
            query = Query(name, self)
            self.queries.append(query)
            return query

    client = Supabase()
    monkeypatch.setattr("agents.coach_tools.get_supabase", lambda: client)
    tool = next(t for t in build_coach_tools("athlete-123") if t.name == "get_active_training_plan")
    result = json.loads(tool.invoke({}))

    plan_query, version_query = client.queries
    assert plan_query.table_name == "workout_plans"
    assert ("user_id", "athlete-123") in plan_query.filters
    assert ("is_active", True) in plan_query.filters
    assert version_query.table_name == "workout_plan_versions"
    assert ("user_id", "athlete-123") in version_query.filters
    assert ("plan_id", "plan-1") in version_query.filters
    assert result["available"] is True
    assert result["has_active_plan"] is True
    assert result["plan_state"] == "approved"
    assert result["version_number"] == 3
    assert result["workouts_by_day"]["mon"]["exercises"][0]["name"] == "Bench Press"


def test_active_plan_tool_does_not_treat_an_unapproved_version_as_active(monkeypatch):
    class Query:
        def __init__(self, table_name):
            self.table_name = table_name
            self.filters = []

        def select(self, *_args, **_kwargs):
            return self

        def eq(self, key, value):
            self.filters.append((key, value))
            return self

        def order(self, *_args, **_kwargs):
            return self

        def limit(self, _value):
            return self

        def execute(self):
            if self.table_name == "workout_plans":
                return SimpleNamespace(data=[{
                    "id": "plan-1",
                    "current_version_id": "draft-1",
                    "schedule": {"mon": "push"},
                }])
            return SimpleNamespace(data=[{
                "id": "draft-1",
                "plan_id": "plan-1",
                "status": "draft",
                "snapshot": {"schedule": {"mon": "push"}},
            }])

    class Supabase:
        def table(self, name):
            return Query(name)

    monkeypatch.setattr("agents.coach_tools.get_supabase", lambda: Supabase())
    tool = next(t for t in build_coach_tools("athlete-123") if t.name == "get_active_training_plan")
    result = json.loads(tool.invoke({}))

    assert result["available"] is True
    assert result["has_active_plan"] is False
    assert result["plan_state"] == "version_not_approved"


def test_active_plan_tool_reports_successful_absence_separately_from_unavailable(monkeypatch):
    class Query:
        def select(self, *_args, **_kwargs):
            return self

        def eq(self, *_args, **_kwargs):
            return self

        def order(self, *_args, **_kwargs):
            return self

        def limit(self, _value):
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    class Supabase:
        def table(self, name):
            assert name == "workout_plans"
            return Query()

    monkeypatch.setattr("agents.coach_tools.get_supabase", lambda: Supabase())
    tool = next(t for t in build_coach_tools("athlete-123") if t.name == "get_active_training_plan")
    result = json.loads(tool.invoke({}))

    assert result["available"] is True
    assert result["has_active_plan"] is False
    assert result["plan_state"] == "none"


def test_auto_memory_only_saves_explicit_durable_first_person_facts(monkeypatch):
    from agents import coach_agent

    saved = []
    monkeypatch.setattr(
        coach_agent,
        "remember",
        lambda user_id, fact, category="general": saved.append((user_id, fact, category)),
    )

    coach_agent._auto_extract_memories("athlete-123", "I usually train at 7pm after work.")
    coach_agent._auto_extract_memories("athlete-123", "I only have dumbbells and resistance bands.")
    coach_agent._auto_extract_memories("athlete-123", "My goal is to improve my squat strength.")
    coach_agent._auto_extract_memories("athlete-123", "I prefer vegetarian meals with paneer and lentils.")

    assert saved == [
        ("athlete-123", "I usually train at 7pm after work.", "schedule"),
        ("athlete-123", "I only have dumbbells and resistance bands.", "equipment"),
        ("athlete-123", "My goal is to improve my squat strength.", "goal_progress"),
        ("athlete-123", "I prefer vegetarian meals with paneer and lentils.", "food_preference"),
    ]


def test_auto_memory_rejects_questions_hypotheticals_and_negated_injuries(monkeypatch):
    from agents import coach_agent

    saved = []
    monkeypatch.setattr(
        coach_agent,
        "remember",
        lambda user_id, fact, category="general": saved.append((user_id, fact, category)),
    )

    coach_agent._auto_extract_memories("athlete-123", "Would training in the evening be better?")
    coach_agent._auto_extract_memories("athlete-123", "If I trained at home, what equipment would I need?")
    coach_agent._auto_extract_memories("athlete-123", "My knee is no longer injured.")
    coach_agent._auto_extract_memories("athlete-123", "My friend prefers vegetarian food.")
    coach_agent._auto_extract_memories("athlete-123", "I like running after work.")

    assert saved == []


def test_agentic_research_prefetches_the_required_workout_history(monkeypatch):
    import asyncio
    import json
    from langchain_core.messages import AIMessage, ToolMessage
    from langchain_core.tools import StructuredTool
    from agents import agentic_research

    calls = []

    def recent_workouts(days: int = 30, limit: int = 8) -> str:
        calls.append((days, limit))
        return json.dumps({
            "available": True,
            "window_days": days,
            "count": 1,
            "sessions": [{"session_date": "2026-11-28", "workout_type": "push", "status": "completed"}],
            "exercise_logs": [],
        })

    tool = StructuredTool.from_function(
        recent_workouts,
        name="get_recent_workouts",
        description="Read the authenticated athlete's workout history.",
    )

    class FakeModel:
        def __init__(self):
            self.seen_messages = []

        def bind_tools(self, _tools):
            return self

        async def ainvoke(self, messages):
            self.seen_messages = messages
            return AIMessage(content="The recent workout history was checked.")

    fake = FakeModel()
    monkeypatch.setattr(agentic_research, "build_coach_tools", lambda **_kwargs: [tool])

    result = asyncio.run(agentic_research.run_agentic_research(
        llm=fake,
        user_id="athlete-123",
        user_message="Review my recent training.",
        user_profile={"timezone": "Asia/Kolkata"},
        intent_context={"required_tools": ["get_recent_workouts"]},
    ))

    assert calls == [(60, 20)]
    assert result["tools_used"] == ["get_recent_workouts"]
    assert result["tools_unavailable"] == []
    assert result["findings"][0]["available"] is True
    assert any(isinstance(message, ToolMessage) for message in fake.seen_messages)


def test_agentic_research_prefetch_failure_is_unavailable_not_empty(monkeypatch):
    import asyncio
    from langchain_core.messages import AIMessage, ToolMessage
    from langchain_core.tools import StructuredTool
    from agents import agentic_research

    def broken_profile() -> str:
        raise RuntimeError("Supabase unavailable")

    tool = StructuredTool.from_function(
        broken_profile,
        name="get_profile_constraints",
        description="Read profile constraints.",
    )

    class FakeModel:
        def __init__(self):
            self.seen_messages = []

        def bind_tools(self, _tools):
            return self

        async def ainvoke(self, messages):
            self.seen_messages = messages
            return AIMessage(content="Profile data is unavailable.")

    fake = FakeModel()
    monkeypatch.setattr(agentic_research, "build_coach_tools", lambda **_kwargs: [tool])

    result = asyncio.run(agentic_research.run_agentic_research(
        llm=fake,
        user_id="athlete-123",
        user_message="Build my plan.",
        intent_context={"required_tools": ["get_profile_constraints"]},
    ))

    assert result["tools_used"] == []
    assert result["tools_unavailable"] == ["get_profile_constraints"]
    prefetched = [message for message in fake.seen_messages if isinstance(message, ToolMessage)]
    assert len(prefetched) == 1
    assert '"available": false' in prefetched[0].content.lower()
    assert "do not infer or invent" in prefetched[0].content.lower()


def test_agentic_research_prefetch_is_bounded_to_five_tools(monkeypatch):
    import asyncio
    from langchain_core.messages import AIMessage
    from langchain_core.tools import StructuredTool
    from agents import agentic_research

    called = []

    def make_tool(name):
        def lookup() -> str:
            called.append(name)
            return '{"available": true}'
        return StructuredTool.from_function(
            lookup,
            name=name,
            description=f"Read {name}",
        )

    names = [
        "get_profile_constraints",
        "get_active_training_plan",
        "get_recent_workouts",
        "get_recovery_checkins",
        "get_nutrition_today",
        "get_weight_trend",
    ]
    tools = [make_tool(name) for name in names]

    class FakeModel:
        def bind_tools(self, _tools):
            return self

        async def ainvoke(self, _messages):
            return AIMessage(content="The required sources were checked.")

    monkeypatch.setattr(agentic_research, "build_coach_tools", lambda **_kwargs: tools)
    result = asyncio.run(agentic_research.run_agentic_research(
        llm=FakeModel(),
        user_id="athlete-123",
        user_message="Review my progress and build my plan.",
        intent_context={"required_tools": names},
    ))

    assert len(called) == 5
    assert len(result["findings"]) == 5


def test_agentic_research_prefetches_user_required_read_only_tools(monkeypatch):
    import asyncio
    import json
    from langchain_core.messages import AIMessage, ToolMessage
    from langchain_core.tools import StructuredTool
    from agents import agentic_research

    calls = []

    def recent_workouts(days: int = 30, limit: int = 8) -> str:
        calls.append((days, limit))
        return json.dumps({
            "available": True,
            "window_days": days,
            "count": 1,
            "sessions": [{
                "session_date": "2026-11-28",
                "workout_type": "push",
                "status": "completed",
            }],
            "exercise_logs": [],
        })

    tool = StructuredTool.from_function(
        recent_workouts,
        name="get_recent_workouts",
        description="Read the authenticated athlete's workout history.",
    )

    class FakeModel:
        def __init__(self):
            self.seen_messages = []

        def bind_tools(self, _tools):
            return self

        async def ainvoke(self, messages):
            self.seen_messages = messages
            return AIMessage(content="I checked your verified training history.")

    fake = FakeModel()
    monkeypatch.setattr(agentic_research, "build_coach_tools", lambda **_kwargs: [tool])
    result = asyncio.run(agentic_research.run_agentic_research(
        llm=fake,
        user_id="athlete-123",
        user_message="Review my last month of training.",
        user_profile={"timezone": "Asia/Kolkata"},
        intent_context={"required_tools": ["get_recent_workouts"]},
    ))

    assert calls == [(60, 20)]
    assert result["tools_used"] == ["get_recent_workouts"]
    assert result["tools_unavailable"] == []
    assert result["findings"][0]["available"] is True
    assert any(isinstance(message, ToolMessage) for message in fake.seen_messages)


def test_agentic_research_required_tool_failure_is_not_empty_data(monkeypatch):
    import asyncio
    from langchain_core.messages import AIMessage, ToolMessage
    from langchain_core.tools import StructuredTool
    from agents import agentic_research

    def broken_profile() -> str:
        raise RuntimeError("Supabase unavailable")

    tool = StructuredTool.from_function(
        broken_profile,
        name="get_profile_constraints",
        description="Read user profile and exercise constraints.",
    )

    class FakeModel:
        def __init__(self):
            self.seen_messages = []

        def bind_tools(self, _tools):
            return self

        async def ainvoke(self, messages):
            self.seen_messages = messages
            return AIMessage(content="I could not verify your profile constraints.")

    fake = FakeModel()
    monkeypatch.setattr(agentic_research, "build_coach_tools", lambda **_kwargs: [tool])
    result = asyncio.run(agentic_research.run_agentic_research(
        llm=fake,
        user_id="athlete-123",
        user_message="Build a workout.",
        intent_context={"required_tools": ["get_profile_constraints"]},
    ))

    assert result["tools_used"] == []
    assert result["tools_unavailable"] == ["get_profile_constraints"]
    tool_messages = [m for m in fake.seen_messages if isinstance(m, ToolMessage)]
    assert len(tool_messages) == 1
    assert '"available": false' in tool_messages[0].content.lower()


def test_agentic_research_required_prefetch_is_bounded_to_five_sources(monkeypatch):
    import asyncio
    from langchain_core.messages import AIMessage
    from langchain_core.tools import StructuredTool
    from agents import agentic_research

    called = []

    def make_tool(name):
        def lookup() -> str:
            called.append(name)
            return '{"available": true}'
        return StructuredTool.from_function(
            lookup,
            name=name,
            description=f"Read {name}",
        )

    names = [
        "get_profile_constraints",
        "get_active_training_plan",
        "get_recent_workouts",
        "get_recovery_checkins",
        "get_nutrition_today",
        "get_weight_trend",
    ]
    tools = [make_tool(name) for name in names]

    class FakeModel:
        def bind_tools(self, _tools):
            return self

        async def ainvoke(self, _messages):
            return AIMessage(content="I checked the available records.")

    monkeypatch.setattr(agentic_research, "build_coach_tools", lambda **_kwargs: tools)
    result = asyncio.run(agentic_research.run_agentic_research(
        llm=FakeModel(),
        user_id="athlete-123",
        user_message="Review my progress and help me plan.",
        intent_context={"required_tools": names},
    ))

    assert len(called) == 5
    assert len(result["findings"]) == 5


def test_server_metric_cards_use_the_same_user_scoped_tool_findings():
    import json
    from agents.coach_agent import load_nutrition_and_weight_node

    state = {
        "emergency": False,
        "agent_tool_context": [
            {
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
            },
            {
                "tool": "get_weight_trend",
                "available": True,
                "result": json.dumps({
                    "available": True,
                    "has_data": True,
                    "window_days": 30,
                    "entry_count": 3,
                    "latest_entry": {
                        "weight_kg": 70.2,
                        "recorded_date": "2026-11-28",
                    },
                    "change_kg": -0.8,
                }),
            },
        ],
    }

    load_nutrition_and_weight_node(state)

    assert state["nutrition_today"]["available"] is True
    assert state["nutrition_today"]["protein_g"] == 42
    assert state["weight_trend"]["available"] is True
    assert state["weight_trend"]["latest_kg"] == 70.2
    assert state["weight_trend"]["delta_kg"] == -0.8


def test_failed_nutrition_tool_does_not_become_an_empty_card():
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


def test_workout_setup_follow_up_is_suppressed_when_approved_plan_exists():
    from agents.coach_agent import _ensure_workout_setup_follow_up

    intent = {
        "primary_intent": "workout_plan",
        "required_tools": ["get_profile_constraints", "get_active_training_plan"],
        "required_follow_up": None,
        "session_constraints": {},
    }
    state = {
        "coach_intelligence": intent,
        "user_profile": {"gym_or_home": None, "equipment": []},
        "agent_tool_context": [{
            "tool": "get_active_training_plan",
            "available": True,
            "result": json.dumps({
                "available": True,
                "has_active_plan": True,
                "plan_state": "approved",
                "schedule": {"mon": "push"},
                "workouts_by_day": {"mon": {"workout_type": "push"}},
            }),
        }],
    }

    result = _ensure_workout_setup_follow_up(state)

    assert result["required_follow_up"] is None
    assert result["primary_intent"] == "workout_plan"


def test_workout_setup_follow_up_asks_when_no_profile_or_approved_plan_exists():
    from agents.coach_agent import _ensure_workout_setup_follow_up

    state = {
        "coach_intelligence": {
            "primary_intent": "workout_plan",
            "required_tools": ["get_profile_constraints", "get_active_training_plan"],
            "required_follow_up": None,
            "session_constraints": {},
        },
        "user_profile": {"gym_or_home": None, "equipment": []},
        "agent_tool_context": [{
            "tool": "get_active_training_plan",
            "available": True,
            "result": '{"available": true, "has_active_plan": false, "plan_state": "none"}',
        }],
    }

    result = _ensure_workout_setup_follow_up(state)

    assert result["required_follow_up"]["key"] == "training_setup"
    assert len(result["required_follow_up"]["options"]) >= 3


def test_home_bodyweight_profile_uses_safe_default_without_question():
    from agents.coach_agent import _ensure_workout_setup_follow_up

    state = {
        "coach_intelligence": {
            "primary_intent": "workout_plan",
            "required_tools": ["get_active_training_plan"],
            "required_follow_up": None,
            "session_constraints": {},
        },
        "user_profile": {"gym_or_home": "home", "equipment": []},
        "agent_tool_context": [],
    }

    result = _ensure_workout_setup_follow_up(state)

    assert result["required_follow_up"] is None

def test_memory_recall_uses_current_and_recent_user_context(monkeypatch):
    from agents import coach_agent

    calls = []

    def fake_recall(user_id, query, n_results=5):
        calls.append((user_id, query, n_results))
        return {
            "what about food?": ["Diet preference: vegetarian"],
            "I train after work at 7 PM.": [
                "Training preference: evenings",
                "Diet preference: vegetarian",
            ],
            "I prefer simple Indian meals.": ["Meal preference: simple Indian meals"],
        }.get(query, [])

    monkeypatch.setattr(coach_agent, "recall", fake_recall)
    state = {
        "user_id": "athlete-123",
        "user_message": "what about food?",
        "prior_messages": [
            {"role": "user", "content": "I prefer simple Indian meals."},
            {"role": "assistant", "content": "I can help with that."},
            {"role": "user", "content": "I train after work at 7 PM."},
            {"role": "user", "content": "what about food?"},
        ],
        "emergency": False,
    }

    result = coach_agent.recall_memory_node(state)

    assert [call[1] for call in calls] == [
        "what about food?",
        "I train after work at 7 PM.",
        "I prefer simple Indian meals.",
    ]
    assert all(call[0] == "athlete-123" for call in calls)
    assert calls[0][2] == 6
    assert calls[1][2] == 3
    assert result["long_term_memories"] == [
        "Diet preference: vegetarian",
        "Training preference: evenings",
        "Meal preference: simple Indian meals",
    ]
    assert result["memory_retrieval"] == {
        "queries_used": 3,
        "facts_recalled": 3,
        "source": "saved_user_facts",
    }

