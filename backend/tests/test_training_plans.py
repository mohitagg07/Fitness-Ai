import pytest
from pydantic import ValidationError

from api.routes.training_plans import PlanDraftRequest, PlannedExercise, WorkoutPrescription


def _workout(kind: str, label: str | None = None) -> WorkoutPrescription:
    if kind == "rest":
        return WorkoutPrescription(
            label=label or "Rest",
            workout_type="rest",
            exercises=[],
        )
    exercise_name = {
        "push": "Bench Press",
        "pull": "Lat Pulldown",
        "legs": "Barbell Squat",
        "upper": "Bench Press",
        "lower": "Barbell Squat",
        "full_body": "Goblet Squat",
        "cardio": "Treadmill",
        "mobility": "Hip Flexor Stretch",
        "recovery": "Hip Flexor Stretch",
    }[kind]
    return WorkoutPrescription(
        label=label or kind.title(),
        workout_type=kind,
        exercises=[{
            "name": exercise_name,
            "sets": 3,
            "reps": "8-12",
        }],
    )


def test_planned_exercise_preserves_load_source_in_approved_snapshot():
    workout = WorkoutPrescription(
        label="Push Day",
        workout_type="push",
        exercises=[{
            "name": "Bench Press",
            "sets": 3,
            "reps": "8-12",
            "load_guidance": "60kg",
            "load_source": "athlete_adjusted",
        }],
    )

    exercise = workout.model_dump()["exercises"][0]
    assert exercise["load_source"] == "athlete_adjusted"

    defaulted = PlannedExercise(name="Push-Up", sets=3, reps="8-12")
    assert defaulted.load_source == "not_specified"


def test_weekly_plan_requires_individual_prescription_for_every_training_day():
    payload = PlanDraftRequest(
        schedule={"mon": "push", "wed": "pull", "fri": "rest"},
        workouts_by_day={"mon": _workout("push"), "wed": _workout("pull")},
    )
    assert set(payload.workouts_by_day) == {"mon", "wed"}
    assert payload.schedule["fri"] == "rest"


def test_weekly_plan_rejects_missing_day_prescription():
    with pytest.raises(ValidationError):
        PlanDraftRequest(
            schedule={"mon": "push", "thu": "legs"},
            workouts_by_day={"mon": _workout("push")},
        )


def test_weekly_plan_rejects_prescription_type_mismatch():
    with pytest.raises(ValidationError):
        PlanDraftRequest(
            schedule={"mon": "pull"},
            workouts_by_day={"mon": _workout("push")},
        )


def test_single_workout_maps_to_the_only_scheduled_training_day():
    payload = PlanDraftRequest(
        schedule={"tue": "push", "sun": "rest"},
        workout=_workout("push"),
    )
    assert payload.workouts_by_day["tue"].workout_type == "push"


def test_single_session_draft_without_weekly_schedule_remains_supported():
    payload = PlanDraftRequest(workout=_workout("push"))
    assert payload.schedule == {}
    assert payload.workout.workout_type == "push"


def test_plan_without_any_prescription_is_rejected():
    with pytest.raises(ValidationError):
        PlanDraftRequest()


def test_daily_workout_override_preserves_other_day_specific_prescriptions(monkeypatch):
    from datetime import date
    from api.routes.training_plans import _validated_plan_snapshot

    monkeypatch.setattr(
        "api.routes.training_plans.validate_workout_constraints",
        lambda workout, _equipment, _injuries: workout.model_dump(),
    )
    payload = PlanDraftRequest(session_date=date(2026, 11, 28), workout=_workout("legs"))
    base = {
        "schedule": {
            "mon": "push", "tue": "rest", "wed": "pull",
            "thu": "rest", "fri": "rest", "sat": "rest", "sun": "rest",
        },
        "workouts_by_day": {
            "mon": _workout("push").model_dump(),
            "wed": _workout("pull").model_dump(),
        },
    }

    snapshot = _validated_plan_snapshot(payload, [], [], base_snapshot=base)

    assert snapshot["schedule"]["mon"] == "push"
    assert snapshot["schedule"]["wed"] == "pull"
    assert snapshot["schedule"]["sat"] == "legs"
    assert snapshot["schedule"]["sun"] == "rest"
    assert set(snapshot["workouts_by_day"]) == {"mon", "wed", "sat"}
    assert "workout" not in snapshot


