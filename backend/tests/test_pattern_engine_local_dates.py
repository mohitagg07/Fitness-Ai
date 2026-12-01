from datetime import date
from types import SimpleNamespace

from agents import pattern_engine


class QueryStub:
    def __init__(self, captured):
        self.captured = captured
    def select(self, *_args, **_kwargs): return self
    def eq(self, key, value):
        self.captured.setdefault("eq", {})[key] = value
        return self
    def gte(self, key, value):
        self.captured.setdefault("gte", {})[key] = value
        return self
    def order(self, *_args, **_kwargs): return self
    def execute(self): return SimpleNamespace(data=[])


def test_pattern_session_and_nutrition_lookbacks_use_local_calendar_date(monkeypatch):
    captured = {}
    monkeypatch.setattr(pattern_engine, "get_supabase", lambda: SimpleNamespace(
        table=lambda _name: QueryStub(captured)
    ))
    today = date(2026, 12, 1)

    pattern_engine._get_recent_sessions("athlete-1", 28, today, "Asia/Kolkata")
    assert captured["gte"]["session_date"] == "2026-11-03"

    captured.clear()
    pattern_engine._get_nutrition_recent("athlete-1", 7, today, "Asia/Kolkata")
    assert captured["gte"]["log_date"] == "2026-11-24"


def test_pattern_exercise_lookback_converts_local_midnight_to_utc(monkeypatch):
    captured = {}
    monkeypatch.setattr(pattern_engine, "get_supabase", lambda: SimpleNamespace(
        table=lambda _name: QueryStub(captured)
    ))

    pattern_engine._get_exercise_bests(
        "athlete-1", "Bench Press", 1, date(2026, 12, 1), "Asia/Kolkata"
    )

    assert captured["gte"]["logged_at"] == "2026-11-23T18:30:00+00:00"


def test_recovery_trend_does_not_treat_missing_values_as_zero(monkeypatch):
    monkeypatch.setattr(pattern_engine, "get_agent_state", lambda _user_id: {})
    decision = SimpleNamespace(action="proceed", score_pct=85)
    assert pattern_engine.detect_recovery_decline("athlete-1", decision) == []


def test_recovery_trend_surfaces_measured_multi_day_fatigue(monkeypatch):
    monkeypatch.setattr(
        pattern_engine,
        "get_agent_state",
        lambda _user_id: {"cns_fatigue_score": 8, "consecutive_high_rpe_days": 5},
    )
    decision = SimpleNamespace(action="proceed", score_pct=85)
    insights = pattern_engine.detect_recovery_decline("athlete-1", decision)
    assert len(insights) == 1
    assert insights[0].severity == "critical"
    assert "5 consecutive" in insights[0].detail
