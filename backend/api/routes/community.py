"""Authenticated VYRN challenges and self-guided event participation."""
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel

from core.security import get_current_user
from db.supabase_client import get_supabase
from services.community import CHALLENGES, EVENTS, build_community_feed

router = APIRouter(tags=["Challenges and Events"])


class JoinRequest(BaseModel):
    item_type: Literal["challenge", "event"]


def _catalogue_keys(item_type: str) -> set[str]:
    source = CHALLENGES if item_type == "challenge" else EVENTS
    return {str(item["key"]) for item in source}


@router.get("")
async def get_community_feed(current_user: dict = Depends(get_current_user)):
    try:
        return build_community_feed(get_supabase(), current_user["user_id"])
    except Exception as exc:
        raise HTTPException(
            503,
            "Challenges and events are temporarily unavailable. Verify that MIGRATION_v17_community_challenges.sql has been applied.",
        ) from exc


@router.post("/{item_type}/{item_key}/join")
async def join_community_item(
    item_type: Literal["challenge", "event"] = Path(),
    item_key: str = Path(min_length=2, max_length=80),
    current_user: dict = Depends(get_current_user),
):
    if item_key not in _catalogue_keys(item_type):
        raise HTTPException(404, "That challenge or event is not available.")

    user_id = current_user["user_id"]
    now = datetime.now(timezone.utc).isoformat()
    supabase = get_supabase()
    try:
        existing = (
            supabase.table("athlete_community_memberships")
            .select("id, status, joined_at")
            .eq("user_id", user_id)
            .eq("item_type", item_type)
            .eq("item_key", item_key)
            .limit(1)
            .execute()
        )
        rows = existing.data or []
        if rows and rows[0].get("status") == "active":
            return {"joined": True, "already_joined": True, "membership": rows[0]}

        if rows:
            saved = (
                supabase.table("athlete_community_memberships")
                .update({"status": "active", "joined_at": now, "updated_at": now})
                .eq("id", rows[0]["id"])
                .eq("user_id", user_id)
                .execute()
            )
        else:
            saved = (
                supabase.table("athlete_community_memberships")
                .insert({
                    "user_id": user_id,
                    "item_type": item_type,
                    "item_key": item_key,
                    "status": "active",
                    "joined_at": now,
                    "updated_at": now,
                })
                .execute()
            )
    except Exception as exc:
        raise HTTPException(
            503,
            "Your participation could not be saved. Verify the community migration and retry.",
        ) from exc

    if not saved.data:
        raise HTTPException(500, "Your participation was not saved.")
    return {"joined": True, "already_joined": False, "membership": saved.data[0]}


@router.delete("/{item_type}/{item_key}/join")
async def leave_community_item(
    item_type: Literal["challenge", "event"] = Path(),
    item_key: str = Path(min_length=2, max_length=80),
    current_user: dict = Depends(get_current_user),
):
    if item_key not in _catalogue_keys(item_type):
        raise HTTPException(404, "That challenge or event is not available.")
    try:
        response = (
            get_supabase().table("athlete_community_memberships")
            .update({"status": "cancelled", "updated_at": datetime.now(timezone.utc).isoformat()})
            .eq("user_id", current_user["user_id"])
            .eq("item_type", item_type)
            .eq("item_key", item_key)
            .eq("status", "active")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(503, "Your participation could not be updated.") from exc
    return {"left": bool(response.data)}