def test_daily_workout_override_fails_closed_for_legacy_mixed_schedule(monkeypatch):
    from datetime import date
    from fastapi import HTTPException
    from api.routes.training_plans import _validated_plan_snapshot

    monkeypatch.setattr(
        "api.routes.training_plans.validate_workout_constraints",
        lambda workout, _equipment, _injuries: workout.model_dump(),
    )
    payload = PlanDraftRequest(session_date=date(2026, 11, 28), workout=_workout("legs"))
    legacy = {
        "schedule": {"mon": "push", "wed": "pull", "fri": "legs"},
        "workout": _workout("push").model_dump(),
    }

    with pytest.raises(HTTPException) as error:
        _validated_plan_snapshot(payload, [], [], base_snapshot=legacy)

    assert error.value.status_code == 409
    assert "separate prescription" in error.value.detail


def test_daily_workout_override_fills_unscheduled_days_as_rest(monkeypatch):
    from datetime import date
    from api.routes.training_plans import _validated_plan_snapshot

    monkeypatch.setattr(
        "api.routes.training_plans.validate_workout_constraints",
        lambda workout, _equipment, _injuries: workout.model_dump(),
    )
    payload = PlanDraftRequest(session_date=date(2026, 11, 28), workout=_workout("legs"))

    snapshot = _validated_plan_snapshot(payload, [], [])

    assert snapshot["schedule"]["sat"] == "legs"
    assert all(
        snapshot["schedule"][day] == "rest"
        for day in ("mon", "tue", "wed", "thu", "fri", "sun")
    )


def test_daily_workout_override_preserves_existing_program_metadata(monkeypatch):
    from datetime import date
    from api.routes.training_plans import _validated_plan_snapshot

    monkeypatch.setattr(
        "api.routes.training_plans.validate_workout_constraints",
        lambda workout, _equipment, _injuries: workout.model_dump(),
    )
    payload = PlanDraftRequest(
        session_date=date(2026, 11, 28),
        name="Daily Coach suggestion",
        goal="maintain",
        phase="daily_recommendation",
        weeks=4,
        workout=_workout("legs"),
    )
    base = {
        "name": "12 Week Strength Program",
        "goal": "bulk",
        "phase": "hypertrophy",
        "weeks": 12,
        "progression_model": {"kind": "double_progression", "increment_kg": 2.5},
        "schedule": {
            "mon": "push", "tue": "rest", "wed": "pull",
            "thu": "rest", "fri": "rest", "sat": "rest", "sun": "rest",
        },
        "workouts_by_day": {
            "mon": _workout("push").model_dump(),
            "wed": _workout("pull").model_dump(),
        },
    }

    snapshot = _validated_plan_snapshot(payload, [], [], base_snapshot=base)

    assert snapshot["name"] == "12 Week Strength Program"
    assert snapshot["goal"] == "bulk"
    assert snapshot["phase"] == "hypertrophy"
    assert snapshot["weeks"] == 12
    assert snapshot["progression_model"] == {
        "kind": "double_progression",
        "increment_kg": 2.5,
    }
    assert snapshot["schedule"]["sat"] == "legs"



def test_workout_prescription_retains_warmup_and_cooldown_notes(monkeypatch):
    from api.routes.training_plans import _validated_plan_snapshot

    monkeypatch.setattr(
        "api.routes.training_plans.validate_workout_constraints",
        lambda workout, _equipment, _injuries: workout.model_dump(),
    )
    workout = WorkoutPrescription(
        label="Push Day",
        workout_type="push",
        warmup_notes="5 minutes easy cycling and progressive bench warm-up sets",
        cooldown_notes="Gentle chest and shoulder mobility; stop if painful",
        exercises=[{
            "name": "Bench Press",
            "sets": 3,
            "reps": "8-12",
        }],
    )
    from datetime import date

    payload = PlanDraftRequest(
        session_date=date(2026, 11, 28),
        workout=workout,
    )
    snapshot = _validated_plan_snapshot(payload, [], [])
    prescription = snapshot["workouts_by_day"]["sat"]

    assert prescription["warmup_notes"].startswith("5 minutes")
    assert prescription["cooldown_notes"].startswith("Gentle chest")



