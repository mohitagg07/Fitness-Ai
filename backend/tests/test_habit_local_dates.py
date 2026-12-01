from datetime import date
from types import SimpleNamespace

from agents import habit_engine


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
