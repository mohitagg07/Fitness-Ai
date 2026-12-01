from datetime import date

from agents import consistency_agent


def test_consistency_agent_window_uses_athlete_local_target_date():
    assert consistency_agent._window(
        7, date(2026, 12, 1), "Asia/Kolkata"
    ) == "2026-11-24"
