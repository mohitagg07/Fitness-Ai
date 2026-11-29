from services.rewards import level_progress


def test_starter_level_has_no_progress_before_first_threshold():
    result = level_progress(0)
    assert result["level"] == 1
    assert result["level_title"] == "Starter"
    assert result["points_to_next_level"] == 500
    assert result["level_progress_pct"] == 0


def test_level_progress_uses_the_current_level_segment():
    result = level_progress(750)
    assert result["level"] == 2
    assert result["level_title"] == "Builder"
    assert result["points_into_level"] == 250
    assert result["points_to_next_level"] == 750
    assert result["level_progress_pct"] == 25


def test_exact_level_boundary_advances_to_next_level():
    result = level_progress(1500)
    assert result["level"] == 3
    assert result["level_title"] == "Consistent"
    assert result["points_into_level"] == 0
    assert result["level_progress_pct"] == 0


def test_maximum_published_level_remains_complete():
    result = level_progress(12000)
    assert result["level"] == 6
    assert result["level_title"] == "VYRN Legend"
    assert result["points_to_next_level"] == 0
    assert result["level_progress_pct"] == 100
