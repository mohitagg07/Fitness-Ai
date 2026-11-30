from datetime import date, datetime, timezone
from types import SimpleNamespace

from services.community import build_community_feed, next_occurrence


def test_next_occurrence_includes_today_when_weekday_matches() -> None:
    assert next_occurrence(date(2026, 11, 30), 0) == date(2026, 11, 30)
    assert next_occurrence(date(2026, 11, 30), 5) == date(2026, 12, 5)


class _Query:
    def __init__(self, table: str, memberships: list[dict], sessions: list[dict]):
        self.table = table
        self.memberships = memberships
        self.sessions = sessions
        self.filters: dict[str, object] = {}

    def select(self, *_args):
        return self

    def eq(self, key, value):
        self.filters[key] = value
        return self

    def gte(self, key, value):
        self.filters[f"{key}__gte"] = value
        return self

    def lte(self, key, value):
        self.filters[f"{key}__lte"] = value
        return self

    def execute(self):
        if self.table == "athlete_community_memberships":
            rows = [
                row for row in self.memberships
                if all(row.get(key) == value for key, value in self.filters.items())
            ]
            return SimpleNamespace(data=rows)

        rows = [
            row for row in self.sessions
            if all(
                row.get(key) == value
                for key, value in self.filters.items()
                if not key.endswith("__gte") and not key.endswith("__lte")
            )
        ]
        lower = self.filters.get("session_date__gte")
        upper = self.filters.get("session_date__lte")
        if lower:
            rows = [row for row in rows if row["session_date"] >= lower]
        if upper:
            rows = [row for row in rows if row["session_date"] <= upper]
        return SimpleNamespace(data=rows)


class _Supabase:
    def __init__(self, memberships, sessions):
        self.memberships = memberships
        self.sessions = sessions

    def table(self, name):
        return _Query(name, self.memberships, self.sessions)


def test_challenge_progress_comes_from_completed_workout_sessions() -> None:
    memberships = [{
        "user_id": "athlete-1",
        "item_type": "challenge",
        "item_key": "30-day-consistency",
        "status": "active",
        "joined_at": "2026-11-01T08:00:00+00:00",
    }]
    sessions = [
        {
            "user_id": "athlete-1",
            "completed": True,
            "session_date": f"2026-11-{day:02d}",
        }
        for day in range(2, 10)
    ]
    # An incomplete session must not be counted toward the challenge.
    sessions.append({
        "user_id": "athlete-1",
        "completed": False,
        "session_date": "2026-11-10",
    })

    result = build_community_feed(
        _Supabase(memberships, sessions),
        "athlete-1",
        now=datetime(2026, 11, 12, 9, 0, tzinfo=timezone.utc),
    )

    challenge = next(item for item in result["challenges"] if item["key"] == "30-day-consistency")
    assert challenge["completed_workouts"] == 8
    assert challenge["progress_pct"] == 67
    assert challenge["status"] == "active"


def test_challenge_progress_is_not_exposed_for_non_members() -> None:
    result = build_community_feed(
        _Supabase([], [{
            "user_id": "athlete-1",
            "completed": True,
            "session_date": "2026-11-12",
        }]),
        "athlete-1",
        now=datetime(2026, 11, 12, 9, 0, tzinfo=timezone.utc),
    )

    challenge = next(item for item in result["challenges"] if item["key"] == "30-day-consistency")
    assert challenge["joined"] is False
    assert challenge["completed_workouts"] == 0
    assert challenge["progress_pct"] == 0
