from datetime import date, datetime, timezone

from services import athlete_context


def test_context_snapshot_uses_one_athlete_local_clock_and_existing_source_records(monkeypatch):
    profile = {
        "weight_kg": 72,
        "height_cm": 175,
        "age": 24,
        "gender": "male",
    }
    state = {"workout_streak": 4}
    monkeypatch.setattr(
        athlete_context, "get_full_user_context", lambda _user_id: (profile, state)
    )
    instant = datetime(2026, 11, 30, 19, 0, tzinfo=timezone.utc)

    context = athlete_context.build_athlete_context("athlete-1", "Asia/Kolkata", instant)

    assert context.schema_version == "1.0"
    assert context.user_id == "athlete-1"
    assert context.timezone_name == "Asia/Kolkata"
    assert context.local_date == date(2026, 12, 1)
    assert context.local_datetime.isoformat() == "2026-12-01T00:30:00+05:30"
    assert context.generated_at_utc == instant
    assert context.local_datetime.astimezone(timezone.utc) == context.generated_at_utc
    assert context.profile == profile
    assert context.agent_state == state
    assert context.profile_measurement_quality["nutrition_target_confidence"] == "personalized"
    assert context.source_status == {
        "profile": "available", "agent_state": "available", "timezone": "request"
    }


def test_context_snapshot_marks_missing_measurements_and_invalid_timezone(monkeypatch):
    monkeypatch.setattr(
        athlete_context, "get_full_user_context", lambda _user_id: ({"weight_kg": 70}, {})
    )
    context = athlete_context.build_athlete_context(
        "athlete-2",
        "not/a-timezone",
        datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc),
    )
    assert context.timezone_name == "UTC"
    assert context.local_date == date(2026, 12, 1)
    assert context.profile_measurement_quality["nutrition_target_confidence"] == "estimated"
    assert context.profile_measurement_quality["missing_measurements"] == [
        "height_cm", "age", "gender"
    ]
    assert context.source_status["agent_state"] == "missing"
    assert context.source_status["timezone"] == "invalid_fallback"


def test_profile_evidence_keeps_user_input_and_missing_measurements_distinct(monkeypatch):
    monkeypatch.setattr(
        athlete_context,
        "get_full_user_context",
        lambda _user_id: (
            {"id": "profile-1", "weight_kg": 72, "height_cm": None, "age": 24, "gender": "male"},
            {},
        ),
    )

    snapshot = athlete_context.build_athlete_context("athlete-3", "Asia/Kolkata")
    evidence = {item.key: item for item in snapshot.profile_evidence}

    assert evidence["weight_kg"].source_type == "profiles"
    assert evidence["weight_kg"].source_record_id == "profile-1"
    assert evidence["weight_kg"].value == 72
    assert evidence["weight_kg"].unit == "kg"
    assert evidence["weight_kg"].origin == "athlete_reported"
    assert evidence["weight_kg"].availability == "available"
    assert evidence["weight_kg"].observed_at_utc is None
    assert evidence["weight_kg"].quality["measurement_date_recorded"] is False
    assert evidence["height_cm"].origin == "unavailable"
    assert evidence["height_cm"].availability == "missing"
    assert evidence["height_cm"].value is None
