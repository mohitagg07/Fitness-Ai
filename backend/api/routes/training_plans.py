"""Versioned, user-approved workout plans.

The plan version snapshot is the authoritative prescription. Workout sessions
reference the approved version and copy its workout snapshot so history never
changes when a later plan is approved.
"""
from datetime import date, datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator

from core.security import get_current_user
from db.supabase_client import get_supabase
from services.exercise_catalog import resolve_exercise
from services.exercise_library import BODY_PART_TO_MUSCLE_GROUPS

router = APIRouter(tags=["Training Plans"])

DAY_KEYS = {"mon", "tue", "wed", "thu", "fri", "sat", "sun"}
WORKOUT_TYPES = {
    "push", "pull", "legs", "upper", "lower", "full_body",
    "cardio", "mobility", "recovery", "rest",
}


class PlannedExercise(BaseModel):
    exercise_id: str | None = Field(default=None, max_length=100)
    name: str = Field(min_length=1, max_length=120)
    sets: int = Field(ge=1, le=20)
    reps: str = Field(min_length=1, max_length=30)
    load_kg: float | None = Field(default=None, ge=0, le=1000)
    load_guidance: str | None = Field(default=None, max_length=240)
    load_source: Literal[
        "coach_suggestion", "athlete_adjusted", "approved_plan",
        "guidance_only", "not_specified",
    ] = "not_specified"
    rest_seconds: int = Field(default=90, ge=0, le=900)
    rpe_target: float | None = Field(default=None, ge=1, le=10)
    rir_target: float | None = Field(default=None, ge=0, le=10)
    tempo: str | None = Field(default=None, max_length=20)
    cue: str | None = Field(default=None, max_length=500)
    equipment_required: list[str] = Field(default_factory=list, max_length=12)
    muscle_groups: list[str] = Field(default_factory=list, max_length=8)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Exercise name cannot be blank")
        return value

    @field_validator("reps")
    @classmethod
    def clean_reps(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Rep target cannot be blank")
        return value


class WorkoutPrescription(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    workout_type: Literal[
        "push", "pull", "legs", "upper", "lower", "full_body",
        "cardio", "mobility", "recovery", "rest"
    ]
    muscle_groups: list[str] = Field(default_factory=list, max_length=12)
    estimated_duration_minutes: int | None = Field(default=None, ge=5, le=300)
    warmup_notes: str | None = Field(default=None, max_length=1000)
    cooldown_notes: str | None = Field(default=None, max_length=1000)
    exercises: list[PlannedExercise] = Field(default_factory=list, max_length=40)

    @field_validator("exercises")
    @classmethod
    def require_exercises_for_training(cls, value, info):
        workout_type = info.data.get("workout_type")
        if workout_type != "rest" and not value:
            raise ValueError("A training workout must contain at least one exercise")
        if workout_type == "rest" and value:
            raise ValueError("A rest day cannot contain prescribed exercises")
        return value


class PlanDraftRequest(BaseModel):
    """A weekly plan with an individual exercise prescription per training day.

    A single workout remains supported for an ad-hoc one-session draft. A
    multi-day schedule must provide a separate prescription for each day.
    """
    name: str = Field(default="VYRN Training Plan", min_length=1, max_length=120)
    goal: str | None = Field(default=None, max_length=40)
    phase: str | None = Field(default=None, max_length=60)
    weeks: int = Field(default=4, ge=1, le=52)
    schedule: dict[str, str] = Field(default_factory=dict)
    workout: WorkoutPrescription | None = None
    workouts_by_day: dict[str, WorkoutPrescription] = Field(default_factory=dict)
    evidence: dict[str, Any] = Field(default_factory=dict)
    session_date: date | None = None
    change_reason: str | None = Field(default=None, max_length=1000)
    # Athlete-confirmed equipment for this one session only. It never changes
    # the permanent profile and is revalidated with current injury constraints.
    session_equipment: list[str] = Field(default_factory=list, max_length=20)
    # True means this athlete explicitly confirmed the setup for this session.
    # It remains meaningful when the confirmed setup is bodyweight-only (empty list).
    session_equipment_confirmed: bool = False

    @field_validator("session_equipment")
    @classmethod
    def validate_session_equipment(cls, values: list[str]) -> list[str]:
        allowed = {
            "barbell", "dumbbell", "machine", "cable", "squat_rack",
            "pull_up_bar", "bench", "resistance_bands", "kettlebell",
            "smith_machine", "bodyweight",
        }
        aliases = {
            "dumbbells": "dumbbell",
            "bands": "resistance_bands",
            "resistance_band": "resistance_bands",
            "pull up bar": "pull_up_bar",
            "pull-up bar": "pull_up_bar",
            "smith machine": "smith_machine",
            "squat rack": "squat_rack",
        }
        normalized = []
        for raw in values or []:
            value = str(raw).strip().lower()
            canonical = aliases.get(value, value.replace("-", "_").replace(" ", "_"))
            if canonical not in allowed:
                raise ValueError(f"Unsupported session equipment: {raw}")
            if canonical not in normalized:
                normalized.append(canonical)
        return normalized

    @field_validator("schedule")
    @classmethod
    def validate_schedule(cls, value: dict[str, str]) -> dict[str, str]:
        normalized = {}
        for day, workout_type in value.items():
            key = day.strip().lower()
            kind = workout_type.strip().lower()
            if key not in DAY_KEYS:
                raise ValueError(f"Unsupported schedule day: {day}")
            if kind not in WORKOUT_TYPES:
                raise ValueError(f"Unsupported workout type for {day}: {workout_type}")
            normalized[key] = kind
        return normalized

    @field_validator("workouts_by_day")
    @classmethod
    def validate_workout_days(cls, value: dict[str, WorkoutPrescription]) -> dict[str, WorkoutPrescription]:
        normalized = {}
        for day, prescription in value.items():
            key = day.strip().lower()
            if key not in DAY_KEYS:
                raise ValueError(f"Unsupported workout prescription day: {day}")
            normalized[key] = prescription
        return normalized

    @model_validator(mode="after")
    def validate_weekly_prescriptions(self):
        if not self.schedule and self.workouts_by_day:
            self.schedule = {
                day: workout.workout_type
                for day, workout in self.workouts_by_day.items()
            }

        active_days = {
            day: kind for day, kind in self.schedule.items()
            if kind != "rest"
        }
        extra_days = set(self.workouts_by_day) - set(self.schedule)
        if self.schedule and extra_days:
            raise ValueError(
                "Workout prescriptions exist for days absent from the weekly schedule"
            )

        if self.schedule:
            for day, kind in self.schedule.items():
                prescription = self.workouts_by_day.get(day)
                if kind == "rest":
                    if prescription is not None and prescription.workout_type != "rest":
                        raise ValueError(f"{day} is scheduled as rest but has a training prescription")
                    continue
                if prescription is None and len(active_days) == 1 and self.workout is not None:
                    if self.workout.workout_type != kind:
                        raise ValueError(f"The {day} schedule expects {kind}, not {self.workout.workout_type}")
                    self.workouts_by_day[day] = self.workout
                    prescription = self.workout
                if prescription is None:
                    raise ValueError(f"A separate exercise prescription is required for {day} ({kind})")
                if prescription.workout_type != kind:
                    raise ValueError(f"The {day} prescription is {prescription.workout_type}, but the schedule says {kind}")
        elif self.workout is None and not self.workouts_by_day:
            raise ValueError("Provide a single workout or at least one day-specific workout prescription")

        return self


class SessionTransitionRequest(BaseModel):
    action: Literal["pause", "resume", "abandon"]


def validate_workout_constraints(
    workout: WorkoutPrescription,
    available_equipment: list[str] | None,
    injuries: list[dict] | None,
) -> dict:
    """Canonicalize and validate a proposed prescription against known athlete constraints.

    Unknown exercises are not silently accepted: the current curated catalogue
    is the safety/anatomy source of truth. Equipment requirements are derived
    from that catalogue instead of trusting LLM-provided metadata.
    """
    owned = {str(value).strip().lower().replace("-", "_").replace(" ", "_") for value in (available_equipment or [])}
    equipment_aliases = {
        "bar": "pull_up_bar",
        "rack": "squat_rack",
        "body_weight": "bodyweight",
    }
    owned = {equipment_aliases.get(value, value) for value in owned}

    blocked_groups: set[str] = set()
    for injury in injuries or []:
        try:
            severity = int(injury.get("severity") or 0)
        except (TypeError, ValueError):
            severity = 0
        if severity < 4 and not injury.get("doctor_restriction"):
            continue
        body_part = str(injury.get("body_part") or "").strip().lower().replace("_", " ")
        for injured_part, groups in BODY_PART_TO_MUSCLE_GROUPS.items():
            if injured_part in body_part:
                blocked_groups.update(groups)

    canonical_exercises = []
    for item in workout.exercises:
        definition = resolve_exercise(item.name)
        if definition is None:
            raise HTTPException(
                422,
                f"{item.name} is not in VYRN's reviewed exercise catalogue. Choose a supported exercise before approving this plan.",
            )
        if item.exercise_id and item.exercise_id != definition.exercise_id:
            raise HTTPException(422, f"Exercise identity mismatch for {item.name}.")

        required = {
            equipment_aliases.get(str(value).strip().lower().replace("-", "_").replace(" ", "_"),
                                  str(value).strip().lower().replace("-", "_").replace(" ", "_"))
            for value in definition.equipment
            if value != "bodyweight"
        }
        missing = sorted(required - owned)
        if missing:
            raise HTTPException(
                422,
                f"{definition.name} requires equipment that is not available in the confirmed setup: {', '.join(missing)}. Choose a supported movement or confirm a different setup.",
            )
        if definition.primary_group in blocked_groups:
            raise HTTPException(
                409,
                f"{definition.name} targets {definition.primary_group}, which overlaps a recorded injury restriction. Choose a safer movement or update the restriction with your clinician's guidance.",
            )

        canonical_exercises.append({
            **item.model_dump(),
            "exercise_id": definition.exercise_id,
            "name": definition.name,
            "equipment_required": list(definition.equipment),
            "muscle_groups": [definition.primary_group],
        })

    return {
        "label": workout.label,
        "workout_type": workout.workout_type,
        "muscle_groups": workout.muscle_groups,
        "estimated_duration_minutes": workout.estimated_duration_minutes,
        "warmup_notes": workout.warmup_notes,
        "cooldown_notes": workout.cooldown_notes,
        "exercises": canonical_exercises,
    }


def _validated_plan_snapshot(
    payload: PlanDraftRequest,
    equipment: list[str],
    injuries: list[dict],
    base_snapshot: dict | None = None,
    base_schedule: dict | None = None,
) -> dict:
    """Build a complete weekly snapshot while preserving day-specific plans.

    A Coach-generated single workout is a proposal for one local calendar day,
    not a replacement for the entire weekly program. Existing day-specific
    prescriptions are carried forward. Legacy mixed schedules without
    individual prescriptions fail closed rather than reusing one workout on
    unrelated training days.
    """
    single_day_override = (
        payload.workout is not None
        and not payload.schedule
        and not payload.workouts_by_day
    )

    if single_day_override:
        # Treat a Coach daily suggestion as a patch over the approved version.
        # Carry forward program metadata and any versioned settings the daily
        # endpoint does not own; change only the selected weekday and its
        # prescription below.
        snapshot = (
            dict(base_snapshot)
            if base_snapshot
            else payload.model_dump(
                exclude={"workout", "workouts_by_day", "change_reason", "session_date"}
            )
        )
        target_date = payload.session_date or date.today()
        week = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
        target_day = week[target_date.weekday()]
        source = base_snapshot or {}
        source_schedule = source.get("schedule") or base_schedule or {}
        normalized = {
            str(day).strip().lower(): str(kind).strip().lower()
            for day, kind in source_schedule.items()
            if str(day).strip().lower() in DAY_KEYS
        }
        schedule = {day: "rest" for day in week}
        schedule.update(normalized)

        raw_days = source.get("workouts_by_day")
        day_models: dict[str, WorkoutPrescription] = {}
        if isinstance(raw_days, dict) and raw_days:
            for day, raw_workout in raw_days.items():
                key = str(day).strip().lower()
                if key not in DAY_KEYS:
                    raise HTTPException(409, "The saved weekly plan contains an unsupported day key.")
                try:
                    day_models[key] = WorkoutPrescription.model_validate(raw_workout)
                except Exception as exc:
                    raise HTTPException(
                        409,
                        f"The saved {key} prescription is incomplete. Refresh the weekly plan before changing today.",
                    ) from exc
        else:
            legacy_workout = source.get("workout")
            active_days = [day for day, kind in schedule.items() if kind != "rest"]
            if active_days and isinstance(legacy_workout, dict):
                try:
                    legacy_model = WorkoutPrescription.model_validate(legacy_workout)
                except Exception as exc:
                    raise HTTPException(
                        409,
                        "The saved workout prescription is incomplete. Refresh the weekly plan before changing today.",
                    ) from exc
                if any(schedule[day] != legacy_model.workout_type for day in active_days):
                    raise HTTPException(
                        409,
                        "Your existing weekly plan has different workout types but no separate prescription for each day. Create a complete weekly plan before changing one day.",
                    )
                day_models = {day: legacy_model for day in active_days}
            elif active_days:
                raise HTTPException(
                    409,
                    "Your existing weekly plan does not contain day-specific exercise prescriptions. Create a complete weekly plan before changing one day.",
                )

        target_workout = payload.workout
        schedule[target_day] = target_workout.workout_type
        day_models[target_day] = target_workout
        for day, kind in schedule.items():
            if kind == "rest":
                continue
            prescription = day_models.get(day)
            if prescription is None:
                raise HTTPException(
                    409,
                    f"The saved {day} training day has no individual exercise prescription. Create a complete weekly plan before changing today.",
                )
            if prescription.workout_type != kind:
                raise HTTPException(
                    409,
                    f"The saved {day} prescription does not match its scheduled workout type. Refresh the weekly plan before changing today.",
                )

        snapshot["schedule"] = schedule
        base_equipment = list(equipment or [])
        session_equipment = list(payload.session_equipment or [])
        session_equipment_confirmed = (
            payload.session_equipment_confirmed or bool(session_equipment)
        )
        snapshot["workouts_by_day"] = {
            day: validate_workout_constraints(
                workout,
                (
                    session_equipment
                    if day == target_day and session_equipment_confirmed
                    else base_equipment
                ),
                injuries,
            )
            for day, workout in day_models.items()
        }
        snapshot["target_session_date"] = str(target_date)
        snapshot["session_equipment"] = session_equipment
        snapshot["session_equipment_confirmed"] = session_equipment_confirmed
        snapshot.pop("workout", None)
        return snapshot

    if payload.session_equipment or payload.session_equipment_confirmed:
        raise HTTPException(
            422,
            "Session-specific equipment can only be attached to a single-session draft.",
        )

    week = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
    schedule = {day: "rest" for day in week}
    schedule.update(payload.schedule)
    day_prescriptions = {
        day: validate_workout_constraints(workout, equipment, injuries)
        for day, workout in payload.workouts_by_day.items()
    }
    for day, kind in schedule.items():
        if kind == "rest":
            continue
        prescription = day_prescriptions.get(day)
        if prescription is None:
            raise HTTPException(
                422,
                f"A separate exercise prescription is required for scheduled {day} ({kind}).",
            )
        if prescription.get("workout_type") != kind:
            raise HTTPException(
                422,
                f"The {day} prescription does not match its scheduled workout type.",
            )

    snapshot["schedule"] = schedule
    snapshot["workouts_by_day"] = day_prescriptions
    snapshot.pop("workout", None)
    if payload.session_date:
        snapshot["target_session_date"] = str(payload.session_date)
    return snapshot

def _with_previous_snapshot(sb, user_id: str, version: dict) -> dict:
    """Resolve the before-state from the immutable parent-version reference."""
    result = dict(version)
    base_id = result.get("base_version_id")
    previous = None
    if base_id:
        parent = (
            sb.table("workout_plan_versions")
            .select("id, version_number, status, snapshot, approved_at")
            .eq("id", base_id).eq("user_id", user_id).limit(1).execute()
        )
        previous = parent.data[0] if parent.data else None
    result["previous_snapshot"] = previous.get("snapshot") if previous else None
    result["approval_state"] = (
        "approved" if result.get("status") == "approved"
        else "rejected" if result.get("status") == "rejected"
        else "superseded" if result.get("status") == "superseded"
        else "pending_athlete"
    )
    result["applied"] = result.get("status") == "approved"
    result["requires_approval"] = result.get("status") == "draft"
    return result


def _load_athlete_constraints(sb, user_id: str) -> tuple[list[str], list[dict]]:
    profile_result = (
        sb.table("profiles")
        .select("equipment, gym_or_home")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    injury_result = (
        sb.table("injury_profiles")
        .select("body_part, severity, doctor_restriction")
        .eq("user_id", user_id)
        .execute()
    )
    profile = profile_result.data[0] if profile_result.data else {}
    return profile.get("equipment") or [], injury_result.data or []


def _revalidate_saved_plan_constraints(
    snapshot: dict,
    equipment: list[str],
    injuries: list[dict],
) -> None:
    """Re-check a saved draft against current athlete constraints before approval.

    Profile equipment and injury restrictions may change after draft creation.
    Never activate an old proposal that no longer matches the athlete's current
    constraints. The SQL approval RPC still owns version/approval state changes.
    """
    if not isinstance(snapshot, dict):
        raise HTTPException(409, "This workout draft has no valid saved prescription. Create a fresh proposal.")

    schedule = snapshot.get("schedule")
    schedule = schedule if isinstance(schedule, dict) else {}
    raw_days = snapshot.get("workouts_by_day")
    raw_days = raw_days if isinstance(raw_days, dict) else {}

    session_equipment = snapshot.get("session_equipment")
    session_equipment = (
        [str(item) for item in session_equipment[:20] if isinstance(item, str)]
        if isinstance(session_equipment, list)
        else []
    )
    session_equipment_confirmed = bool(snapshot.get("session_equipment_confirmed")) or bool(session_equipment)
    target_day = None
    try:
        target_date = date.fromisoformat(str(snapshot.get("target_session_date") or "")[:10])
        target_day = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")[target_date.weekday()]
    except (TypeError, ValueError):
        pass

    def validate_one(
        day: str,
        raw_workout: Any,
        scheduled_type: str | None = None,
        day_key: str | None = None,
    ) -> None:
        try:
            workout = WorkoutPrescription.model_validate(raw_workout)
        except Exception as exc:
            raise HTTPException(
                409,
                f"The saved {day} workout is incomplete. Edit or regenerate this proposal before approval.",
            ) from exc

        if scheduled_type and workout.workout_type != scheduled_type:
            raise HTTPException(
                409,
                f"The saved {day} prescription no longer matches its scheduled workout type.",
            )
        # Requirements come from the reviewed catalogue, never from
        # model-authored equipment metadata.
        equipment_for_day = list(equipment or [])
        if day_key and day_key == target_day and session_equipment_confirmed:
            # Explicit session equipment replaces the profile's broader setup.
            # An empty list is a deliberate bodyweight-only confirmation.
            equipment_for_day = list(session_equipment)
        validate_workout_constraints(workout, equipment_for_day, injuries)

    if raw_days:
        normalized_days: dict[str, dict] = {}
        for raw_day, raw_workout in raw_days.items():
            day = str(raw_day).strip().lower()
            if day not in DAY_KEYS or not isinstance(raw_workout, dict):
                raise HTTPException(409, "The saved weekly plan contains an invalid day prescription.")
            normalized_days[day] = raw_workout

        for raw_day, raw_type in schedule.items():
            day = str(raw_day).strip().lower()
            workout_type = str(raw_type).strip().lower()
            if day not in DAY_KEYS or workout_type not in WORKOUT_TYPES:
                raise HTTPException(409, "The saved weekly plan contains an invalid schedule.")
            if workout_type == "rest":
                if day in normalized_days:
                    validate_one(day, normalized_days[day], "rest", day_key=day)
                continue
            raw_workout = normalized_days.get(day)
            if raw_workout is None:
                raise HTTPException(
                    409,
                    f"The saved {day} training day has no exercise prescription. Create a fresh proposal.",
                )
            validate_one(day, raw_workout, workout_type, day_key=day)

        for day, raw_workout in normalized_days.items():
            if schedule and day not in {str(key).strip().lower() for key in schedule}:
                raise HTTPException(409, f"The saved {day} workout is not present in the weekly schedule.")
            if not schedule:
                validate_one(day, raw_workout, day_key=day)
        return

    # Older plan versions may contain one shared workout object rather than
    # day-specific workouts_by_day. Preserve compatibility only when every
    # scheduled training day uses that same workout type.
    legacy_workout = snapshot.get("workout")
    if isinstance(legacy_workout, dict):
        active_types = {
            str(kind).strip().lower()
            for kind in schedule.values()
            if str(kind).strip().lower() != "rest"
        }
        if len(active_types) > 1:
            raise HTTPException(
                409,
                "This legacy plan has multiple workout types but no individual prescriptions. Create a complete weekly proposal before approving it.",
            )
        expected_type = next(iter(active_types), None)
        validate_one("legacy", legacy_workout, expected_type)
        return

    active_days = [
        str(day).strip().lower()
        for day, kind in schedule.items()
        if str(kind).strip().lower() != "rest"
    ]
    if active_days:
        raise HTTPException(
            409,
            "This workout draft is missing its exercise prescriptions. Create a fresh proposal before approval.",
        )


def _owned_plan(sb, user_id: str, plan_id: str) -> dict:
    result = (
        sb.table("workout_plans")
        .select("*")
        .eq("id", plan_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not result.data:
        raise HTTPException(404, "Workout plan not found")
    return result.data[0]


@router.get("/active")
async def get_active_training_plan(current_user: dict = Depends(get_current_user)):
    sb = get_supabase()
    user_id = current_user["user_id"]
    result = (
        sb.table("workout_plans")
        .select("*")
        .eq("user_id", user_id)
        .eq("is_active", True)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if not result.data:
        return {"plan": None, "version": None}
    plan = result.data[0]
    version = None
    version_id = plan.get("current_version_id")
    if version_id:
        version_result = (
            sb.table("workout_plan_versions")
            .select("*")
            .eq("id", version_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        version = version_result.data[0] if version_result.data else None
    return {"plan": plan, "version": version}


@router.post("/drafts", status_code=201)
async def create_plan_draft(
    payload: PlanDraftRequest,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["user_id"]
    sb = get_supabase()
    equipment, injuries = _load_athlete_constraints(sb, user_id)

    active = (
        sb.table("workout_plans")
        .select("id, current_version_id, schedule, name, phase, weeks")
        .eq("user_id", user_id)
        .eq("is_active", True)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    active_plan = active.data[0] if active.data else None
    active_version_id = active_plan.get("current_version_id") if active_plan else None
    base_snapshot = None
    if active_version_id:
        version_result = (
            sb.table("workout_plan_versions")
            .select("id, status, snapshot")
            .eq("id", active_version_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not version_result.data or version_result.data[0].get("status") != "approved":
            raise HTTPException(409, "The active training plan has no valid approved version.")
        base_snapshot = version_result.data[0].get("snapshot") or {}

    snapshot = _validated_plan_snapshot(
        payload,
        equipment,
        injuries,
        base_snapshot=base_snapshot,
        base_schedule=active_plan.get("schedule") if active_plan else None,
    )
    if active_version_id:
        # The SQL RPC checks this under the per-user advisory lock. A concurrent
        # approval cannot be silently overwritten by a stale proposal.
        snapshot["_expected_base_version_id"] = active_version_id

    try:
        result = sb.rpc(
            "save_workout_plan_draft",
            {
                "p_user_id": user_id,
                "p_plan_id": None,
                "p_name": (
                    active_plan.get("name") if active_plan and payload.workout is not None
                    and not payload.schedule and not payload.workouts_by_day
                    else payload.name
                ),
                "p_phase": (
                    active_plan.get("phase") if active_plan and payload.workout is not None
                    and not payload.schedule and not payload.workouts_by_day
                    else payload.phase
                ),
                "p_weeks": (
                    active_plan.get("weeks") if active_plan and payload.workout is not None
                    and not payload.schedule and not payload.workouts_by_day
                    else payload.weeks
                ),
                "p_schedule": snapshot["schedule"],
                "p_snapshot": snapshot,
                "p_change_reason": payload.change_reason or "New Coach-generated workout",
            },
        ).execute()
    except Exception as exc:
        message = str(exc).upper()
        if "PLAN_DRAFT_STALE" in message:
            raise HTTPException(
                409,
                "The active plan changed while this proposal was being prepared. Refresh and try again.",
            ) from exc
        raise HTTPException(500, "Could not create the workout draft") from exc
    if not result.data:
        raise HTTPException(500, "Could not save the workout draft")

    saved = result.data[0]
    plan_result = (
        sb.table("workout_plans").select("*")
        .eq("id", saved["out_plan_id"]).eq("user_id", user_id).limit(1).execute()
    )
    version_result = (
        sb.table("workout_plan_versions").select("*")
        .eq("id", saved["out_version_id"]).eq("user_id", user_id).limit(1).execute()
    )
    if not version_result.data:
        raise HTTPException(500, "The draft was saved but could not be retrieved")
    version = _with_previous_snapshot(sb, user_id, version_result.data[0])
    version["change_reason"] = payload.change_reason or "New Coach-generated workout"

    return {
        "plan": plan_result.data[0] if plan_result.data else {"id": saved["out_plan_id"]},
        "version": version,
        "proposal": {
            "applied": False,
            "approval_state": "pending_athlete",
            "requires_approval": True,
            "previous_snapshot": version.get("previous_snapshot"),
            "proposed_snapshot": version.get("snapshot"),
            "change_reason": version.get("change_reason"),
            "evidence": payload.evidence,
        },
    }


@router.get("/{plan_id}/versions")
async def list_training_plan_versions(
    plan_id: str,
    limit: int = 20,
    current_user: dict = Depends(get_current_user),
):
    if limit < 1 or limit > 50:
        raise HTTPException(422, "Version history limit must be between 1 and 50")
    sb = get_supabase()
    user_id = current_user["user_id"]
    _owned_plan(sb, user_id, plan_id)
    result = (
        sb.table("workout_plan_versions")
        .select("id, plan_id, version_number, status, snapshot, base_version_id, change_reason, approved_by, approved_at, created_at")
        .eq("plan_id", plan_id)
        .eq("user_id", user_id)
        .order("version_number", desc=True)
        .limit(limit)
        .execute()
    )
    return {"versions": result.data or []}


@router.patch("/{plan_id}/versions/{version_id}")
async def update_plan_draft(
    plan_id: str,
    version_id: str,
    payload: PlanDraftRequest,
    current_user: dict = Depends(get_current_user),
):
    sb = get_supabase()
    user_id = current_user["user_id"]
    plan = _owned_plan(sb, user_id, plan_id)
    current = (
        sb.table("workout_plan_versions").select("*")
        .eq("id", version_id).eq("plan_id", plan_id)
        .eq("user_id", user_id).limit(1).execute()
    )
    if not current.data:
        raise HTTPException(404, "Workout plan draft not found")
    draft = current.data[0]
    if draft.get("status") != "draft":
        raise HTTPException(409, "Only a draft plan version can be edited")
    if draft.get("base_version_id") != plan.get("current_version_id"):
        raise HTTPException(409, "This draft is based on an older plan version. Create a fresh proposal.")

    equipment, injuries = _load_athlete_constraints(sb, user_id)
    snapshot = _validated_plan_snapshot(
        payload,
        equipment,
        injuries,
        base_snapshot=draft.get("snapshot") or {},
        base_schedule=plan.get("schedule") or {},
    )
    updated = (
        sb.table("workout_plan_versions")
        .update({
            "snapshot": snapshot,
            "change_reason": payload.change_reason or draft.get("change_reason"),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
        .eq("id", version_id).eq("plan_id", plan_id)
        .eq("user_id", user_id).eq("status", "draft")
        .select("*").execute()
    )
    if not updated.data:
        raise HTTPException(409, "The workout draft changed before it could be saved")
    version = _with_previous_snapshot(sb, user_id, updated.data[0])
    return {
        **version,
        "applied": False,
        "approval_state": "pending_athlete",
        "requires_approval": True,
        "evidence": payload.evidence,
    }


@router.post("/{plan_id}/versions/{version_id}/approve")
async def approve_plan_version(
    plan_id: str,
    version_id: str,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["user_id"]
    sb = get_supabase()

    # A draft can become stale not only when another plan version is approved,
    # but also when equipment or injury restrictions change after the draft
    # was created. Re-read the user-owned draft and current profile constraints
    # immediately before the transactional approval RPC.
    _owned_plan(sb, user_id, plan_id)
    version_result = (
        sb.table("workout_plan_versions")
        .select("id, status, snapshot")
        .eq("id", version_id)
        .eq("plan_id", plan_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not version_result.data:
        raise HTTPException(404, "Workout plan draft not found")
    version = version_result.data[0]
    if version.get("status") == "draft":
        equipment, injuries = _load_athlete_constraints(sb, user_id)
        _revalidate_saved_plan_constraints(
            version.get("snapshot") or {},
            equipment,
            injuries,
        )
    elif version.get("status") != "approved":
        raise HTTPException(409, "Only a current draft can be approved.")

    try:
        result = sb.rpc(
            "approve_workout_plan_version",
            {"p_user_id": user_id, "p_plan_id": plan_id, "p_version_id": version_id},
        ).execute()
    except Exception as exc:
        message = str(exc).upper()
        if "PLAN_NOT_FOUND" in message or "PLAN_VERSION_NOT_FOUND" in message:
            raise HTTPException(404, "Workout plan or draft not found") from exc
        if "PLAN_DRAFT_STALE" in message:
            raise HTTPException(409, "This proposal is based on an older plan version. Refresh and create a new proposal.") from exc
        raise HTTPException(409, "The workout plan could not be approved") from exc
    if not result.data:
        raise HTTPException(409, "The workout plan could not be approved")
    return {
        **result.data[0],
        "applied": True,
        "approval_state": "approved",
        "requires_approval": False,
    }


@router.post("/{plan_id}/versions/{version_id}/reject")
async def reject_plan_version(
    plan_id: str,
    version_id: str,
    current_user: dict = Depends(get_current_user),
):
    sb = get_supabase()
    user_id = current_user["user_id"]
    _owned_plan(sb, user_id, plan_id)
    result = (
        sb.table("workout_plan_versions")
        .update({"status": "rejected", "updated_at": datetime.now(timezone.utc).isoformat()})
        .eq("id", version_id)
        .eq("plan_id", plan_id)
        .eq("user_id", user_id)
        .eq("status", "draft")
        .select("*")
        .execute()
    )
    if not result.data:
        raise HTTPException(404, "Editable workout draft not found")
    return {
        **result.data[0],
        "applied": False,
        "approval_state": "rejected",
        "requires_approval": False,
    }


@router.post("/{plan_id}/versions/{version_id}/rollback")
async def rollback_plan_version(
    plan_id: str,
    version_id: str,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["user_id"]
    try:
        result = get_supabase().rpc(
            "rollback_workout_plan_version",
            {
                "p_user_id": user_id,
                "p_plan_id": plan_id,
                "p_source_version_id": version_id,
                "p_reason": "Athlete restored a previous approved workout plan",
            },
        ).execute()
    except Exception as exc:
        message = str(exc).upper()
        if "PLAN_NOT_FOUND" in message or "PLAN_VERSION_NOT_FOUND" in message:
            raise HTTPException(404, "Workout plan or version not found") from exc
        raise HTTPException(409, "The previous workout plan could not be restored") from exc
    if not result.data:
        raise HTTPException(409, "The previous workout plan could not be restored")
    return {
        **result.data[0],
        "applied": True,
        "approval_state": "approved",
        "requires_approval": False,
        "rollback": True,
    }
