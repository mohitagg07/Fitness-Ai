"""Durable, user-scoped memory for the VYRN Coach.

Personal facts live in Supabase so they survive Render restarts, redeploys and
instance spin-downs. ChromaDB remains reserved for derived/searchable knowledge
and guardrails; it is not the source of truth for athlete-owned memories.
"""
from __future__ import annotations

import logging
import re
import uuid
from typing import Any

logger = logging.getLogger(__name__)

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

    client = _get_supabase()
    try:
        existing = (
            client.table("coach_memories")
            .select("id")
            .eq("user_id", user_id)
            .eq("fact_normalized", normalized)
            .limit(1)
            .execute()
        )
        if existing.data:
            return str(existing.data[0]["id"])

        saved = (
            client.table("coach_memories")
            .insert({
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "fact": clean_fact,
                "fact_normalized": normalized,
                "category": clean_category,
            })
            .select("id")
            .execute()
        )
        if saved.data:
            return str(saved.data[0]["id"])

        # Some PostgREST configurations do not return inserted rows unless a
        # representation is requested. The select above requests one, but
        # retain a read-back fallback rather than claiming success blindly.
        retry = (
            client.table("coach_memories")
            .select("id")
            .eq("user_id", user_id)
            .eq("fact_normalized", normalized)
            .limit(1)
            .execute()
        )
        return str(retry.data[0]["id"]) if retry.data else None
    except Exception as exc:
        message = str(exc).lower()
        if "duplicate key" in message or "unique constraint" in message:
            try:
                existing = (
                    client.table("coach_memories")
                    .select("id")
                    .eq("user_id", user_id)
                    .eq("fact_normalized", normalized)
                    .limit(1)
                    .execute()
                )
                return str(existing.data[0]["id"]) if existing.data else None
            except Exception:
                pass
        logger.warning("Could not persist Coach memory (%s)", type(exc).__name__)
        return None


def recall_all(user_id: str) -> list[dict[str, Any]]:
    """Return the current athlete's saved facts, newest first."""
    result = (
        _get_supabase().table("coach_memories")
        .select("id, fact, category, created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .limit(_MEMORY_LIMIT)
        .execute()
    )
    memories = []
    for row in result.data or []:
        fact = row.get("fact")
        if not isinstance(fact, str) or not fact.strip():
            continue
        memories.append({
            "id": str(row.get("id") or ""),
            "fact": fact,
            "category": str(row.get("category") or "general"),
            "created_at": row.get("created_at"),
        })
    return memories


def recall(user_id: str, query_text: str, n_results: int = 5) -> list[str]:
    """Return relevant recent facts using deterministic lexical matching.

    The user's fact store is intentionally small. A lightweight lexical ranker
    avoids introducing another non-durable vector index; recent facts fill any
    remaining slots when the query has little vocabulary overlap.
    """
    try:
        memories = recall_all(user_id)
    except Exception as exc:
        logger.warning("Coach memory recall unavailable (%s)", type(exc).__name__)
        return []

    limit = max(1, min(int(n_results), 12))
    if not memories:
        return []

    query_tokens = _tokens(query_text)
    if not query_tokens:
        return [row["fact"] for row in memories[:limit]]

    ranked: list[tuple[float, int, str]] = []
    for index, row in enumerate(memories):
        fact_tokens = _tokens(row["fact"])
        category_tokens = _tokens(row["category"])
        overlap = len(query_tokens & fact_tokens)
        category_overlap = len(query_tokens & category_tokens)
        score = overlap / max(1.0, len(query_tokens) ** 0.5)
        score += category_overlap * 0.35
        ranked.append((score, index, row["fact"]))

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


def forget(user_id: str, fact_id: str) -> None:
    """Delete one fact only when it belongs to the authenticated athlete."""
    result = (
        _get_supabase().table("coach_memories")
        .delete()
        .eq("id", fact_id)
        .eq("user_id", user_id)
        .select("id")
        .execute()
    )
    if not result.data:
        raise ValueError("Memory fact not found for this user.")
