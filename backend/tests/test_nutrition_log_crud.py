from datetime import date
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from api.routes import nutrition
from schemas.models import NutritionCreate


class FakeQuery:
    def __init__(self, response_rows):
        self.response_rows = response_rows
        self.filters = {}
        self.updated = None
        self.operation = None

    def update(self, values):
        self.operation = "update"
        self.updated = values
        return self

    def delete(self):
        self.operation = "delete"
        return self

    def eq(self, key, value):
        self.filters[key] = value
        return self

    def select(self, *_args, **_kwargs):
        return self

    def execute(self):
        return SimpleNamespace(data=self.response_rows)


class FakeSupabase:
    def __init__(self, response_rows):
        self.query = FakeQuery(response_rows)

    def table(self, _name):
        return self.query


async def _noop_refresh(*_args):
    return None


@pytest.mark.asyncio
async def test_update_nutrition_log_is_owner_scoped_and_persists_only_supplied_fields(monkeypatch):
    row = {"id": "meal-1", "user_id": "athlete-1", "meal_name": "Lunch", "calories": 620}
    fake = FakeSupabase([row])
    monkeypatch.setattr(nutrition, "get_supabase", lambda: fake)
    monkeypatch.setattr(nutrition, "_refresh_nutrition_derived_state", _noop_refresh)

    result = await nutrition.update_nutrition_log(
        entry_id="meal-1",
        payload=NutritionCreate(meal_name="Lunch", calories=620, log_date=date(2026, 12, 4)),
        timezone_name="Asia/Kolkata",
        current_user={"user_id": "athlete-1"},
    )

    assert result == row
    assert fake.query.operation == "update"
    assert fake.query.updated == {"meal_name": "Lunch", "calories": 620, "log_date": "2026-12-04"}
    assert fake.query.filters == {"id": "meal-1", "user_id": "athlete-1"}


@pytest.mark.asyncio
async def test_update_nutrition_log_rejects_empty_patch():
    with pytest.raises(HTTPException) as error:
        await nutrition.update_nutrition_log(
            entry_id="meal-1",
            payload=NutritionCreate(),
            timezone_name="UTC",
            current_user={"user_id": "athlete-1"},
        )
    assert error.value.status_code == 422


@pytest.mark.asyncio
async def test_delete_nutrition_log_is_owner_scoped(monkeypatch):
    fake = FakeSupabase([{"id": "meal-1"}])
    monkeypatch.setattr(nutrition, "get_supabase", lambda: fake)
    monkeypatch.setattr(nutrition, "_refresh_nutrition_derived_state", _noop_refresh)

    result = await nutrition.delete_nutrition_log(
        entry_id="meal-1",
        timezone_name="Asia/Kolkata",
        current_user={"user_id": "athlete-1"},
    )

    assert result == {"deleted": True, "id": "meal-1"}
    assert fake.query.operation == "delete"
    assert fake.query.filters == {"id": "meal-1", "user_id": "athlete-1"}


@pytest.mark.asyncio
async def test_delete_nutrition_log_returns_not_found_when_entry_is_not_owned_or_missing(monkeypatch):
    fake = FakeSupabase([])
    monkeypatch.setattr(nutrition, "get_supabase", lambda: fake)

    with pytest.raises(HTTPException) as error:
        await nutrition.delete_nutrition_log(
            entry_id="meal-1",
            timezone_name="UTC",
            current_user={"user_id": "athlete-1"},
        )
    assert error.value.status_code == 404
