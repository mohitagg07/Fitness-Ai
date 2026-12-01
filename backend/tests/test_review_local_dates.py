from datetime import date, datetime, timezone
from types import SimpleNamespace

from agents import weekly_review_agent, monthly_review_agent


def test_week_range_uses_athlete_local_today():
    start, end = weekly_review_agent._week_range(
        today=date(2026, 12, 1), timezone_name="Asia/Kolkata"
    )
    assert start == date(2026, 11, 30)
    assert end == date(2026, 12, 6)


def test_month_range_uses_athlete_local_today_for_current_and_previous_month():
    current_start, current_end = monthly_review_agent._month_range(
        today=date(2026, 12, 1), timezone_name="Asia/Kolkata"
    )
    previous_start, previous_end = monthly_review_agent._month_range(
        months_ago=1, today=date(2026, 12, 1), timezone_name="Asia/Kolkata"
    )
    assert (current_start, current_end) == (date(2026, 12, 1), date(2026, 12, 1))
    assert (previous_start, previous_end) == (date(2026, 11, 1), date(2026, 11, 30))


class QueryStub:
    def __init__(self, captured, table):
        self.captured = captured
        self.table_name = table
    def select(self, *_args, **_kwargs): return self
    def eq(self, key, value):
        self.captured.setdefault(self.table_name, {})[key] = value
        return self
    def gte(self, key, value):
        self.captured.setdefault(self.table_name, {})[key] = value
        return self
    def lt(self, key, value):
        self.captured.setdefault(self.table_name, {})[key + "_exclusive"] = value
        return self
    def order(self, *_args, **_kwargs): return self
    def execute(self): return SimpleNamespace(data=[])


class SupabaseStub:
    def __init__(self, captured): self.captured = captured
    def table(self, table): return QueryStub(self.captured, table)


def test_weekly_review_exercise_query_uses_utc_instants_for_local_week(monkeypatch):
    captured = {}
    monkeypatch.setattr(weekly_review_agent, "get_supabase", lambda: SupabaseStub(captured))

    weekly_review_agent._get_week_exercise_logs(
        "athlete-1", date(2026, 11, 30), date(2026, 12, 6), "Asia/Kolkata"
    )

    assert captured["exercise_logs"]["logged_at"] == "2026-11-29T18:30:00+00:00"
    assert captured["exercise_logs"]["logged_at_exclusive"] == "2026-12-06T18:30:00+00:00"


def test_monthly_review_exercise_query_uses_utc_instants_for_local_month(monkeypatch):
    captured = {}
    monkeypatch.setattr(monthly_review_agent, "get_supabase", lambda: SupabaseStub(captured))

    monthly_review_agent._get_month_exercise_logs(
        "athlete-1", date(2026, 12, 1), date(2026, 12, 1), "Asia/Kolkata"
    )

    assert captured["exercise_logs"]["logged_at"] == "2026-11-30T18:30:00+00:00"
    assert captured["exercise_logs"]["logged_at_exclusive"] == "2026-12-01T18:30:00+00:00"
