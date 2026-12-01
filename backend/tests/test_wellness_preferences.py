from services.wellness_preferences import (
    DEFAULT_WELLNESS_PREFERENCES,
    _normalise_clock,
)


def test_wellness_preferences_use_safe_opt_in_defaults():
    assert DEFAULT_WELLNESS_PREFERENCES == {
        "hydration_enabled": False,
        "protein_enabled": False,
        "sleep_enabled": False,
        "bedtime_local": "22:00",
        "gym_time_local": None,
    }


def test_wellness_preference_clock_values_are_normalised():
    assert _normalise_clock("22:30", "bedtime_local") == "22:30"
    assert _normalise_clock("07:05", "gym_time_local") == "07:05"
    assert _normalise_clock("", "gym_time_local") is None


def test_wellness_preference_clock_values_reject_invalid_input():
    import pytest

    for value in ("24:00", "7:30", "aa:bb", "22:30:00"):
        with pytest.raises(ValueError):
            _normalise_clock(value, "bedtime_local")


def test_wellness_preference_bedtime_cannot_be_cleared():
    import pytest

    with pytest.raises(ValueError):
        _normalise_clock(None, "bedtime_local")
