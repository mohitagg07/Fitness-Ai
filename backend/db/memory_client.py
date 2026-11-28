"""
Memory Agent — long-term personal fact store, separate from the
guardrails/safety collection in chroma_client.py.

Stores freeform observations like:
  "User likes paneer", "User hates oats", "User misses workouts on Mondays",
  "User trains best in evenings", "User has knee discomfort"

These are retrieved and injected into the Coach Agent's context so
responses feel like they come from someone who actually remembers the
user, without needing a rigid schema for every possible preference.

FIX (2026): This collection previously had no self-heal logic, unlike
guardrails collection. If vyrn_user_memory was ever created with a
different embedding function (e.g. an older build that used chromadb's
384-dim DefaultEmbeddingFunction) and the project later switched to the
256-dim LocalHashEmbeddingFunction, every write would silently fail with
"Embedding dimension 256 does not match collection dimensionality 384" —
remember() swallowed it and returned None, so memory looked "on" in the
chat response but nothing was ever actually persisted. get_memory_collection()
now probes on first use and self-heals exactly like get_guardrail_collection()
does in chroma_client.py, instead of requiring a manual chroma_store wipe.
"""
import logging
import uuid
from functools import lru_cache

import chromadb

from core.config import get_settings
from db.local_embeddings import LocalHashEmbeddingFunction

logger = logging.getLogger(__name__)
settings = get_settings()

MEMORY_COLLECTION_NAME = "vyrn_user_memory"


def _is_stale_collection_error(e: Exception) -> bool:
    """Detect a collection that was built under a different embedding setup
    than the one we're using now. Covers two failure modes seen across
    ChromaDB versions:
      1. Legacy: get_or_create_collection() succeeds, but a later query()/
         add() raises a plain dimension-mismatch error against the HNSW
         index (e.g. "Embedding dimension 256 does not match collection
         dimensionality 384" — the exact error from production logs here).
      2. Current (chromadb >=1.x): get_or_create_collection() itself raises
         immediately, comparing the embedding function identity persisted
         in the collection's config against the one just passed in (e.g.
         "Embedding function conflict... new: local_hash_embedding vs
         persisted: default")."""
    msg = str(e).lower()
    if "dimension" in msg and ("match" in msg or "expect" in msg or "got" in msg):
        return True
    if "embedding function" in msg and ("conflict" in msg or "persisted" in msg):
        return True
    return False


@lru_cache()
def get_memory_chroma_client() -> chromadb.PersistentClient:
    return chromadb.PersistentClient(path=settings.chroma_persist_dir)


def _rebuild_memory_collection(client: chromadb.PersistentClient, ef: LocalHashEmbeddingFunction):
    """Delete and recreate just the vyrn_user_memory collection.
    Scoped to this collection only — does NOT touch vyrn_guardrails,
    so a memory-side dimension fix never re-triggers a guardrails reseed."""
    logger.warning(
        f"Rebuilding stale '{MEMORY_COLLECTION_NAME}' collection. Any facts "
        f"stored under the previous embedding setup are unrecoverable and "
        f"will need to be re-learned through conversation."
    )
    try:
        client.delete_collection(MEMORY_COLLECTION_NAME)
    except Exception as del_err:
        # Collection may not exist yet, or may already be mid-corruption —
        # either way, get_or_create_collection below is the real recovery step.
        logger.debug(f"delete_collection during memory rebuild: {del_err}")

    return client.get_or_create_collection(
        name=MEMORY_COLLECTION_NAME,
        embedding_function=ef,
        metadata={"hnsw:space": "cosine"},
    )


@lru_cache()
def get_memory_collection():
    """
    Returns the user-memory collection. Self-heals a stale embedding setup
    from a previous run, the same way get_guardrail_collection() does in
    chroma_client.py — but guards BOTH places a stale collection can throw:
    construction (client.get_or_create_collection) and the dummy probe
    query, since which one fires depends on the installed chromadb version.
    Cached with lru_cache — this only runs once per process. If a rebuild
    happens, the cache is cleared so the next call re-probes against the
    fresh collection instead of reusing a stale reference.
    """
    client = get_memory_chroma_client()
    ef = LocalHashEmbeddingFunction()

    try:
        collection = client.get_or_create_collection(
            name=MEMORY_COLLECTION_NAME,
            embedding_function=ef,
            metadata={"hnsw:space": "cosine"},
        )
    except Exception as e:
        if not _is_stale_collection_error(e):
            raise
        logger.warning(
            f"Memory collection rejected at construction time — "
            f"attempting self-heal. ({e})"
        )
        collection = _rebuild_memory_collection(client, ef)
        get_memory_collection.cache_clear()
        return collection

    try:
        collection.query(query_texts=["dimension check"], n_results=1)
    except Exception as e:
        if _is_stale_collection_error(e):
            logger.warning(
                f"Memory collection has a stale embedding dimension — "
                f"attempting self-heal. ({e})"
            )
            collection = _rebuild_memory_collection(client, ef)
            # Verify the rebuild actually fixed it; let this raise if not —
            # remember()/recall() wrap their calls in try/except and fail
            # safe, so a hard failure here surfaces in logs instead of
            # silently masking a deeper chroma_store problem.
            collection.query(query_texts=["dimension check"], n_results=1)
            get_memory_collection.cache_clear()
        elif "no documents" not in str(e).lower():
            logger.warning(f"Memory collection probe warning: {e}")

    return collection


