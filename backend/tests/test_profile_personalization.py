import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from types import SimpleNamespace

from api.routes import profile
from schemas.models import ProfileCreate, ProfileUpdate


class ProfileQuery:
    def __init__(self, existing=None):
        self.existing = existing or []
        self.filters = {}
        self.payload = None
        self.operation = "select"

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, key, value):
        self.filters[key] = value
        return self

    def neq(self, key, value):
        self.filters[f"not_{key}"] = value
        return self

    def upsert(self, payload, **_kwargs):
        self.operation = "upsert"
        self.payload = payload
        return self

    def execute(self):
        if self.operation == "upsert":
            return SimpleNamespace(data=[self.payload])
        rows = [
            row for row in self.existing
            if all(row.get(k) == v for k, v in self.filters.items() if not k.startswith("not_"))
            and all(row.get(k[4:]) != v for k, v in self.filters.items() if k.startswith("not_"))
        ]
        return SimpleNamespace(data=rows)


class ProfileSupabase:
    def __init__(self, existing=None):
        self.query = ProfileQuery(existing)

    def table(self, _name):
        return self.query


class ExistingProfileSupabase:
    def __init__(self, profile_row):
        self.profile_row = profile_row
        self.payload = None

    def table(self, _name):
        return self

    def upsert(self, payload, **_kwargs):
        self.payload = payload
        return self

    def execute(self):
        return SimpleNamespace(data=[{**self.profile_row, **self.payload}])


@pytest.mark.asyncio
async def test_save_onboarding_draft_upserts_only_supplied_fields_and_keeps_incomplete_flag(monkeypatch):
    fake = ProfileSupabase()
    monkeypatch.setattr(profile, "get_supabase", lambda: fake)

    response = await profile.save_onboarding_draft(
        payload=ProfileUpdate(full_name="  Athlete  ", age=24, gender="male"),
        current_user={"user_id": "athlete-1"},
    )

    assert response["id"] == "athlete-1"
    assert response["full_name"] == "Athlete"
    assert response["age"] == 24
    assert response["gender"] == "male"
    assert response["onboarding_complete"] is False
    assert "height_cm" not in response
    assert "goal" not in response


@pytest.mark.asyncio
async def test_save_onboarding_draft_rejects_taken_username(monkeypatch):
    fake = ProfileSupabase([{"id": "athlete-2", "username": "taken"}])
    monkeypatch.setattr(profile, "get_supabase", lambda: fake)

    with pytest.raises(HTTPException) as error:
        await profile.save_onboarding_draft(
            payload=ProfileUpdate(username="Taken"),
            current_user={"user_id": "athlete-1"},
        )
    assert error.value.status_code == 409


def test_profile_update_accepts_valid_24_hour_times():
    profile_update = ProfileUpdate(wake_time="06:30", sleep_time="22:45")
    assert profile_update.wake_time == "06:30"
    assert profile_update.sleep_time == "22:45"


@pytest.mark.parametrize("value", ["25:00", "12:60", "6:30", "tomorrow"])
def test_profile_update_rejects_invalid_clock_values(value):
    with pytest.raises(ValidationError):
        ProfileUpdate(wake_time=value)


def test_profile_update_treats_blank_optional_clock_as_unset():
    profile_update = ProfileUpdate(wake_time="", sleep_time=" ")
    assert profile_update.wake_time is None
    assert profile_update.sleep_time is None


@pytest.mark.asyncio
async def test_minimal_onboarding_preserves_existing_optional_measurements(monkeypatch):
    fake = ExistingProfileSupabase({
        "id": "athlete-1",
        "height_cm": 181,
        "weight_kg": 79.5,
        "gender": "male",
    })
    monkeypatch.setattr(profile, "get_supabase", lambda: fake)

    response = await profile.onboard(
        payload=ProfileCreate(
            full_name="Athlete",
            age=24,
            goal="bulk",
            experience_level="beginner",
            gym_or_home="home",
            workout_days_per_week=3,
        ),
        current_user={"user_id": "athlete-1"},
    )

    assert "height_cm" not in fake.payload
    assert "weight_kg" not in fake.payload
    assert "gender" not in fake.payload
    assert response["height_cm"] == 181
    assert response["weight_kg"] == 79.5
    assert response["gender"] == "male"
    assert response["onboarding_complete"] is True
