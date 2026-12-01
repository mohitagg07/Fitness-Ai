from datetime import date
from types import SimpleNamespace

from agents import weekly_review_agent
from api.routes import scheduler as scheduler_module


def test_scheduled_weekly_review_caches_performance_summary(monkeypatch):
    summary = {
        "working_sets": 12,
        "working_volume_kg_reps": 2450.0,
        "average_rpe": 7.4,
        "rpe_sets": 9,
        "comparable_exercise_bands": 2,
        "limitations": ["Only logged loaded sets are included."],
    }
    review = SimpleNamespace(
        week_label="Nov 30 – Dec 06, 2026",
        consistency_pct=80,
        sessions_completed=4,
        sessions_planned=5,
        avg_recovery_score=None,
        avg_protein_g=120.0,
        protein_target_g=140.0,
        protein_adherence_pct=85.7,
        avg_calories=2200.0,
        calories_target=2400.0,
        calories_adherence_pct=91.7,
        best_lift={},
        strength_gains=[],
        performance_summary=summary,
        highlights=[],
        needs_attention=[],
        next_week_strategy="Keep the next block steady.",
        confidence="Medium",
        generated_at="2026-12-06T02:00:00+00:00",
    )

    class SundayDate(date):
        @classmethod
        def today(cls):
            return cls(2026, 12, 6)

        def weekday(self):
            return 6

    saved = {}

    class Query:
        def upsert(self, payload, on_conflict=None):
            saved["payload"] = payload
            saved["on_conflict"] = on_conflict
            return self

        def execute(self):
            return SimpleNamespace(data=[saved["payload"]])

    class Supabase:
        def table(self, table_name):
            saved["table"] = table_name
            return Query()

    monkeypatch.setattr(scheduler_module, "date", SundayDate)
    monkeypatch.setattr(scheduler_module, "_get_active_user_ids", lambda: ["athlete-1"])
    monkeypatch.setattr(weekly_review_agent, "generate_weekly_review", lambda user_id, weeks_ago=0: review)

    from db import supabase_client
    monkeypatch.setattr(supabase_client, "get_supabase", lambda: Supabase())

    scheduler_module.job_weekly_review()

    assert saved["table"] == "weekly_reviews_cache"
    assert saved["payload"]["payload"]["performance_summary"] == summary
    assert saved["on_conflict"] == "user_id,week_label"
