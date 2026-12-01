from datetime import date

from agents import consistency_agent


def test_consistency_agent_window_uses_athlete_local_target_date():
    assert consistency_agent._window(
        7, date(2026, 12, 1), "Asia/Kolkata"
    ) == "2026-11-25"


def test_consistency_window_contains_exactly_seven_local_calendar_days():
    from datetime import date

    today = date(2026, 12, 1)
    start = date.fromisoformat(consistency_agent._window(7, today, "Asia/Kolkata"))
    assert (today - start).days == 6
