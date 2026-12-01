from types import SimpleNamespace

import pytest

from api.routes import workouts
from api.routes.workouts import SessionCreate


class InsertQuery:
    def __init__(self, captured):
        self.captured = captured

    def insert(self, payload):
        self.captured["insert"] = payload
        return self

    def execute(self):
        return SimpleNamespace(data=[{"id": "session-1", **self.captured["insert"]}])


class FakeSupabase:
    def __init__(self):
        self.captured = {}
        self.query = InsertQuery(self.captured)

    def table(self, table_name):
        self.captured["table"] = table_name
        return self.query


@pytest.mark.asyncio
async def test_new_workout_session_uses_athlete_local_date_when_omitted(monkeypatch):
    fake = FakeSupabase()
    monkeypatch.setattr(workouts, "get_supabase", lambda: fake)

    result = await workouts.create_session(
        SessionCreate(day_label="Upper Day"),
        timezone_name="Asia/Kolkata",
        current_user={"user_id": "athlete-1"},
    )

    assert result["session_date"] == str(workouts.local_today("Asia/Kolkata"))
    assert fake.captured["insert"]["user_id"] == "athlete-1"


@pytest.mark.asyncio
async def test_new_workout_session_preserves_explicit_session_date(monkeypatch):
    fake = FakeSupabase()
    monkeypatch.setattr(workouts, "get_supabase", lambda: fake)

    result = await workouts.create_session(
        SessionCreate(day_label="Upper Day", session_date="2026-11-29"),
        timezone_name="Asia/Kolkata",
        current_user={"user_id": "athlete-1"},
    )

    assert result["session_date"] == "2026-11-29"
