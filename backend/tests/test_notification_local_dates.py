from datetime import date
from types import SimpleNamespace

from services import notifications


def test_notification_timezone_uses_stored_preference_when_worker_runs(monkeypatch):
    monkeypatch.setattr(
        "services.notification_preferences.get_notification_preferences",
        lambda _user_id, create_defaults=False: {"timezone_name": "Asia/Kolkata"},
    )
    assert notifications.resolve_notification_timezone("athlete-1") == "Asia/Kolkata"


def test_notification_timezone_falls_back_safely_if_preferences_are_unavailable(monkeypatch):
    def fail(*_args, **_kwargs):
        raise RuntimeError("migration not applied")
    monkeypatch.setattr(
        "services.notification_preferences.get_notification_preferences", fail
    )
    assert notifications.resolve_notification_timezone("athlete-1") == "UTC"


def test_save_notifications_deduplicates_by_athlete_local_date(monkeypatch):
    captured = {"filters": {}, "insert": None}

    class Query:
        def __init__(self):
            self.inserted = None
        def select(self, *_args, **_kwargs): return self
        def eq(self, key, value):
            captured["filters"][key] = value
            return self
        def limit(self, _value): return self
        def execute(self):
            if self.inserted is not None:
                return SimpleNamespace(data=[{"id": "notif-1", **self.inserted}])
            return SimpleNamespace(data=[])
        def insert(self, row):
            captured["insert"] = row
            self.inserted = row
            return self

    class Supabase:
        def table(self, _name): return Query()

    from db import supabase_client
    monkeypatch.setattr(supabase_client, "get_supabase", lambda: Supabase())
    monkeypatch.setattr(notifications, "resolve_notification_timezone", lambda *_args: "Asia/Kolkata")
    monkeypatch.setattr(notifications, "local_today", lambda _zone: date(2026, 12, 1))
    monkeypatch.setattr(
        notifications,
        "get_latest_decision_run",
        lambda _user_id, _local_day: {"id": "run-123"},
    )

    saved = notifications.save_notifications(
        "athlete-1",
        [{"type": "recovery_high", "title": "Recovery", "body": "Check in", "priority": "low"}],
    )

    assert captured["filters"]["notif_date"] == "2026-12-01"
    assert saved[0]["notif_date"] == "2026-12-01"
    assert captured["insert"]["decision_run_id"] == "run-123"
