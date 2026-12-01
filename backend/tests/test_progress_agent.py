from datetime import date, timedelta

from agents import progress_agent
from schemas.models import Goal


TODAY = date(2026, 12, 1)


def _rows(early_weights, recent_weights):
    rows = []
    for offset, weight in zip((20, 17, 6, 3), early_weights + recent_weights):
        rows.append({
            "recorded_date": str(TODAY - timedelta(days=offset)),
            "weight_kg": weight,
        })
    return rows


def test_insufficient_weigh_ins_do_not_claim_a_plateau(monkeypatch):
    monkeypatch.setattr(
        progress_agent,
        "_recent_weights",
        lambda *_args, **_kwargs: [
            {"recorded_date": "2026-11-30", "weight_kg": 75.0},
            {"recorded_date": "2026-12-01", "weight_kg": 74.9},
        ],
    )

    result = progress_agent.run_progress_agent("athlete-1", Goal.cut, TODAY)

    assert result.stalled is False
    assert result.trend == "insufficient_data"
    assert result.suggested_calorie_adjustment == 0
    assert "No nutrition targets have been changed" in result.message


def test_cut_goal_uses_separated_weekly_averages(monkeypatch):
    rows = _rows([76.0, 75.8], [75.3, 75.1])
    monkeypatch.setattr(progress_agent, "_recent_weights", lambda *_args, **_kwargs: rows)

    result = progress_agent.run_progress_agent("athlete-1", Goal.cut, TODAY)

    assert result.stalled is False
    assert result.trend == "losing"
    assert result.suggested_calorie_adjustment == 0
    assert "keep current targets" in result.message


def test_potential_cut_plateau_never_changes_calories(monkeypatch):
    rows = _rows([75.0, 75.1], [75.0, 75.2])
    monkeypatch.setattr(progress_agent, "_recent_weights", lambda *_args, **_kwargs: rows)

    result = progress_agent.run_progress_agent("athlete-1", Goal.cut, TODAY)

    assert result.stalled is True
    assert result.suggested_calorie_adjustment == 0
    assert "may indicate a short plateau" in result.message
    assert "No targets were changed" in result.message


def test_bulk_goal_recognizes_progress_from_averages(monkeypatch):
    rows = _rows([70.0, 70.1], [70.5, 70.6])
    monkeypatch.setattr(progress_agent, "_recent_weights", lambda *_args, **_kwargs: rows)

    result = progress_agent.run_progress_agent("athlete-1", Goal.bulk, TODAY)

    assert result.stalled is False
    assert result.trend == "gaining"
    assert result.suggested_calorie_adjustment == 0


def test_maintenance_never_flags_a_weight_plateau_as_a_problem(monkeypatch):
    rows = _rows([70.0, 70.1], [69.7, 69.8])
    monkeypatch.setattr(progress_agent, "_recent_weights", lambda *_args, **_kwargs: rows)

    result = progress_agent.run_progress_agent("athlete-1", Goal.maintain, TODAY)

    assert result.stalled is False
    assert result.suggested_calorie_adjustment == 0
    assert "weight alone is not enough" in result.message


def test_daily_weight_averages_ignore_invalid_and_duplicate_same_day_rows():
    rows = [
        {"recorded_date": "2026-11-30", "weight_kg": 75.0},
        {"recorded_date": "2026-11-30", "weight_kg": 76.0},
        {"recorded_date": "invalid", "weight_kg": 75.5},
        {"recorded_date": "2026-12-01", "weight_kg": -2},
    ]

    result = progress_agent._daily_weight_averages(rows)

    assert result == {date(2026, 11, 30): 75.5}
