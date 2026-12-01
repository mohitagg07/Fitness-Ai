"""Versioned, request-scoped Athlete Context shared across coaching surfaces.

The snapshot reuses existing source-of-truth profile and agent-state records.
It does not copy data into a second database or mutate training plans.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

from pydantic import BaseModel, ConfigDict

from db.supabase_client import get_full_user_context
from services.athlete_data_quality import nutrition_measurement_confidence
from services.evidence import EvidenceRecord, profile_evidence_records
from services.timezone import local_now, resolve_timezone_name


class AthleteContextSnapshot(BaseModel):
    """Context bundle for one authenticated athlete and one request."""

    model_config = ConfigDict(frozen=True)

    schema_version: str = "1.0"
    user_id: str
    generated_at_utc: datetime
    timezone_name: str
    local_datetime: datetime
    local_date: date
    profile: dict[str, Any]
    agent_state: dict[str, Any]
    profile_measurement_quality: dict[str, Any]
    profile_evidence: list[EvidenceRecord]
    source_status: dict[str, str]


def build_athlete_context(
    user_id: str,
    timezone_name: str | None = "UTC",
    instant: datetime | None = None,
) -> AthleteContextSnapshot:
    """Build a consistent profile/state/time snapshot for a single athlete."""
    profile, agent_state = get_full_user_context(user_id)
    profile = profile or {}
    agent_state = agent_state or {}
    resolved_timezone = resolve_timezone_name(timezone_name)
    captured_at_utc = instant or datetime.now(timezone.utc)
    if captured_at_utc.tzinfo is None:
        captured_at_utc = captured_at_utc.replace(tzinfo=timezone.utc)
    else:
        captured_at_utc = captured_at_utc.astimezone(timezone.utc)
    local_datetime = local_now(resolved_timezone, captured_at_utc)

    timezone_status = (
        "request" if timezone_name and resolved_timezone == timezone_name
        else "invalid_fallback" if timezone_name
        else "utc_fallback"
    )

    return AthleteContextSnapshot(
        user_id=user_id,
        generated_at_utc=captured_at_utc,
        timezone_name=resolved_timezone,
        local_datetime=local_datetime,
        local_date=local_datetime.date(),
        profile=profile,
        agent_state=agent_state,
        profile_measurement_quality=nutrition_measurement_confidence(profile),
        profile_evidence=profile_evidence_records(profile),
        source_status={
            "profile": "available" if profile else "missing",
            "agent_state": "available" if agent_state else "missing",
            "timezone": timezone_status,
        },
    )
