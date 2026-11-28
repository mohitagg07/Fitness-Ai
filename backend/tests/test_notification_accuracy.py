from services.notifications import _has_personalized_nutrition_measurements, _protein_notification


def test_personalized_nutrition_requires_complete_positive_measurements():
    assert _has_personalized_nutrition_measurements({"weight_kg":70,"height_cm":175,"age":24,"gender":"male"})
    assert not _has_personalized_nutrition_measurements({"weight_kg":70,"height_cm":175,"age":24})
    assert not _has_personalized_nutrition_measurements({"weight_kg":0,"height_cm":175,"age":24,"gender":"male"})


def test_protein_push_does_not_use_estimated_or_missing_target():
    assert _protein_notification({"protein_g":70,"logged":True},120) is None
    assert _protein_notification({"protein_g":70,"logged":True},None,True) is None


def test_protein_push_uses_logged_intake_without_food_assumptions():
    result=_protein_notification({"protein_g":70,"logged":True},120,target_is_personalized=True)
    assert result is not None and "50g" in result["body"]
    assert "chicken" not in result["body"].lower() and "yogurt" not in result["body"].lower()
    assert result["data"]["remaining_g"]==50


def test_protein_push_requires_a_real_food_log():
    assert _protein_notification({"protein_g":0,"logged":False},120,True) is None


def test_workout_reminder_is_suppressed_for_active_or_paused_session(monkeypatch):
    from types import SimpleNamespace
    from datetime import date, timedelta
    from db import supabase_client
    from services.calendar_intelligence import _already_trained_today

    class FakeQuery:
        def __init__(self, rows):
            self.rows = rows
        def select(self, *_args):
            return self
        def eq(self, *_args):
            return self
        def gte(self, field, cutoff):
            self.rows = [row for row in self.rows if str(row.get(field, "")) >= cutoff]
            return self
        def execute(self):
            return SimpleNamespace(data=self.rows)

    recent = str(date.today() - timedelta(days=1))
    for status in ("active", "paused"):
        query = FakeQuery([{"status": status, "completed": False, "session_date": recent}])
        monkeypatch.setattr(supabase_client, "get_supabase", lambda: SimpleNamespace(
            table=lambda _name: query
        ))
        assert _already_trained_today("athlete") is True


def test_workout_reminder_is_suppressed_after_completed_session_today(monkeypatch):
    from types import SimpleNamespace
    from datetime import date
    from db import supabase_client
    from services.calendar_intelligence import _already_trained_today

    query = SimpleNamespace(
        select=lambda *_args: query,
        eq=lambda *_args: query,
        gte=lambda *_args: query,
        execute=lambda: SimpleNamespace(data=[{
            "status": "completed",
            "completed": True,
            "session_date": str(date.today()),
        }]),
    )
    monkeypatch.setattr(supabase_client, "get_supabase", lambda: SimpleNamespace(
        table=lambda _name: query
    ))
    assert _already_trained_today("athlete") is True


def test_workout_reminder_fails_closed_when_session_state_is_unavailable(monkeypatch):
    from db import supabase_client
    from services.calendar_intelligence import _already_trained_today

    class FailingQuery:
        def select(self, *_args): return self
        def eq(self, *_args): return self
        def gte(self, *_args): return self
        def execute(self): raise RuntimeError("database unavailable")

    class FakeClient:
        def table(self, _name):
            return FailingQuery()

    monkeypatch.setattr(supabase_client, "get_supabase", lambda: FakeClient())
    assert _already_trained_today("athlete") is True
