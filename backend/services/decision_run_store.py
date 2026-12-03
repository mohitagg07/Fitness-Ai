"""Idempotent persistence for canonical Daily Mission decision runs.

Persistence is best-effort until MIGRATION_v21_decision_runs.sql is applied.
Apply MIGRATION_v23_secure_decision_run_writes.sql after v21/v22 so authenticated
clients can read their own records but cannot forge decision payloads, evidence
or lifecycle status. Backend writes use the service-role client.
The stable run UUID is still returned if the table is not yet available, so
the existing Home experience does not depend on migration rollout timing.
"""
from __future__ import annotations

import hashlib
import json
import logging
from datetime import date, datetime, timezone
from enum import Enum
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from db.supabase_client import get_supabase

logger = logging.getLogger(__name__)


def _value(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _jsonable(value: Any) -> Any:
    """Convert typed values into JSON-safe primitives without losing provenance."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="json")
    if isinstance(value, dict):
        return {str(key): _jsonable(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(item) for item in value]
    if hasattr(value, "__dict__"):
        return {
            key: _jsonable(item)
            for key, item in vars(value).items()
            if not key.startswith("_")
        }
    return str(value)


def build_public_decision_context(record: dict[str, Any], persisted: bool | None = None) -> dict[str, Any]:
    """Project a saved or in-memory mission run into the Home/Coach contract."""
    payload = record.get("decision_payload") or {}
    return {
        # Original fields stay available to older Coach consumers.
        "decision_run_id": record.get("id"),
        "run_id": record.get("id"),
        "graph_version": record.get("graph_version"),
        "local_date": record.get("local_date"),
        "timezone_name": record.get("timezone_name"),
        "status": record.get("status"),
        "persisted": persisted,
        "workout": payload.get("workout") or {},
        "recovery": payload.get("recovery") or {},
        "nutrition": {
            **(payload.get("nutrition") or {}),
            **(payload.get("nutrition_context") or {}),
        },
        "targets": payload.get("targets") or {},
        "consumed": payload.get("consumed") or {},
        "training": payload.get("training") or payload.get("workout") or {},
        "progress": payload.get("progress") or {},
        "evidence": record.get("evidence") or [],
        "missing_inputs": record.get("missing_inputs") or [],
        "uncertainty": payload.get("uncertainty") or [],
        "policy_events": record.get("policy_events") or [],
        "source_refs": record.get("source_refs") or [],
    }


def _evidence(key: str, label: str, source_type: str, value: Any,
              availability: str, origin: str, method: str,
              unit: str | None = None, quality: dict[str, Any] | None = None) -> dict[str, Any]:
    """Build a source-labelled fact without implying an unavailable record ID."""
    return {
        "key": key, "label": label, "source_type": source_type,
        "source_record_id": None, "value": _jsonable(value), "unit": unit,
        "method": method, "origin": origin, "availability": availability,
        "quality": quality or {},
    }


def _stable_facts(state: dict[str, Any]) -> dict[str, Any]:
    """Inputs that define the same decision run; excludes prose and wall-clock time."""
    context = state["athlete_context"]
    profile = context.profile or {}
    agent_state = context.agent_state or {}
    workout = state["workout_decision"]
    recovery = state["recovery_decision"]
    progress = state["progress_decision"]

    return {
        "graph_version": "1.0",
        "user_id": state["user_id"],
        "local_date": state["target_date"].isoformat(),
        "timezone_name": state["timezone_name"],
        "profile": {
            key: profile.get(key)
            for key in (
                "id", "updated_at", "weight_kg", "height_cm", "age", "gender",
                "goal", "food_preference", "workout_time_preference",
            )
        },
        "agent_state": {
            key: agent_state.get(key)
            for key in ("cns_fatigue_score", "workout_streak", "protein_streak")
        },
        "measurement_quality": context.profile_measurement_quality,
        "training_day": state["training_day"],
        "targets": state["targets"],
        "consumed": state["consumed"],
        "workout": {
            "recommended_type": _value(workout, "recommended_type"),
            "rescheduled": _value(workout, "rescheduled"),
        },
        "recovery": {
            "action": _value(recovery, "action"),
            "recovery_score": _value(recovery, "recovery_score"),
            "score_pct": _value(recovery, "score_pct"),
        },
        "progress": {
            "stalled": _value(progress, "stalled"),
            "calorie_adjustment": _value(progress, "suggested_calorie_adjustment"),
        },
        "patterns": [
            {
                "category": _value(item, "category"),
                "severity": _value(item, "severity"),
                "title": _value(item, "title"),
            }
            for item in (state.get("patterns") or [])
        ],
    }


def build_decision_run_record(state: dict[str, Any]) -> dict[str, Any]:
    """Build a stable, source-linked record for one canonical Mission run."""
    facts = _stable_facts(state)
    canonical = json.dumps(facts, sort_keys=True, separators=(",", ":"), default=str)
    fingerprint = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    idempotency_key = (
        f"daily_mission:{state['target_date'].isoformat()}:{fingerprint}"
    )
    run_id = str(uuid5(
        NAMESPACE_URL,
        f"vyrn:decision-run:{state['user_id']}:{idempotency_key}",
    ))

    context = state["athlete_context"]
    quality = context.profile_measurement_quality or {}
    evidence_records = [
        _jsonable(item) for item in (context.profile_evidence or [])
    ]

    recovery = state["recovery_decision"]
    workout = state["workout_decision"]
    nutrition = state["nutrition_decision"]
    progress = state["progress_decision"]
    consumed = state.get("consumed") or {}
    targets = state.get("targets") or {}
    quality = context.profile_measurement_quality or {}
    entries_count = consumed.get("entries_count")
    recovery_missing = list(_value(recovery, "missing_signals", []) or [])
    recovery_available = list(_value(recovery, "available_signals", []) or [])
    recovery_completeness = _value(recovery, "data_completeness_pct")
    recovery_score_pct = _value(recovery, "score_pct")
    workout_type = _value(workout, "recommended_type")
    nutrition_logged = entries_count > 0 if isinstance(entries_count, int) else None

    evidence_records.extend([
        _evidence(
            "scheduled_training", "Today's scheduled training", "workout_plans",
            workout_type, "available" if workout_type else "missing", "inferred",
            "The deterministic workout agent checked the active plan against the athlete-local schedule.",
            quality={"training_day": bool(state.get("training_day")), "rescheduled": bool(_value(workout, "rescheduled", False))},
        ),
        _evidence(
            "recovery_readiness", "Recovery readiness", "recovery_agent",
            {"score_pct": recovery_score_pct, "action": _value(recovery, "action")},
            "available" if recovery_score_pct is not None else "missing", "inferred",
            "Deterministic recovery policy over reported check-ins, recent training load, nutrition and session feedback.",
            unit="percent",
            quality={"data_completeness_pct": recovery_completeness,
                     "available_signals": recovery_available, "missing_signals": recovery_missing},
        ),
        _evidence(
            "nutrition_intake", "Today's logged nutrition", "nutrition_logs",
            {"calories": consumed.get("calories"), "protein_g": consumed.get("protein_g"),
             "water_ml": consumed.get("water_ml"), "entries_count": entries_count},
            "available" if nutrition_logged is True else "missing" if nutrition_logged is False else "error",
            "athlete_reported", "Sum of food and water entries recorded for the athlete-local date.",
            quality={"entries_count": entries_count},
        ),
        _evidence(
            "nutrition_targets", "Daily nutrition targets", "profile_and_nutrition_model",
            targets, "available",
            "inferred" if not quality.get("missing_measurements") else "estimated",
            "Targets calculated from the saved profile; missing measurements use documented estimates.",
            quality={"target_confidence": quality.get("nutrition_target_confidence"),
                     "missing_measurements": list(quality.get("missing_measurements") or [])},
        ),
        _evidence(
            "progress_trend", "Progress trend", "progress_agent",
            {"stalled": _value(progress, "stalled"), "message": _value(progress, "message")},
            "available", "inferred",
            "Deterministic progress output derived from available training and progress history.",
        ),
    ])

    missing_inputs = list(quality.get("missing_measurements") or [])
    missing_inputs.extend(f"recovery.{name}" for name in recovery_missing)
    if nutrition_logged is False:
        missing_inputs.append("nutrition_logs")
    if not workout_type:
        missing_inputs.append("active_workout_plan")
    missing_inputs = list(dict.fromkeys(missing_inputs))

    uncertainty = []
    if quality.get("missing_measurements"):
        uncertainty.append(
            "Nutrition targets are estimated because these profile measurements are missing: "
            + ", ".join(str(item).replace("_", " ") for item in quality["missing_measurements"])
            + "."
        )
    if recovery_score_pct is None:
        uncertainty.append("Recovery readiness is unavailable because fewer than 60% of its weighted inputs were observed.")
    elif recovery_missing:
        uncertainty.append(
            f"Recovery readiness uses {recovery_completeness}% of weighted inputs; missing: "
            + ", ".join(recovery_missing)
            + "."
        )
    if nutrition_logged is False:
        uncertainty.append("No nutrition entries are logged for today, so intake totals do not describe actual consumption.")
    if not workout_type:
        uncertainty.append("No active workout prescription was available for today's schedule.")
    if nutrition_logged is None:
        uncertainty.append("Nutrition entry coverage could not be confirmed for this run.")
    uncertainty.append("This evidence summary is not a calibrated probability that the recommendation is correct.")

    source_refs = [
        {
            "source_type": item.get("source_type"),
            "source_record_id": item.get("source_record_id"),
            "key": item.get("key"),
        }
        for item in evidence_records
    ]

    policy_events = []
    if _value(recovery, "action") == "pain_review":
        policy_events.append({
            "rule_id": "pain_review_pause",
            "severity": "high",
            "trigger": "recovery.action == pain_review",
            "effect": "proactive_brief_override",
        })

    nutrition = state["nutrition_decision"]
    workout = state["workout_decision"]
    progress = state["progress_decision"]
    decision_payload = {
        "goal": _jsonable(state["goal"]),
        "training_day": state["training_day"],
        "training_time": _jsonable(state["training_time"]),
        "targets": _jsonable(state["targets"]),
        "consumed": _jsonable(state["consumed"]),
        "nutrition": {
            "message": _value(nutrition, "message"),
            "suggested_meal": _jsonable(_value(nutrition, "suggested_meal")),
        },
        "nutrition_context": {
            "logged": nutrition_logged, "entries_count": entries_count,
            "consumed": _jsonable(consumed), "targets": _jsonable(targets),
            "target_source": quality.get("nutrition_target_source"),
            "target_confidence": quality.get("nutrition_target_confidence"),
        },
        "training": {
            "training_day": bool(state.get("training_day")),
            "recommended_type": workout_type,
            "rescheduled": bool(_value(workout, "rescheduled", False)),
            "message": _value(workout, "message"),
            "training_time": _jsonable(state.get("training_time")),
        },
        "workout": {
            "recommended_type": workout_type,
            "rescheduled": bool(_value(workout, "rescheduled", False)),
            "message": _value(workout, "message"),
        },
        "recovery": {
            "action": _value(recovery, "action"),
            "message": _value(recovery, "message"),
            "recovery_score": _value(recovery, "recovery_score"),
            "score_pct": recovery_score_pct,
            "data_completeness_pct": recovery_completeness,
            "available_signals": recovery_available,
            "missing_signals": recovery_missing,
        },
        "progress": {
            "stalled": _value(progress, "stalled"),
            "calorie_adjustment": _value(progress, "suggested_calorie_adjustment"),
            "message": _value(progress, "message"),
        },
        "uncertainty": uncertainty,
        "patterns": _jsonable(state.get("patterns") or []),
        "proactive_brief": _jsonable(state.get("proactive_brief")),
        "consistency": _jsonable(state.get("consistency")),
    }

    # Safety is captured as an event, not hidden inside a confidence percentage.
    return {
        "id": run_id,
        "user_id": state["user_id"],
        "run_type": "daily_mission",
        "local_date": state["target_date"].isoformat(),
        "timezone_name": state["timezone_name"],
        "idempotency_key": idempotency_key,
        "graph_version": "1.0",
        "status": "proposed",
        "decision_payload": decision_payload,
        "evidence": evidence_records,
        "missing_inputs": missing_inputs,
        "policy_events": policy_events,
        "source_refs": source_refs,
    }


def persist_decision_run(state: dict[str, Any]) -> dict[str, Any]:
    """Upsert a run by user/idempotency key; never make Mission depend on v21."""
    row = build_decision_run_record(state)
    row["updated_at"] = datetime.now(timezone.utc).isoformat()
    public = {
        "id": row["id"],
        "idempotency_key": row["idempotency_key"],
        "graph_version": row["graph_version"],
        "status": row["status"],
        "persisted": False,
    }
    public["context"] = build_public_decision_context(row, persisted=False)
    try:
        (
            get_supabase().table("decision_runs")
            .upsert(row, on_conflict="user_id,idempotency_key")
            .execute()
        )
        public["persisted"] = True
        public["context"] = build_public_decision_context(row, persisted=True)
        return public
    except Exception as exc:
        message = str(exc).lower()
        schema_unavailable = (
            getattr(exc, "code", None) in {"42P01", "PGRST205", "PGRST204"}
            or (
                "decision_runs" in message
                and ("does not exist" in message or "not found" in message)
            )
            or "schema cache" in message
        )
        public["persistence_error"] = (
            "migration_required" if schema_unavailable else "temporarily_unavailable"
        )
        logger.warning(
            "Decision run persistence unavailable for user %s (%s)",
            state["user_id"],
            public["persistence_error"],
        )
        return public


def get_latest_decision_run(
    user_id: str,
    target_date: date | None = None,
) -> dict[str, Any] | None:
    """Read the latest saved run for an athlete; schema lag is non-fatal."""
    try:
        query = (
            get_supabase().table("decision_runs")
            .select(
                "id, run_type, local_date, timezone_name, graph_version, status, "
                "decision_payload, evidence, missing_inputs, policy_events, "
                "source_refs, created_at, updated_at"
            )
            .eq("user_id", user_id)
        )
        if target_date is not None:
            query = query.eq("local_date", target_date.isoformat())
        result = query.order("updated_at", desc=True).limit(1).execute()
        return (result.data or [None])[0]
    except Exception as exc:
        logger.info("Decision run read unavailable for user %s: %s", user_id, exc)
        return None
