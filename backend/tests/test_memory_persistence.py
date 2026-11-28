import pytest
from types import SimpleNamespace

from db import memory_client


class MemoryQuery:
    def __init__(self, client, table):
        self.client = client
        self.table = table
        self.filters = []
        self.operation = "read"
        self.payload = None
        self.ordering = None

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, key, value):
        self.filters.append((key, value))
        return self

    def limit(self, value):
        self.limit_value = value
        return self

    def order(self, key, desc=False):
        self.ordering = (key, desc)
        return self

    def insert(self, payload):
        self.operation = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.operation = "update"
        self.payload = payload
        return self

    def delete(self):
        self.operation = "delete"
        return self

    def execute(self):
        if self.table == "profiles":
            row = self.client.profile
            if self.operation == "update" and row and self._matches(row):
                row.update(self.payload)
            return SimpleNamespace(data=[row] if row and self._matches(row) else [])

        if self.table != "coach_memories":
            raise AssertionError(f"Unexpected table: {self.table}")

        rows = self.client.rows
        if self.operation == "insert":
            if any(
                row["user_id"] == self.payload["user_id"]
                and row["fact_normalized"] == self.payload["fact_normalized"]
                for row in rows
            ):
                raise RuntimeError("duplicate key violates unique constraint")
            saved = {**self.payload, "created_at": "2026-11-28T10:00:00Z"}
            rows.append(saved)
            return SimpleNamespace(data=[{"id": saved["id"]}])

        matched = [row for row in rows if self._matches(row)]
        if self.operation == "delete":
            self.client.rows = [row for row in rows if not self._matches(row)]
            return SimpleNamespace(data=[{"id": row["id"]} for row in matched])

        if self.ordering:
            key, desc = self.ordering
            matched.sort(key=lambda row: row.get(key) or "", reverse=desc)
        return SimpleNamespace(data=matched[:getattr(self, "limit_value", len(matched))])

    def _matches(self, row):
        return all(row.get(key) == value for key, value in self.filters)


class MemorySupabase:
    def __init__(self):
        self.profile = {"id": "athlete-1", "coach_auto_memory_enabled": False}
        self.rows = []

    def table(self, name):
        return MemoryQuery(self, name)


def test_memory_facts_are_persisted_and_deduplicated_per_user(monkeypatch):
    client = MemorySupabase()
    monkeypatch.setattr(memory_client, "_get_supabase", lambda: client)

    first_id = memory_client.remember("athlete-1", "I train after work.", "schedule")
    duplicate_id = memory_client.remember("athlete-1", "  I TRAIN after work.  ", "schedule")

    assert first_id
    assert duplicate_id == first_id
    assert len(client.rows) == 1
    assert client.rows[0]["user_id"] == "athlete-1"


def test_memory_recall_and_list_are_user_scoped(monkeypatch):
    client = MemorySupabase()
    client.rows.extend([
        {
            "id": "m1", "user_id": "athlete-1", "fact": "I train after work.",
            "fact_normalized": "i train after work.", "category": "schedule",
            "created_at": "2026-11-28T10:00:00Z",
        },
        {
            "id": "m2", "user_id": "athlete-1", "fact": "I prefer vegetarian meals.",
            "fact_normalized": "i prefer vegetarian meals.", "category": "food_preference",
            "created_at": "2026-11-27T10:00:00Z",
        },
        {
            "id": "m3", "user_id": "athlete-2", "fact": "I train at 6am.",
            "fact_normalized": "i train at 6am.", "category": "schedule",
            "created_at": "2026-11-28T11:00:00Z",
        },
    ])
    monkeypatch.setattr(memory_client, "_get_supabase", lambda: client)

    facts = memory_client.recall_all("athlete-1")
    recalled = memory_client.recall("athlete-1", "When do I train?", n_results=3)

    assert {row["id"] for row in facts} == {"m1", "m2"}
    assert "I train after work." in recalled
    assert "I train at 6am." not in recalled


def test_memory_delete_requires_both_fact_and_user_id(monkeypatch):
    client = MemorySupabase()
    client.rows.extend([
        {"id": "m1", "user_id": "athlete-1", "fact": "I train after work."},
        {"id": "m2", "user_id": "athlete-2", "fact": "I train at 6am."},
    ])
    monkeypatch.setattr(memory_client, "_get_supabase", lambda: client)

    with pytest.raises(ValueError):
        memory_client.forget("athlete-1", "m2")

    memory_client.forget("athlete-1", "m1")
    assert [row["id"] for row in client.rows] == ["m2"]


def test_memory_consent_still_defaults_off_and_is_saved_in_profile(monkeypatch):
    client = MemorySupabase()
    monkeypatch.setattr(memory_client, "_get_supabase", lambda: client)

    assert memory_client.get_auto_memory_enabled("athlete-1") is False
    memory_client.set_auto_memory_enabled("athlete-1", True)
    assert memory_client.get_auto_memory_enabled("athlete-1") is True
    memory_client.set_auto_memory_enabled("athlete-1", False)
    assert memory_client.get_auto_memory_enabled("athlete-1") is False