def test_approval_revalidation_rejects_equipment_removed_after_draft_creation():
    from fastapi import HTTPException
    from api.routes.training_plans import _revalidate_saved_plan_constraints

    snapshot = {
        "schedule": {"mon": "push"},
        "workouts_by_day": {"mon": _workout("push").model_dump()},
    }

    with pytest.raises(HTTPException) as error:
        _revalidate_saved_plan_constraints(snapshot, ["dumbbell"], [])

    assert error.value.status_code == 422
    assert "requires equipment" in error.value.detail


def test_approval_revalidation_rejects_new_injury_restriction():
    from fastapi import HTTPException
    from api.routes.training_plans import _revalidate_saved_plan_constraints

    snapshot = {
        "schedule": {"mon": "push"},
        "workouts_by_day": {"mon": _workout("push").model_dump()},
    }
    current_injuries = [{
        "body_part": "left_shoulder",
        "severity": 8,
        "doctor_restriction": True,
    }]

    with pytest.raises(HTTPException) as error:
        _revalidate_saved_plan_constraints(
            snapshot,
            ["barbell", "bench"],
            current_injuries,
        )

    assert error.value.status_code == 409
    assert "injury restriction" in error.value.detail


def test_approval_revalidation_accepts_unchanged_current_constraints():
    from api.routes.training_plans import _revalidate_saved_plan_constraints

    snapshot = {
        "schedule": {"mon": "push", "tue": "rest"},
        "workouts_by_day": {"mon": _workout("push").model_dump()},
    }

    _revalidate_saved_plan_constraints(snapshot, ["barbell", "bench"], [])


def test_approval_revalidation_preserves_legacy_single_workout_plan():
    from api.routes.training_plans import _revalidate_saved_plan_constraints

    snapshot = {
        "schedule": {"mon": "push", "wed": "push", "fri": "rest"},
        "workout": _workout("push").model_dump(),
    }

    _revalidate_saved_plan_constraints(snapshot, ["barbell", "bench"], [])


def test_approval_revalidation_rejects_legacy_mixed_workout_types():
    from fastapi import HTTPException
    from api.routes.training_plans import _revalidate_saved_plan_constraints

    snapshot = {
        "schedule": {"mon": "push", "wed": "pull"},
        "workout": _workout("push").model_dump(),
    }

    with pytest.raises(HTTPException) as error:
        _revalidate_saved_plan_constraints(
            snapshot,
            ["barbell", "bench", "cable"],
            [],
        )

    assert error.value.status_code == 409
    assert "multiple workout types" in error.value.detail


def test_single_session_equipment_is_validated_and_saved_with_target_day(monkeypatch):
    from datetime import date
    from api.routes.training_plans import _validated_plan_snapshot

    captured = []

    def validate(workout, available_equipment, _injuries):
        captured.append((workout.workout_type, list(available_equipment)))
        return workout.model_dump()

    monkeypatch.setattr("api.routes.training_plans.validate_workout_constraints", validate)
    payload = PlanDraftRequest(
        session_date=date(2026, 11, 28),
        workout=_workout("push"),
        session_equipment=["barbell", "bench"],
    )

    snapshot = _validated_plan_snapshot(payload, [], [])

    assert captured == [("push", ["barbell", "bench"])]
    assert snapshot["session_equipment"] == ["barbell", "bench"]
    assert snapshot["target_session_date"] == "2026-11-28"


def test_session_equipment_is_only_applied_to_target_day_on_approval(monkeypatch):
    from api.routes.training_plans import _revalidate_saved_plan_constraints

    captured = []

    def validate(workout, available_equipment, _injuries):
        captured.append((workout.workout_type, list(available_equipment)))
        return workout.model_dump()

    monkeypatch.setattr("api.routes.training_plans.validate_workout_constraints", validate)
    snapshot = {
        "target_session_date": "2026-11-28",
        "session_equipment": ["barbell", "bench"],
        "schedule": {"mon": "legs", "sat": "push"},
        "workouts_by_day": {
            "mon": _workout("legs").model_dump(),
            "sat": _workout("push").model_dump(),
        },
    }

    _revalidate_saved_plan_constraints(snapshot, ["dumbbell"], [])

    assert ("push", ["barbell", "bench"]) in captured
    assert ("legs", ["dumbbell"]) in captured


def test_session_equipment_rejects_unknown_values():
    with pytest.raises(ValidationError):
        PlanDraftRequest(
            workout=_workout("push"),
            session_equipment=["magic_machine_that_does_not_exist"],
        )


