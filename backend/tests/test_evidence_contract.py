from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from services.evidence import EvidenceRecord, profile_evidence_records


def test_evidence_requires_timezone_aware_timestamps():
    with pytest.raises(ValidationError):
        EvidenceRecord(
            key="sleep",
            source_type="recovery_check_ins",
            value=7.5,
            unit="hours",
            origin="athlete_reported",
            availability="available",
            observed_at_utc=datetime(2026, 12, 1, 8, 0),
        )


def test_evidence_accepts_utc_timestamps_and_is_frozen():
    record = EvidenceRecord(
        key="sleep",
        source_type="recovery_check_ins",
        value=7.5,
        unit="hours",
        origin="athlete_reported",
        availability="available",
        observed_at_utc=datetime(2026, 12, 1, 8, 0, tzinfo=timezone.utc),
    )

    assert record.observed_at_utc.utcoffset().total_seconds() == 0
    with pytest.raises(ValidationError):
        record.key = "changed"


def test_missing_profile_value_is_not_encoded_as_zero_or_normal():
    records = {item.key: item for item in profile_evidence_records({"weight_kg": 70})}

    assert records["height_cm"].value is None
    assert records["height_cm"].origin == "unavailable"
    assert records["height_cm"].availability == "missing"
