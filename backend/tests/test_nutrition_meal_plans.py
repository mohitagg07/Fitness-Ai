import asyncio
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from api.routes import nutrition as nutrition_routes
from agents.nutrition_agent import generate_meal_plan


def test_meal_plan_returns_remaining_meals_for_current_day():
    plans = generate_meal_plan(
        protein_remaining_g=90,
        carbs_remaining_g=140,
        fat_remaining_g=25,
        food_preference="veg",
        local_hour=6,
    )

    assert [meal["meal"] for meal in plans] == [
        "Breakfast",
        "Lunch",
        "Afternoon snack",
        "Dinner",
    ]
    assert all(meal["items"] for meal in plans)
    assert all(item["grams"] > 0 for meal in plans for item in meal["items"])
    assert all("chicken" not in item["food"] for meal in plans for item in meal["items"])


def test_meal_plan_respects_dairy_and_gluten_exclusions():
    plans = generate_meal_plan(
        protein_remaining_g=70,
        carbs_remaining_g=100,
        fat_remaining_g=20,
        food_preference="veg",
        allergies=["milk"],
        food_restrictions=["gluten"],
        local_hour=16,
    )

    assert plans
    foods = [item["food"].lower() for meal in plans for item in meal["items"]]
    assert not any(word in food for food in foods for word in ("paneer", "yogurt", "milk", "curd"))
    assert not any(word in food for food in foods for word in ("roti", "chapati", "wheat", "bread"))


def test_meal_plan_respects_vegan_profile_and_excludes_egg_and_dairy():
    plans = generate_meal_plan(
        protein_remaining_g=55,
        carbs_remaining_g=80,
        fat_remaining_g=15,
        food_preference="vegan",
        allergies=["dairy", "egg"],
        local_hour=10,
    )

    foods = [item["food"].lower() for meal in plans for item in meal["items"]]
    assert plans
    assert not any(word in food for food in foods for word in ("paneer", "yogurt", "milk", "curd", "egg", "cheese"))


def test_meal_plan_returns_no_suggestion_when_macro_gap_is_trivial():
    assert generate_meal_plan(
        protein_remaining_g=4,
        carbs_remaining_g=8,
        fat_remaining_g=0,
        food_preference="veg",
        local_hour=20,
    ) == []


def test_meal_plan_uses_local_time_for_remaining_meal_slots():
    plans = generate_meal_plan(
        protein_remaining_g=30,
        carbs_remaining_g=45,
        fat_remaining_g=10,
        food_preference="non-veg",
        local_hour=17,
    )

    assert [meal["meal"] for meal in plans] == ["Dinner"]



def _patch_meal_plan_route(monkeypatch):
    class FakeTable:
        def select(self, *_args):
            return self

        def eq(self, *_args):
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    class FakeSupabase:
        def table(self, _table_name):
            return FakeTable()

    monkeypatch.setattr(nutrition_routes, "get_supabase", lambda: FakeSupabase())
    monkeypatch.setattr(nutrition_routes, "is_training_day_for_user", lambda _user_id, target_date=None: False)
    monkeypatch.setattr(
        nutrition_routes,
        "get_full_user_context",
        lambda _user_id: (
            {
                "weight_kg": 70,
                "height_cm": 175,
                "age": 25,
                "gender": "male",
                "goal": "maintain",
                "food_preference": "veg",
            },
            {},
        ),
    )
    monkeypatch.setattr(
        nutrition_routes,
        "calculate_macros",
        lambda **_kwargs: {
            "calories": 2000,
            "protein_g": 100,
            "carbs_g": 200,
            "fat_g": 60,
            "water_ml": 2000,
        },
    )
    from agents import nutrition_agent
    monkeypatch.setattr(nutrition_agent, "generate_meal_plan", lambda **_kwargs: [])


def test_meal_plan_endpoint_includes_measurement_confidence(monkeypatch):
    _patch_meal_plan_route(monkeypatch)

    response = asyncio.run(
        nutrition_routes.get_meal_plan(
            local_hour=12,
            current_user={"user_id": "test-athlete"},
        )
    )

    assert response["nutrition_target_source"] == "profile"
    assert response["nutrition_target_confidence"] == "personalized"
    assert response["missing_measurements"] == []
    assert response["plans"] == []


def test_meal_plan_endpoint_returns_controlled_service_error(monkeypatch):
    _patch_meal_plan_route(monkeypatch)
    monkeypatch.setattr(
        nutrition_routes,
        "get_supabase",
        lambda: (_ for _ in ()).throw(RuntimeError("database unavailable")),
    )

    with pytest.raises(HTTPException) as error:
        asyncio.run(
            nutrition_routes.get_meal_plan(
                local_hour=12,
                current_user={"user_id": "test-athlete"},
            )
        )

    assert error.value.status_code == 503
    assert "temporarily unavailable" in error.value.detail
