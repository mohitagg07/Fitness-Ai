from datetime import date
from types import SimpleNamespace

import pytest

from api.routes import coach


@pytest.mark.asyncio
async def test_coach_context_includes_latest_saved_mission_run(monkeypatch):
    context = SimpleNamespace(
        profile={"goal": "maintain"},
        local_date=date(2026, 12, 1),
        timezone_name="Asia/Kolkata",
    )

    async def fake_to_thread(_function, *_args):
        return {
            "id": "run-123",
            "local_date": "2026-12-01",
            "timezone_name": "Asia/Kolkata",
            "graph_version": "1.0",
            "status": "proposed",
            "decision_payload": {
                "workout": {"recommended_type": "push"},
                "recovery": {"action": "pain_review"},
                "nutrition": {"message": "Meet protein target"},
                "targets": {"protein_g": 140},
            },
            "policy_events": [{"rule_id": "pain_review_pause"}],
            "missing_inputs": ["height_cm"],
        }

    monkeypatch.setattr(coach.asyncio, "to_thread", fake_to_thread)
    profile = await coach._profile_with_daily_mission_context("athlete-1", context)
    assert profile["timezone"] == "Asia/Kolkata"
    assert profile["daily_mission_context"]["decision_run_id"] == "run-123"
    assert profile["daily_mission_context"]["recovery"]["action"] == "pain_review"
    assert profile["daily_mission_context"]["missing_inputs"] == ["height_cm"]


@pytest.mark.asyncio
async def test_coach_context_handles_absent_saved_mission_run(monkeypatch):
    context = SimpleNamespace(
        profile={"goal": "maintain"},
        local_date=date(2026, 12, 1),
        timezone_name="Asia/Kolkata",
    )

    async def fake_to_thread(_function, *_args):
        return None

    monkeypatch.setattr(coach.asyncio, "to_thread", fake_to_thread)
    profile = await coach._profile_with_daily_mission_context("athlete-1", context)
    assert profile["daily_mission_context"] is None
