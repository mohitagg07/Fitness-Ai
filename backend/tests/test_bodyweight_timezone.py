from datetime import date
from types import SimpleNamespace

import pytest

from api.routes import bodyweight
from schemas.models import Goal  # noqa: F401


class FakeQuery:
    def __init__(self, responses):
        self.responses = responses
        self.filters = {}
        self.inserted = None
        self.operation = "select"
        self.not_ = self

    def select(self, *_args, **_kwargs):
        self.operation = "select"
        return self

    def eq(self, key, value):
        self.filters[key] = value
        return self

    def gte(self, key, value):
        self.filters[key] = value
        return self

    def not_(self):
        return self

    def is_(self, *_args):
        return self

    def limit(self, *_args):
        return self

    def order(self, *_args, **_kwargs):
        return self

    def insert(self, data):
        self.operation = "insert"
        self.inserted = data
        return self

    def execute(self):
        return SimpleNamespace(data=self.responses.get(self.operation, []))


class FakeSupabase:
    def __init__(self, responses):
        self.query = FakeQuery(responses)

    def table(self, _name):
        return self.query


@pytest.mark.asyncio
async def test_bodyweight_log_defaults_to_athlete_local_date(monkeypatch):
    fake = FakeSupabase({"select": [], "insert": [{"id": "weight-1"}]})
    monkeypatch.setattr(bodyweight, "get_supabase", lambda: fake)
    monkeypatch.setattr(bodyweight, "local_today", lambda zone: date(2026, 12, 4))

    response = await bodyweight.log_weight(
        payload=bodyweight.WeightLogRequest(weight_kg=72.4),
        current_user={"user_id": "athlete-1"},
        timezone_name="Asia/Kolkata",
    )

    assert response["updated"] is False
    assert fake.query.inserted["recorded_date"] == "2026-12-04"
    assert fake.query.inserted["user_id"] == "athlete-1"


@pytest.mark.asyncio
async def test_bodyweight_history_uses_athlete_local_date_for_lookback(monkeypatch):
    fake = FakeSupabase({"select": []})
    monkeypatch.setattr(bodyweight, "get_supabase", lambda: fake)
    monkeypatch.setattr(bodyweight, "local_today", lambda zone: date(2026, 12, 4))

    response = await bodyweight.get_weight_history(
        days=90,
        current_user={"user_id": "athlete-1"},
        timezone_name="Asia/Kolkata",
    )

    assert fake.query.filters["recorded_date"] == "2026-09-05"
    assert response["has_data"] is False
    assert response["timezone_name"] == "Asia/Kolkata"
