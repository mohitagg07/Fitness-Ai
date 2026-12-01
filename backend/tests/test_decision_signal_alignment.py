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
