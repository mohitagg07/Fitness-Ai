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
        self.filters.append(("eq", key, value))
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

    def or_(self, expression):
        self.or_expression = expression
        return self

    def lt(self, key, value):
        self.filters.append(("lt", key, value))
        return self

    def execute(self):
        if self.table == "profiles":
            row = self.client.profile
            if self.operation == "update" and row and self._matches(row):
                row.update(self.payload)
            return SimpleNamespace(data=[row] if row and self._matches(row) else [])

        if self.table != "ai_conversations":
            raise AssertionError(f"Unexpected table: {self.table}")

        rows = self.client.rows
        if self.operation == "insert":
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
        equality_matches = all(
            row.get(key) == value
            for _op, key, value in self.filters
            if _op == "eq"
        )
        if not equality_matches:
            return False
        if getattr(self, "or_expression", None):
            return row.get("session_id") is None or row.get("session_id") != memory_client.MEMORY_SESSION_ID
        return True


class MemorySupabase:
    def __init__(self):
        self.profile = {"id": "athlete-1", "coach_auto_memory_enabled": False}
        self.rows = []

    def table(self, name):
        return MemoryQuery(self, name)


def _memory_row(memory_id, user_id, fact, category="general", created_at="2026-11-28T10:00:00Z"):
    return {
        "id": memory_id,
        "user_id": user_id,
        "session_id": memory_client.MEMORY_SESSION_ID,
        "role": "assistant",
        "content": fact,
        "metadata": {
            "kind": "coach_memory",
            "category": category,
            "fact_normalized": " ".join(fact.casefold().split()),
        },
        "created_at": created_at,
    }


def test_memory_facts_are_persisted_and_deduplicated_per_user(monkeypatch):
    client = MemorySupabase()
    monkeypatch.setattr(memory_client, "_get_supabase", lambda: client)

    first_id = memory_client.remember("athlete-1", "I train after work.", "schedule")
    duplicate_id = memory_client.remember("athlete-1", "  I TRAIN after work.  ", "schedule")

    assert first_id
    assert duplicate_id == first_id
    assert len(client.rows) == 1
    assert client.rows[0]["user_id"] == "athlete-1"
    assert client.rows[0]["session_id"] == memory_client.MEMORY_SESSION_ID
    assert client.rows[0]["metadata"]["kind"] == "coach_memory"


def test_memory_recall_and_list_are_user_scoped(monkeypatch):
    client = MemorySupabase()
    client.rows.extend([
        _memory_row("m1", "athlete-1", "I train after work.", "schedule"),
        _memory_row("m2", "athlete-1", "I prefer vegetarian meals.", "food_preference", "2026-11-27T10:00:00Z"),
        _memory_row("m3", "athlete-2", "I train at 6am.", "schedule"),
        {
            "id": "chat-1", "user_id": "athlete-1", "session_id": None,
            "role": "assistant", "content": "Normal chat turn.", "metadata": {},
            "created_at": "2026-11-28T12:00:00Z",
        },
    ])
    monkeypatch.setattr(memory_client, "_get_supabase", lambda: client)

    facts = memory_client.recall_all("athlete-1")
    recalled = memory_client.recall("athlete-1", "When do I train?", n_results=3)

    assert {row["id"] for row in facts} == {"m1", "m2"}
    assert "I train after work." in recalled
    assert "I train at 6am." not in recalled
    assert "Normal chat turn." not in recalled


def test_memory_delete_requires_both_fact_and_user_id(monkeypatch):
    client = MemorySupabase()
    client.rows.extend([
        _memory_row("m1", "athlete-1", "I train after work."),
        _memory_row("m2", "athlete-2", "I train at 6am."),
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


def test_prior_chat_loader_excludes_hidden_memory_records(monkeypatch):
    from api.routes import coach as coach_routes

    client = MemorySupabase()
    client.rows.extend([
        _memory_row("m1", "athlete-1", "I train after work."),
        {
            "id": "c1", "user_id": "athlete-1", "session_id": None,
            "role": "user", "content": "What should I train?", "metadata": {},
            "created_at": "2026-11-28T12:00:00Z",
        },
        {
            "id": "c2", "user_id": "athlete-1", "session_id": None,
            "role": "assistant", "content": "Let's review your plan.", "metadata": {},
            "created_at": "2026-11-28T12:01:00Z",
        },
    ])
    monkeypatch.setattr(coach_routes, "get_supabase", lambda: client)

    result = coach_routes._load_prior_messages("athlete-1")

    assert [row["content"] for row in result] == [
        "What should I train?",
        "Let's review your plan.",
    ]

def test_memory_recall_many_reads_once_and_ranks_recent_context(monkeypatch):
    calls = []
    facts = [
        {
            "id": "m1",
            "fact": "I train after work at 7 PM.",
            "category": "schedule",
            "created_at": "2026-11-28T12:00:00Z",
        },
        {
            "id": "m2",
            "fact": "I prefer vegetarian meals.",
            "category": "food_preference",
            "created_at": "2026-11-27T12:00:00Z",
        },
        {
            "id": "m3",
            "fact": "I have access to dumbbells.",
            "category": "equipment",
            "created_at": "2026-11-26T12:00:00Z",
        },
    ]

    def fake_recall_all(user_id):
        calls.append(user_id)
        return facts

    monkeypatch.setattr(memory_client, "recall_all", fake_recall_all)

    result = memory_client.recall_many(
        "athlete-1",
        [
            "what about food?",
            "I train after work at 7 PM.",
            "I prefer vegetarian meals.",
        ],
        n_results=3,
    )

    assert calls == ["athlete-1"]
    assert result[0] == "I prefer vegetarian meals."
    assert result[1] == "I train after work at 7 PM."

