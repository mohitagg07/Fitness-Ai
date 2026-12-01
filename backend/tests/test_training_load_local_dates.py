from datetime import date, datetime, timezone
from types import SimpleNamespace

from services import training_load_engine


class QueryStub:
    def __init__(self, captured):
        self.captured = captured
    def select(self, *_args, **_kwargs): return self
    def eq(self, key, value):
        self.captured.setdefault("eq", {})[key] = value
        return self
    def gte(self, key, value):
        self.captured[key] = value
        return self
    def lt(self, key, value):
        self.captured[key + "_exclusive"] = value
        return self
    def order(self, *_args, **_kwargs): return self
    def execute(self): return SimpleNamespace(data=[])


class SupabaseStub:
    def __init__(self, captured): self.captured = captured
    def table(self, _table): return QueryStub(self.captured)


def test_daily_volume_uses_local_midnight_as_utc_timestamp_range(monkeypatch):
    captured = {}
    monkeypatch.setattr(training_load_engine, "get_supabase", lambda: SupabaseStub(captured))

    result = training_load_engine.compute_daily_volume(
        "athlete-1", date(2026, 12, 1), "Asia/Kolkata"
    )

    assert captured["logged_at"] == "2026-11-30T18:30:00+00:00"
    assert captured["logged_at_exclusive"] == "2026-12-01T18:30:00+00:00"
    assert result["date"] == "2026-12-01"
    assert result["has_data"] is False


def test_weekly_volume_and_training_load_report_share_athlete_local_date(monkeypatch):
    captured = {}
    monkeypatch.setattr(training_load_engine, "get_supabase", lambda: SupabaseStub(captured))

    result = training_load_engine.compute_weekly_volume(
        "athlete-1", 0, date(2026, 12, 1), "Asia/Kolkata"
    )
    assert captured["logged_at"] == "2026-11-29T18:30:00+00:00"
    assert captured["logged_at_exclusive"] == "2026-12-06T18:30:00+00:00"
    assert result["week_start"] == "2026-11-30"
    assert result["week_end"] == "2026-12-06"
