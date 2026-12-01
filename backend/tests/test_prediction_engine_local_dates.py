from datetime import date

import pytest

from services import prediction_engine


def test_projection_uses_the_explicit_athlete_local_as_of_date():
    points = [
        (date(2026, 1, 1), 70.0),
        (date(2026, 1, 8), 71.0),
        (date(2026, 1, 15), 72.0),
        (date(2026, 1, 22), 73.0),
    ]

    result = prediction_engine._project_series(points, "kg", date(2026, 1, 29))

    assert result["as_of_date"] == "2026-01-29"
    assert result["projections"][0] == {"weeks": 4, "value": 78.0, "unit": "kg"}


def test_utc_timestamp_is_bucketed_to_the_athlete_local_date():
    result = prediction_engine._timestamp_local_date(
        "2026-11-30T19:00:00Z",
        "Asia/Kolkata",
    )

    assert result == date(2026, 12, 1)


def test_bodyweight_prediction_averages_daily_entries_and_excludes_future_rows(monkeypatch):
    from db import supabase_client

    rows = [
        {"recorded_date": "2026-10-15", "weight_kg": 80.0},
        {"recorded_date": "2026-10-15", "weight_kg": 80.4},
        {"recorded_date": "2026-10-25", "weight_kg": 79.8},
        {"recorded_date": "2026-11-10", "weight_kg": 79.4},
        {"recorded_date": "2026-11-25", "weight_kg": 79.0},
        {"recorded_date": "2026-12-02", "weight_kg": 78.0},
    ]

    class Query:
        def select(self, *_args): return self
        def eq(self, *_args): return self
        def gte(self, *_args): return self
        @property
        def not_(self): return self
        def is_(self, *_args): return self
        def order(self, *_args): return self
        def execute(self): return type("Result", (), {"data": rows})()

    class Supabase:
        def table(self, _name): return Query()

    monkeypatch.setattr(supabase_client, "get_supabase", lambda: Supabase())

    result = prediction_engine.predict_bodyweight_trend(
        "athlete-1",
        target_date=date(2026, 12, 1),
        timezone_name="Asia/Kolkata",
    )

    assert result["has_data"] is True
    assert result["n_points"] == 4
    assert result["last_actual"] == 79.0
    assert result["last_actual_date"] == "2026-11-25"


def test_lift_trend_groups_utc_logs_into_local_weeks_and_ignores_warmups_and_future(
    monkeypatch,
):
    from db import supabase_client

    rows = [
        {"logged_at": "2026-11-04T00:30:00Z", "weight_kg": 50, "is_warmup": False},
        {"logged_at": "2026-11-11T00:30:00Z", "weight_kg": 52, "is_warmup": False},
        {"logged_at": "2026-11-18T00:30:00Z", "weight_kg": 55, "is_warmup": False},
        {"logged_at": "2026-11-25T00:30:00Z", "weight_kg": 57, "is_warmup": False},
        {"logged_at": "2026-11-25T01:30:00Z", "weight_kg": 100, "is_warmup": True},
        {"logged_at": "2026-12-01T20:00:00Z", "weight_kg": 120, "is_warmup": False},
    ]

    class Query:
        def select(self, *_args): return self
        def eq(self, *_args): return self
        def ilike(self, *_args): return self
        def gte(self, *_args): return self
        def order(self, *_args): return self
        def execute(self): return type("Result", (), {"data": rows})()

    class Supabase:
        def table(self, _name): return Query()

    monkeypatch.setattr(supabase_client, "get_supabase", lambda: Supabase())

    result = prediction_engine.predict_lift_trend(
        "athlete-1",
        "Squat",
        target_date=date(2026, 12, 1),
        timezone_name="Asia/Kolkata",
    )

    assert result["has_data"] is True
    assert result["n_points"] == 4
    assert result["last_actual"] == 57.0
    assert result["last_actual_date"] == "2026-11-23"


@pytest.mark.asyncio
async def test_prediction_route_passes_the_athlete_local_date(monkeypatch):
    from api.routes import progress

    captured = {}

    monkeypatch.setattr(
        progress,
        "local_today",
        lambda zone: date(2026, 12, 1) if zone == "Asia/Kolkata" else date(2026, 11, 30),
    )

    def fake_engine(user_id, target_date, timezone_name):
        captured.update({
            "user_id": user_id,
            "target_date": target_date,
            "timezone_name": timezone_name,
        })
        return {"as_of_date": str(target_date)}

    monkeypatch.setattr(prediction_engine, "run_prediction_engine", fake_engine)

    result = await progress.get_trajectory_predictions(
        {"user_id": "athlete-1"},
        "Asia/Kolkata",
    )

    assert result == {"as_of_date": "2026-12-01"}
    assert captured == {
        "user_id": "athlete-1",
        "target_date": date(2026, 12, 1),
        "timezone_name": "Asia/Kolkata",
    }
