from schemas.models import EvidenceSignal
from agents.decision_engine import compute_signal_alignment_pct


def test_signal_alignment_is_weighted_share_not_unweighted_count():
    signals = [
        EvidenceSignal(label="Recovery", value="good", favorable=True, weight=3),
        EvidenceSignal(label="Sleep", value="short", favorable=False, weight=1),
        EvidenceSignal(label="Protein", value="on track", favorable=True, weight=1),
    ]
    assert compute_signal_alignment_pct(signals) == 80


def test_signal_alignment_ignores_non_positive_weights_and_handles_no_evidence():
    signals = [
        EvidenceSignal(label="Missing", value="unknown", favorable=False, weight=0),
        EvidenceSignal(label="Invalid weight", value="unknown", favorable=True, weight=-2),
    ]
    assert compute_signal_alignment_pct(signals) == 0
    assert compute_signal_alignment_pct([]) == 0


def test_decision_center_recovery_action_precedence():
    from agents.decision_engine import _decision_label_for_recovery
    from types import SimpleNamespace

    workout = SimpleNamespace(recommended_type="push")
    cases = [
        ("pain_review", 90, "Pain Review"),
        ("check_in", 25, "Recovery check-in needed"),
        ("rest", 90, "Rest Day"),
        ("replace_with_light", 90, "Light / Active Recovery"),
        ("deload", 90, "Deload Review"),
        ("proceed", 90, "Push Day"),
    ]
    for action, coverage, expected in cases:
        recovery = SimpleNamespace(action=action)
        assert _decision_label_for_recovery(recovery, workout, coverage) == expected


def test_pain_review_overrides_low_data_coverage():
    from agents.decision_engine import _decision_label_for_recovery
    from types import SimpleNamespace

    assert _decision_label_for_recovery(
        SimpleNamespace(action="pain_review"),
        SimpleNamespace(recommended_type="push"),
        10,
    ) == "Pain Review"
