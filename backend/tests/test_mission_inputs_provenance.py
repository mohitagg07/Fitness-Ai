from datetime import date

from services import mission_inputs


def test_today_consumed_reports_real_entry_count_and_totals(monkeypatch):
    class Query:
        def select(self, *_args):
            return self
        def eq(self, *_args):
            return self
        def execute(self):
            return type("Result", (), {"data": [
                {"calories": 420, "protein_g": 32, "water_ml": 250},
                {"calories": 310, "protein_g": 21, "water_ml": 500},
            ]})()

    class Supabase:
        def table(self, _name):
            return Query()

    monkeypatch.setattr(mission_inputs, "get_supabase", lambda: Supabase())
    result = mission_inputs.get_today_consumed("athlete-1", date(2026, 12, 3))

    assert result == {
        "calories": 730,
        "protein_g": 53,
        "water_ml": 750,
        "entries_count": 2,
    }
