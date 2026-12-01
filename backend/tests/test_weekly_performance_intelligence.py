from datetime import date

from agents.weekly_review_agent import (
    _best_sets_by_rep_band,
    _build_performance_summary,
    _rep_band,
)


def test_rep_bands_are_explicit_and_bounded():
    assert _rep_band(5) == "4–6 reps"
    assert _rep_band(8) == "7–9 reps"
    assert _rep_band(0) is None


def test_strength_comparison_never_compares_different_rep_bands():
    previous = [{"exercise_name": "Bench Press", "weight_kg": 80, "reps": 5}]
    current = [{"exercise_name": "Bench Press", "weight_kg": 90, "reps": 8}]

    result = _build_performance_summary(
        current, previous,
        date(2026, 11, 30), date(2026, 12, 6),
        date(2026, 11, 23), date(2026, 11, 29),
    )

    assert result["comparable_strength_trends"] == []
    assert result["comparable_exercise_bands"] == 0


def test_strength_comparison_reports_same_rep_band_and_volume_rpe_coverage():
    previous = [
        {"exercise_name": "Bench Press", "weight_kg": 80, "reps": 5, "rpe": 8},
        {"exercise_name": "Bench Press", "weight_kg": 20, "reps": 10, "is_warmup": True, "rpe": 5},
    ]
    current = [
        {"exercise_name": "Bench Press", "weight_kg": 82.5, "reps": 6, "rpe": 8},
        {"exercise_name": "Row", "weight_kg": 50, "reps": 8, "rpe": 7},
    ]

    result = _build_performance_summary(
        current, previous,
        date(2026, 11, 30), date(2026, 12, 6),
        date(2026, 11, 23), date(2026, 11, 29),
    )

    assert result["working_sets"] == 2
    assert result["working_volume_kg_reps"] == 895.0  # 82.5*6 + 50*8
    assert result["average_rpe"] == 7.5
    assert result["rpe_sets"] == 2
    assert result["previous_working_sets"] == 1
    assert result["comparable_strength_trends"][0]["direction"] == "improved"
    assert result["comparable_strength_trends"][0]["delta_kg"] == 2.5


def test_best_sets_by_rep_band_ignores_warmups_and_invalid_values():
    rows = [
        {"exercise_name": "Squat", "weight_kg": 100, "reps": 5},
        {"exercise_name": "Squat", "weight_kg": 110, "reps": 5, "is_warmup": True},
        {"exercise_name": "Squat", "weight_kg": -10, "reps": 5},
        {"exercise_name": "Squat", "weight_kg": 60, "reps": 8},
    ]

    result = _best_sets_by_rep_band(rows)

    assert result[("squat", "4–6 reps")]["weight_kg"] == 100
    assert result[("squat", "7–9 reps")]["weight_kg"] == 60
