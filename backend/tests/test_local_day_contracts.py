from datetime import date
from types import SimpleNamespace
import pytest
from api.routes import dashboard, nutrition


def _query_stub(captured):
    class Query:
        def select(self, *_args, **_kwargs): return self
        def eq(self, key, value):
            captured.setdefault("filters", {})[key] = value
            return self
        def order(self, *_args, **_kwargs): return self
        def execute(self): return SimpleNamespace(data=[])
    class Supabase:
        def table(self, name):
            captured["table"] = name
            return Query()
    return Supabase()


def test_dashboard_intake_query_accepts_an_explicit_local_date(monkeypatch):
    captured = {}
    monkeypatch.setattr(dashboard, "get_supabase", lambda: _query_stub(captured))
    dashboard._today_nutrition_consumed("athlete-1", date(2026, 12, 1))
    assert captured["filters"]["log_date"] == "2026-12-01"


@pytest.mark.asyncio
async def test_nutrition_today_uses_the_passed_athlete_local_date(monkeypatch):
    captured = {}
    monkeypatch.setattr(nutrition, "get_supabase", lambda: _query_stub(captured))
    monkeypatch.setattr(nutrition, "local_today", lambda _zone: date(2026, 12, 1))
    monkeypatch.setattr(nutrition, "get_full_user_context", lambda _id: (
        {"weight_kg": 72, "height_cm": 175, "age": 24, "gender": "male"}, {"protein_streak": 2}
    ))
    monkeypatch.setattr(nutrition, "is_training_day_for_user", lambda *_a, **_k: True)
    monkeypatch.setattr(nutrition, "calculate_macros", lambda **_k: {
        "calories": 2400, "protein_g": 140, "carbs_g": 280, "fat_g": 80, "water_ml": 2500
    })
    result = await nutrition.get_today_nutrition(
        is_training_day=None, timezone_name="Asia/Kolkata", current_user={"user_id": "athlete-1"}
    )
    assert captured["filters"]["log_date"] == "2026-12-01"
    assert result["date"] == "2026-12-01"
    assert result["timezone_name"] == "Asia/Kolkata"
    assert result["nutrition_target_confidence"] == "personalized"
