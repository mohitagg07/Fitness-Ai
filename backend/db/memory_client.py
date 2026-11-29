"""Durable, user-scoped Coach memory stored in Supabase.

Personal facts are represented as assistant-owned records in ai_conversations
using a reserved session_id and metadata.kind="coach_memory". They remain in
the relational datastore across Render restarts/redeploys, while every normal
chat-history reader and the retention job explicitly excludes this record type.
"""
from __future__ import annotations

import logging
import re
import uuid
from typing import Any

logger = logging.getLogger(__name__)

MEMORY_SESSION_ID = "__vyrn_memory__"
_MEMORY_LIMIT = 500
_STOP_WORDS = {
    "a", "about", "after", "am", "an", "and", "are", "at", "be", "before",
    "but", "can", "do", "does", "for", "from", "had", "has", "have", "how",
    "i", "if", "in", "is", "it", "me", "my", "of", "on", "or", "should",
    "the", "then", "to", "was", "what", "when", "where", "which", "with",
    "would", "you", "your",
}
_TOKEN_ALIASES = {
    "training": "train",
    "trained": "train",
    "workouts": "workout",
    "exercises": "exercise",
    "preferences": "preference",
    "prefers": "prefer",
    "likes": "like",
    "evenings": "evening",
    "mornings": "morning",
}


def _get_supabase():
    from db.supabase_client import get_supabase

    return get_supabase()


def _normalise_fact(fact: str) -> str:
    return " ".join(str(fact or "").strip().casefold().split())


def _tokens(value: str) -> set[str]:
    output = set()
    for token in re.findall(r"[a-z0-9]+", (value or "").casefold()):
        if token in _STOP_WORDS:
            continue
        output.add(_TOKEN_ALIASES.get(token, token))
    return output


def _memory_query(client, user_id: str):
    return (
        client.table("ai_conversations")
        .select("id, user_id, session_id, role, content, metadata, created_at")
        .eq("user_id", user_id)
        .eq("session_id", MEMORY_SESSION_ID)
        .eq("role", "assistant")
    )


def get_auto_memory_enabled(user_id: str) -> bool:
    """Read durable automatic-memory consent; missing data fails closed."""
    try:
        result = (
            _get_supabase().table("profiles")
            .select("coach_auto_memory_enabled")
            .eq("id", user_id)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        return bool(rows[0].get("coach_auto_memory_enabled", False)) if rows else False
    except Exception as exc:
        logger.warning(
            "Could not read durable Coach memory preference (%s)",
            type(exc).__name__,
        )
        return False


def set_auto_memory_enabled(user_id: str, enabled: bool) -> None:
    """Persist explicit memory consent on the athlete's profile."""
    result = (
        _get_supabase().table("profiles")
        .update({"coach_auto_memory_enabled": bool(enabled)})
        .eq("id", user_id)
        .select("id")
        .execute()
    )
    if not result.data:
        raise RuntimeError("The user's profile preference row could not be updated.")


def remember(user_id: str, fact: str, category: str = "general") -> str | None:
    """Persist a durable fact, deduplicated per athlete by normalized text."""
    clean_fact = str(fact or "").strip()
    normalized = _normalise_fact(clean_fact)
    if not user_id or len(clean_fact) < 3 or len(clean_fact) > 500:
        return None
    clean_category = str(category or "general").strip().lower()[:48] or "general"

    try:
        client = _get_supabase()
        existing = (
            _memory_query(client, user_id)
            .order("created_at", desc=True)
            .limit(_MEMORY_LIMIT)
            .execute()
        )
        for row in existing.data or []:
            metadata = row.get("metadata") or {}
            if isinstance(metadata, dict) and metadata.get("fact_normalized") == normalized:
                return str(row["id"])

        saved = (
            client.table("ai_conversations")
            .insert({
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "session_id": MEMORY_SESSION_ID,
                "role": "assistant",
                "content": clean_fact,
                "metadata": {
                    "kind": "coach_memory",
                    "category": clean_category,
                    "fact_normalized": normalized,
                },
            })
            .select("id")
            .execute()
        )
        return str(saved.data[0]["id"]) if saved.data else None
    except Exception as exc:
        logger.warning("Could not persist Coach memory (%s)", type(exc).__name__)
        return None


def recall_all(user_id: str) -> list[dict[str, Any]]:
    """Return the current athlete's saved facts, newest first."""
    result = (
        _memory_query(_get_supabase(), user_id)
        .order("created_at", desc=True)
        .limit(_MEMORY_LIMIT)
        .execute()
    )
    memories = []
    for row in result.data or []:
        fact = row.get("content")
        if not isinstance(fact, str) or not fact.strip():
            continue
        metadata = row.get("metadata") or {}
        memories.append({
            "id": str(row.get("id") or ""),
            "fact": fact,
            "category": str(metadata.get("category") or "general") if isinstance(metadata, dict) else "general",
            "created_at": row.get("created_at"),
        })
    return memories


def recall_many(user_id: str, query_texts: list[str], n_results: int = 8) -> list[str]:
    """Rank a user's saved facts against several related turns in one DB read.

    The latest query receives full weight; older context turns can contribute
    additional matches but cannot outweigh a direct match to the current
    question. Facts are fetched once, then ranked locally to avoid one remote
    database round-trip per context turn.
    """
    try:
        memories = recall_all(user_id)
    except Exception as exc:
        logger.warning("Coach memory recall unavailable (%s)", type(exc).__name__)
        return []

    limit = max(1, min(int(n_results), 12))
    if not memories:
        return []

    query_terms = [
        _tokens(str(query or ""))
        for query in (query_texts or [])
        if str(query or "").strip()
    ]
    query_terms = [tokens for tokens in query_terms if tokens]
    if not query_terms:
        return [row["fact"] for row in memories[:limit]]

    ranked: list[tuple[float, int, str]] = []
    for index, row in enumerate(memories):
        fact_tokens = _tokens(row["fact"])
        category_tokens = _tokens(row["category"])
        best_score = 0.0
        for query_index, tokens in enumerate(query_terms):
            overlap = len(tokens & fact_tokens)
            category_overlap = len(tokens & category_tokens)
            score = overlap / max(1.0, len(tokens) ** 0.5)
            # A direct current-topic/category match should beat an older,
            # more verbose but tangential turn (e.g. "food?" after a workout
            # scheduling discussion).
            score += category_overlap * 1.0
            # Previous user turns add continuity, but should not outweigh
            # the current request when it has a meaningful topic token.
            score *= 1.0 if query_index == 0 else 0.30
            best_score = max(best_score, score)
        ranked.append((best_score, index, row["fact"]))

    ranked.sort(key=lambda item: (-item[0], item[1]))
    matched = [fact for score, _, fact in ranked if score > 0][:limit]
    if len(matched) >= limit:
        return matched

    used = set(matched)
    recent_fill = [
        row["fact"] for row in memories
        if row["fact"] not in used
    ][:limit - len(matched)]
    return matched + recent_fill


def recall(user_id: str, query_text: str, n_results: int = 5) -> list[str]:
    """Compatibility wrapper for a single-query Coach memory lookup."""
    return recall_many(user_id, [query_text], n_results=n_results)


def forget(user_id: str, fact_id: str) -> None:
    """Delete one fact only when it belongs to the authenticated athlete."""
    result = (
        _get_supabase().table("ai_conversations")
        .delete()
        .eq("id", fact_id)
        .eq("user_id", user_id)
        .eq("session_id", MEMORY_SESSION_ID)
        .eq("role", "assistant")
        .select("id")
        .execute()
    )
    if not result.data:
        raise ValueError("Memory fact not found for this user.")
