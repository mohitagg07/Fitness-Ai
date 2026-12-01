from datetime import date
from types import SimpleNamespace

from agents import recovery_agent


def test_recent_rpe_uses_local_midnight_and_local_day_buckets(monkeypatch):
    captured = {}
    rows = [
        {"rpe": 9, "logged_at": "2026-11-30T19:30:00+00:00"},  # Dec 1 01:00 IST
        {"rpe": 8, "logged_at": "2026-12-01T02:00:00+00:00"},  # Dec 1 07:30 IST
        {"rpe": 9, "logged_at": "2026-11-30T17:30:00+00:00"},  # Nov 30 23:00 IST
    ]

    class Query:
        def select(self, *_args, **_kwargs): return self
        def eq(self, key, value):
            captured.setdefault("eq", {})[key] = value
            return self
        def gte(self, key, value):
            captured["start"] = value
            return self
        def lt(self, key, value):
            captured["end"] = value
            return self
        def execute(self): return SimpleNamespace(data=rows)

    monkeypatch.setattr(recovery_agent, "get_supabase", lambda: SimpleNamespace(
        table=lambda _name: Query()
    ))

    avg_rpe, high_days = recovery_agent._recent_rpe_stats(
        "athlete-1", date(2026, 12, 1), "Asia/Kolkata"
    )

    assert captured["start"] == "2026-11-24T18:30:00+00:00"
    assert captured["end"] == "2026-12-01T18:30:00+00:00"
    assert round(avg_rpe, 2) == round(26 / 3, 2)
    assert high_days == 2
