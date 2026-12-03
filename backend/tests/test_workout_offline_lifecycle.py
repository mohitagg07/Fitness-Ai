from pathlib import Path
from types import SimpleNamespace

import pytest

from api.routes import workouts
from api.routes.workouts import SessionTransitionRequest


@pytest.mark.asyncio
async def test_transition_uses_stable_request_id_for_idempotent_server_command(monkeypatch):
    captured = {}

    class Rpc:
        def execute(self):
            return SimpleNamespace(data=[{"id": "session-1", "status": "paused"}])

    class Supabase:
        def rpc(self, name, payload):
            captured["name"] = name
            captured["payload"] = payload
            return Rpc()

    monkeypatch.setattr(workouts, "get_supabase", lambda: Supabase())
    response = await workouts.transition_session_state(
        "session-1",
        SessionTransitionRequest(action="pause", client_request_id="session-1:pause:1"),
        {"user_id": "athlete-1"},
    )

    assert captured["name"] == "transition_workout_session_idempotent"
    assert captured["payload"]["p_client_request_id"] == "session-1:pause:1"
    assert response["status"] == "paused"


@pytest.mark.asyncio
async def test_transition_legacy_request_keeps_old_rpc_path(monkeypatch):
    captured = {}

    class Rpc:
        def execute(self):
            return SimpleNamespace(data=[{"id": "session-1", "status": "paused"}])

    class Supabase:
        def rpc(self, name, payload):
            captured["name"] = name
            return Rpc()

    monkeypatch.setattr(workouts, "get_supabase", lambda: Supabase())
    await workouts.transition_session_state(
        "session-1",
        SessionTransitionRequest(action="pause"),
        {"user_id": "athlete-1"},
    )
    assert captured["name"] == "transition_workout_session"


def test_offline_transition_migration_has_service_role_idempotency_contract():
    path = Path(__file__).resolve().parents[2] / "MIGRATION_v25_offline_workout_transitions.sql"
    sql = path.read_text(encoding="utf-8").lower()
    assert "workout_session_transition_requests" in sql
    assert "unique (session_id, user_id, client_request_id)" in sql
    assert "transition_workout_session_idempotent" in sql
    assert "session_transition_idempotency_conflict" in sql
    assert "to service_role" in sql
    assert "from public, anon, authenticated" in sql
