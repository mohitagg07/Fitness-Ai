from datetime import date, datetime
from types import SimpleNamespace

import pytest

from api.routes import dashboard


@pytest.mark.asyncio
async def test_dashboard_summary_uses_canonical_mission_graph_and_preserves_response(monkeypatch):
    target_day = date(2026, 12, 1)
    mission = {
        "target_date": target_day,
        "timezone_name": "Asia/Kolkata",
        "profile": {"sleep_time": "22:30"},
        "agent_state": {"cns_fatigue_score": 2, "workout_streak": 5, "protein_streak": 3},
        "full_name": "Athlete",
        "nutrition_quality": {
            "nutrition_target_source": "profile",
            "nutrition_target_confidence": "personalized",
            "missing_measurements": [],
            "measurement_sources": {},
        },
        "nutrition_inputs_complete": True,
        "training_day": True,
        "targets": {"calories": 2400, "protein_g": 140, "water_ml": 2500},
        "consumed": {"calories": 500, "protein_g": 40, "water_ml": 500},
        "recovery_decision": SimpleNamespace(
            action="rest", message="Take a rest day", recovery_score=40,
            score_pct=40, data_completeness_pct=75,
        ),
        "workout_decision": SimpleNamespace(
            recommended_type="push", rescheduled=False, message="Push session"
        ),
        "progress_decision": SimpleNamespace(
            stalled=False, suggested_calorie_adjustment=0, message="Progress is steady"
        ),
        "nutrition_decision": SimpleNamespace(message="Meet your protein target"),
        "motivation": "Small consistent steps",
        "decision_run": {"id": "run-123", "persisted": True},
    }
    captured = {}
    async def fake_graph(user_id, timezone_name, local_hour_override=None):
        captured.update({
            "user_id": user_id,
            "timezone_name": timezone_name,
            "local_hour_override": local_hour_override,
        })
        return mission
    monkeypatch.setattr(dashboard, "run_daily_mission_graph", fake_graph)

    response = await dashboard.get_dashboard_summary(
        current_user={"user_id": "athlete-1"},
        local_hour=7,
        timezone_name="Asia/Kolkata",
    )

    assert captured == {
        "user_id": "athlete-1",
        "timezone_name": "Asia/Kolkata",
        "local_hour_override": 7,
    }
    assert response["date"] == "2026-12-01"
    assert response["decision_run_id"] == "run-123"
    assert response["decision_run"]["persisted"] is True
    assert response["mission_text"] == "Take a rest day"
    assert response["calories_remaining"] == 1900
    assert response["protein_remaining_g"] == 100
    assert response["water_remaining_ml"] == 2000
    assert response["sleep_goal"] == "22:30"
