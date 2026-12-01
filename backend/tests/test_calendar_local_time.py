from datetime import date, datetime, timezone
from types import SimpleNamespace

from db import supabase_client
from services import calendar_intelligence


class CalendarQuery:
    def __init__(self, captured, rows):
        self.captured = captured
        self.rows = rows
    def select(self, *_args, **_kwargs): return self
    def eq(self, key, value):
        self.captured.setdefault("eq", {})[key] = value
        return self
    def gte(self, key, value):
        self.captured[key] = value
        return self
    def execute(self): return SimpleNamespace(data=self.rows)


def test_typical_schedule_uses_athlete_local_hour_and_weekday(monkeypatch):
    captured = {}
    rows = [
        {"session_date": "2026-11-30", "created_at": "2026-11-30T19:00:00+00:00"},
        {"session_date": "2026-11-30", "created_at": "2026-11-30T19:05:00+00:00"},
        {"session_date": "2026-11-30", "created_at": "2026-11-30T19:10:00+00:00"},
        {"session_date": "2026-11-30", "created_at": "2026-11-30T19:15:00+00:00"},
    ]
    monkeypatch.setattr(
        supabase_client,
        "get_supabase",
        lambda: SimpleNamespace(table=lambda _name: CalendarQuery(captured, rows)),
    )

    result = calendar_intelligence.get_typical_schedule(
        "athlete-1",
        target_date=date(2026, 12, 1),
        timezone_name="Asia/Kolkata",
    )

    assert captured["session_date"] == "2026-10-02"
    assert result["days"]["Tuesday"] == {"typical_hour": 0, "sessions": 4}


def test_already_trained_checks_athlete_local_today_and_yesterday(monkeypatch):
    captured = {}
    rows = [{"status": "completed", "completed": True, "session_date": "2026-12-01"}]
    monkeypatch.setattr(
        supabase_client,
        "get_supabase",
        lambda: SimpleNamespace(table=lambda _name: CalendarQuery(captured, rows)),
    )

    result = calendar_intelligence._already_trained_today(
        "athlete-1", date(2026, 12, 1)
    )

    assert captured["session_date"] == "2026-11-30"
    assert result is True


def test_reminder_day_comes_from_athlete_local_date(monkeypatch):
    captured = {}
    def schedule(_user_id, target_date=None, timezone_name="UTC", **_kwargs):
        captured["date"] = target_date
        captured["timezone"] = timezone_name
        return {"has_pattern": True, "days": {"Tuesday": {"typical_hour": 6, "sessions": 4}}}
    monkeypatch.setattr(calendar_intelligence, "get_typical_schedule", schedule)
    monkeypatch.setattr(calendar_intelligence, "_already_trained_today", lambda *_args: False)

    result = calendar_intelligence.check_reminder_due(
        "athlete-1",
        5,
        15,
        target_date=date(2026, 12, 1),
        timezone_name="Asia/Kolkata",
    )

    assert captured == {"date": date(2026, 12, 1), "timezone": "Asia/Kolkata"}
    assert result is not None
    assert result["data"]["day"] == "Tuesday"
