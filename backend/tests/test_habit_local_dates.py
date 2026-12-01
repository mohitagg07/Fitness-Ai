import asyncio
from datetime import date
from types import SimpleNamespace

from agents import habit_engine
from api.routes import habits as habits_route


def test_habit_session_lookback_uses_explicit_athlete_local_date(monkeypatch):
    captured = {}
    class Query:
        def select(self, *_args, **_kwargs): return self
        def eq(self, key, value):
            captured.setdefault("eq", {})[key] = value
            return self
        def gte(self, key, value):
            captured["cutoff"] = value
            return self
        def execute(self): return SimpleNamespace(data=[])

    monkeypatch.setattr(
        "db.supabase_client.get_supabase",
        lambda: SimpleNamespace(table=lambda _name: Query()),
    )
    habit_engine._get_sessions(
        "athlete-1", 42, date(2026, 12, 1), "Asia/Kolkata"
    )
    assert captured["cutoff"] == "2026-10-20"


def test_habit_late_day_classifier_uses_local_timestamp_hour_and_weekday():
    sessions = [
        {"completed": True, "session_date": "2026-11-30", "created_at": "2026-11-30T15:30:00+00:00"},
        {"completed": True, "session_date": "2026-11-30", "created_at": "2026-11-30T15:40:00+00:00"},
        {"completed": True, "session_date": "2026-11-30", "created_at": "2026-11-30T15:50:00+00:00"},
    ]
    late = habit_engine._late_days(sessions, "Asia/Kolkata")
    assert late[0]["day"] == "Monday"
    assert late[0]["avg_hour"] == 21



def test_habit_route_passes_the_athlete_timezone(monkeypatch):
    captured = {}

    def fake_get_profile(user_id, timezone_name):
        captured["user_id"] = user_id
        captured["timezone_name"] = timezone_name
        return {"has_data": True}

    monkeypatch.setattr(habits_route, "get_cached_habit_profile", fake_get_profile)
    result = asyncio.run(
        habits_route.get_habit_profile(
            {"user_id": "athlete-1"},
            "Asia/Kolkata",
        )
    )

    assert result == {"has_data": True}
    assert captured == {
        "user_id": "athlete-1",
        "timezone_name": "Asia/Kolkata",
    }


def test_habit_cache_is_rebuilt_when_athlete_timezone_changes(monkeypatch):
    from services import agent_state_store

    monkeypatch.setattr(
        agent_state_store,
        "get_agent_state",
        lambda _user_id: {
            "habit_profile": {"has_data": True, "cached_for": "UTC"},
            "habit_profile_at": "2026-12-01",
            "habit_profile_timezone_name": "UTC",
        },
    )
    monkeypatch.setattr(
        habit_engine,
        "local_today",
        lambda _timezone: date(2026, 12, 1),
    )
    captured = {}

    def fake_cache(user_id, target_date, timezone_name):
        captured.update({
            "user_id": user_id,
            "target_date": target_date,
            "timezone_name": timezone_name,
        })
        return {"has_data": True, "cached_for": timezone_name}

    monkeypatch.setattr(habit_engine, "cache_habit_profile", fake_cache)

    result = habit_engine.get_cached_habit_profile("athlete-1", "Asia/Kolkata")

    assert result == {"has_data": True, "cached_for": "Asia/Kolkata"}
    assert captured == {
        "user_id": "athlete-1",
        "target_date": date(2026, 12, 1),
        "timezone_name": "Asia/Kolkata",
    }