def get_auto_memory_enabled(user_id: str) -> bool:
    """Read durable automatic-memory consent from the user's Supabase profile.

    Missing columns, profiles or database connectivity all fail closed.
    Apply MIGRATION_v15_coach_memory_consent.sql before exposing the toggle.
    """
    try:
        from db.supabase_client import get_supabase

        result = (
            get_supabase().table("profiles")
            .select("coach_auto_memory_enabled")
            .eq("id", user_id)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        return bool(rows[0].get("coach_auto_memory_enabled", False)) if rows else False
    except Exception as exc:
        logger.warning(
            "Could not read durable Coach memory preference for user %s (%s)",
            user_id,
            type(exc).__name__,
        )
        return False


def set_auto_memory_enabled(user_id: str, enabled: bool) -> None:
    """Persist explicit memory consent on the user's profile row."""
    from db.supabase_client import get_supabase

    result = (
        get_supabase().table("profiles")
        .update({"coach_auto_memory_enabled": bool(enabled)})
        .eq("id", user_id)
        .select("id")
        .execute()
    )
    if not result.data:
        raise RuntimeError("The user's profile preference row could not be updated.")


MEMORY_CATEGORIES = {
    "schedule", "food_preference", "equipment", "injury",
    "coaching_style", "goal_progress", "recovery_pattern", "general",
}
MEMORY_SOURCES = {"manual", "automatic", "legacy_import"}
_legacy_migration_checked: set[str] = set()


def _is_missing_memory_table(exc: Exception) -> bool:
    message = str(exc).lower()
    return (
        "coach_memories" in message
        and any(marker in message for marker in (
            "pgrst205", "42p01", "does not exist", "could not find the table",
            "schema cache",
        ))
    )


def _legacy_memory_rows(user_id: str) -> list[dict]:
    """Read any pre-v16 Chroma facts for a one-time Supabase import."""
    try:
        collection = get_memory_collection()
        result = collection.get(where={"user_id": user_id})
        return [
            {
                "id": doc_id,
                "fact": doc,
                "category": (metadata or {}).get("category", "general"),
            }
            for doc_id, doc, metadata in zip(
                result.get("ids", []),
                result.get("documents", []),
                result.get("metadatas", []),
            )
            if isinstance(doc, str) and doc.strip()
        ]
    except Exception as exc:
        logger.warning("Legacy Coach memory read unavailable for user %s (%s)", user_id, type(exc).__name__)
        return []


def _migrate_legacy_memories(sb, user_id: str) -> None:
    """Import still-present Chroma facts once, without deleting the source."""
    if user_id in _legacy_migration_checked:
        return
    try:
        legacy_rows = _legacy_memory_rows(user_id)
        for row in legacy_rows[:500]:
            category = row.get("category") or "general"
            if category not in MEMORY_CATEGORIES:
                category = "general"
            sb.table("coach_memories").upsert(
                {
                    "user_id": user_id,
                    "fact": str(row["fact"]).strip()[:500],
                    "category": category,
                    "source": "legacy_import",
                    "legacy_id": str(row["id"]),
                },
                on_conflict="user_id,legacy_id",
            ).execute()
        _legacy_migration_checked.add(user_id)
        if legacy_rows:
            logger.info("Imported %s legacy Coach memories for user %s", min(len(legacy_rows), 500), user_id)
    except Exception as exc:
        # The caller still receives current Supabase facts. Retain the legacy
        # source and retry on a later request if the import was interrupted.
        logger.warning("Legacy Coach memory import incomplete for user %s (%s)", user_id, type(exc).__name__)


def get_memory_storage_status() -> dict:
    """Expose whether durable Supabase memory storage is ready."""
    try:
        from db.supabase_client import get_supabase

        get_supabase().table("coach_memories").select("id").limit(1).execute()
        return {"status": "durable", "migration_required": False}
    except Exception as exc:
        if _is_missing_memory_table(exc):
            return {
                "status": "migration_required",
                "migration_required": True,
                "migration_file": "MIGRATION_v16_coach_memories_supabase.sql",
            }
        logger.warning("Coach memory storage status unavailable (%s)", type(exc).__name__)
        return {"status": "unavailable", "migration_required": False}


def remember(
    user_id: str,
    fact: str,
    category: str = "general",
    source: str = "manual",
) -> str | None:
    """Persist one user-owned fact in Supabase; fail safely if storage is unavailable."""
    clean_fact = str(fact or "").strip()[:500]
    if len(clean_fact) < 3:
        return None
    if category not in MEMORY_CATEGORIES:
        category = "general"
    if source not in MEMORY_SOURCES:
        source = "manual"

    try:
        from db.supabase_client import get_supabase

        sb = get_supabase()
        _migrate_legacy_memories(sb, user_id)
        existing = (
            sb.table("coach_memories")
            .select("id")
            .eq("user_id", user_id)
            .eq("fact", clean_fact)
            .limit(1)
            .execute()
        )
        if existing.data:
            return str(existing.data[0]["id"])

        result = (
            sb.table("coach_memories")
            .insert({
                "user_id": user_id,
                "fact": clean_fact,
                "category": category,
                "source": source,
            })
            .select("id")
            .execute()
        )
        return str(result.data[0]["id"]) if result.data else None
    except Exception as exc:
        if _is_missing_memory_table(exc):
            logger.error(
                "Supabase coach_memories table is missing. Apply "
                "MIGRATION_v16_coach_memories_supabase.sql before accepting new "
                "Coach memories. Refusing to claim a temporary local write was saved."
            )
            return None
        logger.warning("Failed to persist Coach memory for user %s (%s)", user_id, type(exc).__name__)
        return None


def recall_all(user_id: str) -> list[dict]:
    """Return the user's durable facts, importing any legacy Chroma facts once."""
    try:
        from db.supabase_client import get_supabase

        sb = get_supabase()
        _migrate_legacy_memories(sb, user_id)
        result = (
            sb.table("coach_memories")
            .select("id, fact, category, source, created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(500)
            .execute()
        )
        return result.data or []
    except Exception as exc:
        if _is_missing_memory_table(exc):
            logger.error(
                "Supabase coach_memories table is missing. Applying "
                "MIGRATION_v16_coach_memories_supabase.sql is required for durable memory."
            )
            return _legacy_memory_rows(user_id)
        logger.warning("Coach memory retrieval unavailable for user %s (%s)", user_id, type(exc).__name__)
        return []


_STOPWORDS = {
    "about", "after", "again", "also", "and", "are", "because", "been",
    "before", "but", "can", "could", "did", "does", "for", "from", "get",
    "have", "help", "how", "into", "just", "like", "make", "me", "my",
    "need", "not", "our", "please", "should", "that", "the", "their",
    "them", "then", "there", "this", "through", "today", "want", "what",
    "when", "where", "which", "with", "would", "you", "your",
}


def recall(user_id: str, query_text: str, n_results: int = 5) -> list[str]:
    """Retrieve relevant user facts without requiring a vector database."""
    import re
    from math import sqrt

    facts = recall_all(user_id)
    if not facts:
        return []
    query_tokens = {
        token for token in re.findall(r"[a-z0-9]+", str(query_text or "").lower())
        if len(token) > 2 and token not in _STOPWORDS
    }
    if not query_tokens:
        return [row["fact"] for row in facts[:max(1, n_results)]]

    scored = []
    for index, row in enumerate(facts):
        fact = str(row.get("fact") or "")
        fact_tokens = {
            token for token in re.findall(r"[a-z0-9]+", fact.lower())
            if len(token) > 2 and token not in _STOPWORDS
        }
        overlap = len(query_tokens & fact_tokens)
        if overlap:
            score = overlap / sqrt(max(1, len(query_tokens) * len(fact_tokens)))
            scored.append((score, index, fact))
    scored.sort(key=lambda item: (-item[0], item[1]))
    if scored:
        return [item[2] for item in scored[:max(1, n_results)]]
    # Recent facts provide useful continuity when the query vocabulary does
    # not overlap a stored fact. Their age/order is explicit in recall_all().
    return [str(row.get("fact")) for row in facts[:min(3, max(1, n_results))]]


def forget(user_id: str, fact_id: str) -> None:
    """Delete only a memory row owned by the authenticated athlete."""
    try:
        from db.supabase_client import get_supabase

        result = (
            get_supabase().table("coach_memories")
            .delete()
            .eq("id", fact_id)
            .eq("user_id", user_id)
            .select("id")
            .execute()
        )
        if not result.data:
            raise LookupError("Coach memory not found for this user.")
    except Exception as exc:
        if _is_missing_memory_table(exc):
            collection = get_memory_collection()
            collection.delete(ids=[fact_id], where={"user_id": user_id})
            return
        raise