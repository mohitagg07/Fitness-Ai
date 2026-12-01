from datetime import date, datetime, timezone
from types import SimpleNamespace

import pytest

from api.routes import progress, workouts
from services.timezone import local_day_start_utc


def test_local_day_start_converts_to_utc_instant():
    assert local_day_start_utc("Asia/Kolkata", date(2026, 12, 1)) == datetime(
        2026, 11, 30, 18, 30, tzinfo=timezone.utc
    )


class QueryStub:
    def __init__(self, captures, table):
        self.captures = captures
        self.table_name = table

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, key, value):
        self.captures.setdefault(self.table_name, {})[key] = value
        return self

    def gte(self, key, value):
        self.captures.setdefault(self.table_name, {})[key] = value
        return self

    def order(self, *_args, **_kwargs):
        return self

    def execute(self):
        return SimpleNamespace(data=[])


class SupabaseStub:
    def __init__(self):
        self.captures = {}

    def table(self, table_name):
        return QueryStub(self.captures, table_name)


@pytest.mark.asyncio
async def test_progress_heatmap_uses_local_week_and_utc_timestamp_boundary(monkeypatch):
    fake = SupabaseStub()
    monkeypatch.setattr(progress, "get_supabase", lambda: fake)
    monkeypatch.setattr(progress, "local_today", lambda _zone: date(2026, 12, 1))

    await progress.get_volume_heatmap(
        weeks=1,
        current_user={"user_id": "athlete-1"},
        timezone_name="Asia/Kolkata",
    )

    assert fake.captures["workout_sessions"]["session_date"] == "2026-11-30"
    assert fake.captures["exercise_logs"]["logged_at"] == "2026-11-29T18:30:00+00:00"


@pytest.mark.asyncio
async def test_progress_weekly_stats_uses_local_week_for_dates_and_timestamps(monkeypatch):
    fake = SupabaseStub()
    monkeypatch.setattr(progress, "get_supabase", lambda: fake)
    monkeypatch.setattr(progress, "local_today", lambda _zone: date(2026, 12, 1))

    await progress.get_weekly_stats(
        current_user={"user_id": "athlete-1"},
        timezone_name="Asia/Kolkata",
    )

    assert fake.captures["workout_sessions"]["session_date"] == "2026-11-30"
    assert fake.captures["exercise_logs"]["logged_at"] == "2026-11-29T18:30:00+00:00"


@pytest.mark.asyncio
async def test_muscle_balance_uses_local_lookback_start(monkeypatch):
    fake = SupabaseStub()
    monkeypatch.setattr(progress, "get_supabase", lambda: fake)
    monkeypatch.setattr(progress, "local_today", lambda _zone: date(2026, 12, 1))

    result = await progress.get_muscle_balance(
        weeks=1,
        current_user={"user_id": "athlete-1"},
        timezone_name="Asia/Kolkata",
    )

    assert fake.captures["exercise_logs"]["logged_at"] == "2026-11-23T18:30:00+00:00"
    assert result["has_data"] is False


@pytest.mark.asyncio
async def test_strength_progression_uses_local_lookback_start(monkeypatch):
    fake = SupabaseStub()
    monkeypatch.setattr(workouts, "get_supabase", lambda: fake)
    monkeypatch.setattr(workouts, "local_today", lambda _zone: date(2026, 12, 1))

    result = await workouts.get_strength_progression(
        exercise="Bench Press",
        weeks=1,
        current_user={"user_id": "athlete-1"},
        timezone_name="Asia/Kolkata",
    )

    assert fake.captures["exercise_logs"]["logged_at"] == "2026-11-23T18:30:00+00:00"
    assert result == {"exercise": "Bench Press", "data": []}



def test_heatmap_buckets_timestamped_sets_by_athlete_local_day():
    from api.routes.progress import _build_volume_heatmap

    result = _build_volume_heatmap(
        weeks=1,
        today=date(2026, 12, 1),
        sessions=[],
        logs=[
            {"logged_at": "2026-11-30T19:00:00+00:00", "is_warmup": False},
        ],
        timezone_name="Asia/Kolkata",
    )

    tuesday = result["weeks"][0][1]
    assert tuesday["date"] == "2026-12-01"
    assert tuesday["sets"] == 1