def test_single_day_draft_uses_and_stores_athlete_confirmed_session_equipment(monkeypatch):
    from datetime import date
    from api.routes.training_plans import _validated_plan_snapshot

    observed = []

    def validate(workout, available_equipment, _injuries):
        observed.append((workout.workout_type, list(available_equipment)))
        return workout.model_dump()

    monkeypatch.setattr("api.routes.training_plans.validate_workout_constraints", validate)
    payload = PlanDraftRequest(
        session_date=date(2026, 11, 28),
        workout=_workout("push"),
        session_equipment=["barbell", "bench"],
    )

    snapshot = _validated_plan_snapshot(payload, [], [])

    assert observed == [("push", ["barbell", "bench"])]
    assert snapshot["session_equipment"] == ["barbell", "bench"]
    assert snapshot["target_session_date"] == "2026-11-28"


def test_session_equipment_is_only_used_for_the_target_day_at_approval(monkeypatch):
    from api.routes.training_plans import _revalidate_saved_plan_constraints

    observed = []

    def validate(workout, available_equipment, _injuries):
        observed.append((workout.workout_type, list(available_equipment)))
        return workout.model_dump()

    monkeypatch.setattr("api.routes.training_plans.validate_workout_constraints", validate)
    snapshot = {
        "target_session_date": "2026-11-28",
        "session_equipment": ["barbell", "bench"],
        "schedule": {"mon": "legs", "sat": "push"},
        "workouts_by_day": {
            "mon": _workout("legs").model_dump(),
            "sat": _workout("push").model_dump(),
        },
    }

    _revalidate_saved_plan_constraints(snapshot, ["dumbbell"], [])

    assert ("push", ["barbell", "bench"]) in observed
    assert ("legs", ["dumbbell"]) in observed


def test_session_equipment_rejects_unknown_equipment_labels():
    with pytest.raises(ValidationError):
        PlanDraftRequest(
            workout=_workout("push"),
            session_equipment=["fictional_resistance_machine"],
        )


def test_bodyweight_only_empty_equipment_list_remains_a_confirmed_override():
    from datetime import date
    from api.routes.training_plans import _validated_plan_snapshot, _revalidate_saved_plan_constraints

    observed = []

    def validate(workout, available_equipment, _injuries):
        observed.append(list(available_equipment))
        return workout.model_dump()

    # Profile owns a full gym setup, but athlete confirms bodyweight-only for
    # this one workout. The empty list must replace, not inherit, that setup.
    from api.routes.training_plans import validate_workout_constraints
    original = validate_workout_constraints
    try:
        import api.routes.training_plans as plans_module
        plans_module.validate_workout_constraints = validate
        payload = PlanDraftRequest(
            session_date=date(2026, 11, 28),
            workout=_workout("push"),
            session_equipment=[],
            session_equipment_confirmed=True,
        )
        snapshot = _validated_plan_snapshot(payload, ["barbell", "dumbbell", "machine"], [])
        assert observed[-1] == []
        assert snapshot["session_equipment_confirmed"] is True

        approval_snapshot = {
            "target_session_date": "2026-11-28",
            "session_equipment": [],
            "session_equipment_confirmed": True,
            "schedule": {"sat": "push"},
            "workouts_by_day": {"sat": _workout("push").model_dump()},
        }
        _revalidate_saved_plan_constraints(
            approval_snapshot,
            ["barbell", "dumbbell", "machine"],
            [],
        )
        assert observed[-1] == []
    finally:
        import api.routes.training_plans as plans_module
        plans_module.validate_workout_constraints = original


def test_session_equipment_override_is_not_merged_with_profile_equipment_at_draft():
    from datetime import date
    from api.routes.training_plans import _validated_plan_snapshot

    observed = []

    def validate(workout, available_equipment, _injuries):
        observed.append(list(available_equipment))
        return workout.model_dump()

    monkeypatch = pytest.MonkeyPatch()
    try:
        monkeypatch.setattr("api.routes.training_plans.validate_workout_constraints", validate)
        payload = PlanDraftRequest(
            session_date=date(2026, 11, 28),
            workout=_workout("push"),
            session_equipment=["dumbbell"],
            session_equipment_confirmed=True,
        )
        _validated_plan_snapshot(payload, ["barbell", "machine", "dumbbell"], [])
        assert observed[-1] == ["dumbbell"]
    finally:
        monkeypatch.undo()
