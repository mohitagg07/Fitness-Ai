import pytest

from services.pose_analysis import calculate_angle, count_reps


def test_calculate_angle_returns_right_angle():
    assert calculate_angle((1, 0), (0, 0), (0, 1)) == pytest.approx(90.0)


def test_calculate_angle_rejects_coincident_landmarks():
    with pytest.raises(ValueError):
        calculate_angle((0, 0), (0, 0), (1, 1))


def test_rep_counter_requires_complete_top_bottom_top_cycles():
    angles = [170, 165, 145, 110, 95, 120, 150, 165, 170]
    times = [i * 0.5 for i in range(len(angles))]
    reps, bottoms, durations = count_reps(angles, times, 155, 112)
    assert reps == 1
    assert bottoms == [95]
    assert durations == [4.0]


def test_rep_counter_does_not_count_partial_repetition():
    angles = [170, 140, 100, 130, 140]
    times = [i * 0.5 for i in range(len(angles))]
    reps, bottoms, durations = count_reps(angles, times, 155, 112)
    assert reps == 0
    assert bottoms == []
    assert durations == []



def test_rep_counter_ignores_single_frame_top_spike():
    angles = [170, 120, 95, 150, 158, 149, 130]
    times = [i * 0.25 for i in range(len(angles))]
    reps, bottoms, durations = count_reps(angles, times, 155, 112)
    assert reps == 0
    assert bottoms == []
    assert durations == []
