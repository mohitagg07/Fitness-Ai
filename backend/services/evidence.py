"""Typed, source-linked evidence contracts for athlete context and decisions."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


EvidenceOrigin = Literal[
    "measured",
    "athlete_reported",
    "inferred",
    "externally_sourced",
    "estimated",
    "unavailable",
]
EvidenceAvailability = Literal["available", "stale", "missing", "error"]


class EvidenceRecord(BaseModel):
    """One inspectable fact used by an athlete-facing decision."""

    model_config = ConfigDict(frozen=True)

    key: str = Field(min_length=1, max_length=96)
    source_type: str = Field(min_length=1, max_length=64)
    source_record_id: str | None = None
    observed_at_utc: datetime | None = None
    athlete_local_date: date | None = None
    value: Any = None
    unit: str | None = None
    method: str | None = None
    model_version: str | None = None
    lookback_start_utc: datetime | None = None
    lookback_end_utc: datetime | None = None
    origin: EvidenceOrigin
    availability: EvidenceAvailability
    quality: dict[str, Any] = Field(default_factory=dict)

    @field_validator(
        "observed_at_utc",
        "lookback_start_utc",
        "lookback_end_utc",
    )
    @classmethod
    def timestamps_must_be_timezone_aware(cls, value: datetime | None):
        if value is not None and (
            value.tzinfo is None or value.utcoffset() is None
        ):
            raise ValueError("Evidence timestamps must be timezone-aware")
        return value

    @field_validator("source_record_id")
    @classmethod
    def normalize_source_record_id(cls, value: str | None):
        if value is not None and not value.strip():
            return None
        return value


_PROFILE_EVIDENCE_FIELDS: tuple[tuple[str, str | None], ...] = (
    ("weight_kg", "kg"),
    ("height_cm", "cm"),
    ("age", "years"),
    ("gender", None),
)


def profile_evidence_records(profile: dict[str, Any] | None) -> list[EvidenceRecord]:
    """Represent profile inputs honestly without inventing measurement dates."""
    values = profile or {}
    profile_id = values.get("id")
    source_record_id = str(profile_id) if profile_id is not None else None
    records: list[EvidenceRecord] = []

    for key, unit in _PROFILE_EVIDENCE_FIELDS:
        value = values.get(key)
        available = value is not None
        records.append(
            EvidenceRecord(
                key=key,
                source_type="profiles",
                source_record_id=source_record_id,
                value=value,
                unit=unit,
                method="athlete-entered profile value; observation timestamp not stored",
                origin="athlete_reported" if available else "unavailable",
                availability="available" if available else "missing",
                quality={
                    "measurement_date_recorded": False,
                    "source_field": key,
                },
            )
        )

    return records
