from datetime import date
from types import SimpleNamespace

from services import decision_run_store
from services.evidence import EvidenceRecord


def _state():
    evidence = EvidenceRecord(
        key="weight_kg",
        source_type="profiles",
        source_record_id="profile-1",
        value=72,
        unit="kg",
        method="athlete-entered profile value",
        origin="athlete_reported",
        availability="available",
    )
    context = SimpleNamespace(
        profile={"id": "profile-1", "updated_at": "2026-12-01T10:00:00+00:00"},
        agent_state={"workout_streak": 3},
        profile_measurement_quality={
            "missing_measurements": ["height_cm"],
            "nutrition_target_confidence": "estimated",
        },
        profile_evidence=[evidence],
    )
    return {
        "user_id": "athlete-1",
        "timezone_name": "Asia/Kolkata",
        "target_date": date(2026, 12, 1),
        "athlete_context": context,
        "goal": "maintain",
        "training_day": True,
        "training_time": {"label": "Evening"},
        "targets": {"calories": 2400, "protein_g": 140},
        "consumed": {"calories": 500, "protein_g": 35, "water_ml": 400},
        "nutrition_decision": SimpleNamespace(message="Eat a protein-rich meal", suggested_meal=None),
        "workout_decision": SimpleNamespace(
            recommended_type="push", rescheduled=False, message="Push workout"
        ),
        "recovery_decision": SimpleNamespace(
            action="pain_review", recovery_score=40, score_pct=40,
            message="Pause the painful movement", data_completeness_pct=50,
        ),
        "progress_decision": SimpleNamespace(
            stalled=False, suggested_calorie_adjustment=0, message="Stable"
        ),
        "patterns": [],
        "proactive_brief": {"coach_message": "Pause"},
        "consistency": SimpleNamespace(status="scored", score=80, headline="Good"),
    }


def test_decision_run_record_is_deterministic_and_source_linked():
    first = decision_run_store.build_decision_run_record(_state())
    second = decision_run_store.build_decision_run_record(_state())

    assert first["id"] == second["id"]
    assert first["idempotency_key"] == second["idempotency_key"]
    assert first["local_date"] == "2026-12-01"
    assert first["timezone_name"] == "Asia/Kolkata"
    assert first["status"] == "proposed"
    assert first["missing_inputs"] == ["height_cm"]
    assert first["evidence"][0]["source_record_id"] == "profile-1"
    assert first["source_refs"][0]["source_type"] == "profiles"
    assert first["policy_events"][0]["rule_id"] == "pain_review_pause"


def test_decision_run_upsert_is_best_effort_and_uses_idempotency_key(monkeypatch):
    captured = {}

    class Query:
        def upsert(self, row, on_conflict):
            captured["row"] = row
            captured["on_conflict"] = on_conflict
            return self
        def execute(self):
            return SimpleNamespace(data=[captured["row"]])

    class Supabase:
        def table(self, name):
            assert name == "decision_runs"
            return Query()

    monkeypatch.setattr(decision_run_store, "get_supabase", lambda: Supabase())
    result = decision_run_store.persist_decision_run(_state())

    assert result["persisted"] is True
    assert result["id"] == captured["row"]["id"]
    assert captured["on_conflict"] == "user_id,idempotency_key"
    assert captured["row"]["status"] == "proposed"


def test_decision_run_persistence_failure_does_not_break_mission(monkeypatch):
    def unavailable():
        raise RuntimeError("relation decision_runs does not exist")
    monkeypatch.setattr(decision_run_store, "get_supabase", unavailable)

    result = decision_run_store.persist_decision_run(_state())

    assert result["persisted"] is False
    assert result["persistence_error"] == "migration_required"
    assert result["id"] == decision_run_store.build_decision_run_record(_state())["id"]
