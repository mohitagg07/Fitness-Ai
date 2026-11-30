"""Privacy-first helpers for invite-only VYRN athlete groups."""
from __future__ import annotations

import hashlib
import re
from collections import defaultdict
from datetime import date
from typing import Any


def normalize_display_name(value: str | None, fallback: str = "Athlete") -> str:
    cleaned = re.sub(r"\s+", " ", (value or "").strip())
    return (cleaned or fallback)[:40]


def normalize_group_name(value: str) -> str:
    cleaned = re.sub(r"\s+", " ", value.strip())
    if len(cleaned) < 2 or len(cleaned) > 48:
        raise ValueError("Group names must be between 2 and 48 characters.")
    return cleaned


def hash_invite_code(value: str) -> str:
    normalized = re.sub(r"[^A-Z0-9]", "", value.upper())
    if len(normalized) != 10:
        raise ValueError("Invite codes must be 10 characters.")
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def build_group_leaderboard(
    members: list[dict[str, Any]],
    session_rows: list[dict[str, Any]],
    start_date: date,
    end_date: date,
) -> list[dict[str, Any]]:
    """Rank only members who explicitly opted in; expose counts, never raw logs."""
    visible = {
        str(member["user_id"]): member
        for member in members
        if member.get("show_on_leaderboard") is True and member.get("user_id")
    }
    counts: dict[str, int] = defaultdict(int)
    active_days: dict[str, set[str]] = defaultdict(set)
    for row in session_rows:
        user_id = str(row.get("user_id") or "")
        raw_date = str(row.get("session_date") or "")
        if user_id not in visible or row.get("completed") is not True:
            continue
        try:
            session_day = date.fromisoformat(raw_date[:10])
        except ValueError:
            continue
        if start_date <= session_day <= end_date:
            counts[user_id] += 1
            active_days[user_id].add(raw_date[:10])

    ranked = [
        {
            "user_id": user_id,
            "display_name": normalize_display_name(member.get("display_name")),
            "sessions_completed": counts[user_id],
            "active_days": len(active_days[user_id]),
        }
        for user_id, member in visible.items()
    ]
    ranked.sort(
        key=lambda row: (-row["sessions_completed"], -row["active_days"], row["display_name"].casefold())
    )
    for index, row in enumerate(ranked, start=1):
        row["rank"] = index
        row.pop("user_id", None)
    return ranked
