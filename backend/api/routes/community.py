"""Authenticated VYRN challenges and self-guided event participation."""
from datetime import date, datetime, time, timedelta, timezone
from secrets import choice
from string import ascii_uppercase, digits
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, Field

from core.security import get_current_user
from db.supabase_client import get_supabase
from services.community import CHALLENGES, EVENTS, build_community_feed
from services.community_groups import (
    build_group_leaderboard, hash_invite_code, normalize_display_name, normalize_group_name,
)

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


class GroupCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=48)
    display_name: str | None = Field(default=None, max_length=40)


class GroupJoinRequest(BaseModel):
    invite_code: str = Field(min_length=10, max_length=10)
    display_name: str | None = Field(default=None, max_length=40)


class GroupVisibilityRequest(BaseModel):
    show_on_leaderboard: bool
    display_name: str | None = Field(default=None, max_length=40)


def _load_group_for_member(supabase, group_id: str, user_id: str) -> dict:
    group = (
        supabase.table("community_groups")
        .select("id, name, owner_user_id, is_active, created_at")
        .eq("id", group_id)
        .eq("is_active", True)
        .limit(1)
        .execute()
    )
    if not group.data:
        raise HTTPException(404, "Training group not found.")
    membership = (
        supabase.table("community_group_members")
        .select("id, role, display_name, show_on_leaderboard, joined_at")
        .eq("group_id", group_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not membership.data:
        raise HTTPException(403, "Join this invite-only group before viewing its details.")
    return {"group": group.data[0], "membership": membership.data[0]}


@router.get("/groups")
async def list_community_groups(current_user: dict = Depends(get_current_user)):
    user_id = current_user["user_id"]
    try:
        sb = get_supabase()
        member_rows = (
            sb.table("community_group_members")
            .select("group_id, role, display_name, show_on_leaderboard, joined_at")
            .eq("user_id", user_id)
            .execute()
        ).data or []
        group_ids = [row["group_id"] for row in member_rows]
        if not group_ids:
            return {"groups": []}
        groups = (
            sb.table("community_groups")
            .select("id, name, owner_user_id, created_at")
            .in_("id", group_ids)
            .eq("is_active", True)
            .execute()
        ).data or []
        group_by_id = {str(row["id"]): row for row in groups}
        count_rows = (
            sb.table("community_group_members")
            .select("group_id")
            .in_("group_id", group_ids)
            .execute()
        ).data or []
        counts: dict[str, int] = {}
        for row in count_rows:
            key = str(row["group_id"])
            counts[key] = counts.get(key, 0) + 1
        result = []
        for member in member_rows:
            group = group_by_id.get(str(member["group_id"]))
            if not group:
                continue
            result.append({
                **group,
                "role": member.get("role"),
                "display_name": member.get("display_name"),
                "show_on_leaderboard": bool(member.get("show_on_leaderboard")),
                "member_count": counts.get(str(member["group_id"]), 0),
            })
        return {"groups": result}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "Training groups are unavailable. Verify MIGRATION_v19_community_groups.sql.") from exc


@router.post("/groups")
async def create_community_group(
    payload: GroupCreateRequest,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["user_id"]
    try:
        name = normalize_group_name(payload.name)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

    sb = get_supabase()
    invite_code = "".join(choice(ascii_uppercase + digits) for _ in range(10))
    try:
        created = sb.table("community_groups").insert({
            "name": name,
            "owner_user_id": user_id,
            "invite_code_hash": hash_invite_code(invite_code),
            "is_active": True,
        }).execute()
        if not created.data:
            raise RuntimeError("Group insert returned no row.")
        group = created.data[0]
        profile = (
            sb.table("profiles")
            .select("full_name")
            .eq("id", user_id)
            .limit(1)
            .execute()
        ).data or []
        fallback = (profile[0].get("full_name") if profile else None) or "Athlete"
        display_name = normalize_display_name(payload.display_name, fallback)
        member = sb.table("community_group_members").insert({
            "group_id": group["id"],
            "user_id": user_id,
            "display_name": display_name,
            "role": "owner",
            "show_on_leaderboard": False,
        }).execute()
        if not member.data:
            raise RuntimeError("Owner membership insert returned no row.")
    except Exception as exc:
        # Avoid leaving an orphaned group if its owner membership fails.
        try:
            if "group" in locals():
                sb.table("community_groups").delete().eq("id", group["id"]).eq("owner_user_id", user_id).execute()
        except Exception:
            pass
        raise HTTPException(503, "The group could not be created. Verify migration v19 and retry.") from exc
    return {
        "group": {"id": group["id"], "name": group["name"], "role": "owner", "member_count": 1},
        "invite_code": invite_code,
        "invite_code_note": "Copy this code now. Only its hash is stored; it cannot be retrieved later.",
    }


@router.post("/groups/join")
async def join_community_group(
    payload: GroupJoinRequest,
    current_user: dict = Depends(get_current_user),
):
    try:
        code_hash = hash_invite_code(payload.invite_code)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    sb = get_supabase()
    user_id = current_user["user_id"]
    try:
        groups = (
            sb.table("community_groups")
            .select("id, name, is_active")
            .eq("invite_code_hash", code_hash)
            .eq("is_active", True)
            .limit(1)
            .execute()
        ).data or []
        if not groups:
            raise HTTPException(404, "That invite code is invalid or the group has been closed.")
        group = groups[0]
        existing = (
            sb.table("community_group_members")
            .select("id")
            .eq("group_id", group["id"])
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        ).data or []
        if existing:
            return {"joined": True, "already_member": True, "group": {"id": group["id"], "name": group["name"]}}
        profile = (
            sb.table("profiles").select("full_name").eq("id", user_id).limit(1).execute()
        ).data or []
        fallback = (profile[0].get("full_name") if profile else None) or "Athlete"
        member = sb.table("community_group_members").insert({
            "group_id": group["id"],
            "user_id": user_id,
            "display_name": normalize_display_name(payload.display_name, fallback),
            "role": "member",
            "show_on_leaderboard": False,
        }).execute()
        if not member.data:
            raise RuntimeError("Membership insert returned no row.")
        return {"joined": True, "already_member": False, "group": {"id": group["id"], "name": group["name"]}}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "Group membership could not be saved. Please retry.") from exc


@router.patch("/groups/{group_id}/visibility")
async def update_community_group_visibility(
    group_id: str,
    payload: GroupVisibilityRequest,
    current_user: dict = Depends(get_current_user),
):
    sb = get_supabase()
    user_id = current_user["user_id"]
    try:
        _load_group_for_member(sb, group_id, user_id)
        changes = {"show_on_leaderboard": payload.show_on_leaderboard}
        if payload.display_name is not None:
            changes["display_name"] = normalize_display_name(payload.display_name)
        saved = (
            sb.table("community_group_members")
            .update(changes)
            .eq("group_id", group_id)
            .eq("user_id", user_id)
            .execute()
        )
        return {"updated": bool(saved.data), **changes}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "Your group privacy settings could not be saved.") from exc


@router.get("/groups/{group_id}/leaderboard")
async def get_community_group_leaderboard(
    group_id: str,
    period: Literal["week", "month"] = "week",
    timezone_name: str = "UTC",
    current_user: dict = Depends(get_current_user),
):
    try:
        zone = ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError as exc:
        raise HTTPException(422, "Use a valid IANA timezone name.") from exc
    today = datetime.now(zone).date()
    if period == "week":
        start_date = today - timedelta(days=today.weekday())
    else:
        start_date = today.replace(day=1)
    sb = get_supabase()
    user_id = current_user["user_id"]
    try:
        loaded = _load_group_for_member(sb, group_id, user_id)
        members = (
            sb.table("community_group_members")
            .select("user_id, display_name, show_on_leaderboard")
            .eq("group_id", group_id)
            .execute()
        ).data or []
        opted_in = [row for row in members if row.get("show_on_leaderboard") is True]
        user_ids = [row["user_id"] for row in opted_in]
        sessions = []
        if user_ids:
            sessions = (
                sb.table("workout_sessions")
                .select("user_id, session_date, completed")
                .in_("user_id", user_ids)
                .eq("completed", True)
                .gte("session_date", start_date.isoformat())
                .lte("session_date", today.isoformat())
                .execute()
            ).data or []
        leaderboard = build_group_leaderboard(members, sessions, start_date, today)
        return {
            "group": {"id": loaded["group"]["id"], "name": loaded["group"]["name"]},
            "period": period,
            "start_date": start_date.isoformat(),
            "end_date": today.isoformat(),
            "member_count": len(members),
            "opted_in_count": len(opted_in),
            "my_leaderboard_opt_in": bool(loaded["membership"].get("show_on_leaderboard")),
            "leaderboard": leaderboard,
            "privacy": "Only members who opt in appear. Scores use completed workout counts and active days; no body metrics, nutrition logs or emails are shown.",
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "This group leaderboard is temporarily unavailable.") from exc


@router.post("/groups/{group_id}/invite-code")
async def rotate_community_group_invite_code(
    group_id: str,
    current_user: dict = Depends(get_current_user),
):
    sb = get_supabase()
    user_id = current_user["user_id"]
    try:
        loaded = _load_group_for_member(sb, group_id, user_id)
        if loaded["group"].get("owner_user_id") != user_id:
            raise HTTPException(403, "Only the group owner can rotate its invite code.")
        invite_code = "".join(choice(ascii_uppercase + digits) for _ in range(10))
        sb.table("community_groups").update({
            "invite_code_hash": hash_invite_code(invite_code),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }).eq("id", group_id).eq("owner_user_id", user_id).execute()
        return {"invite_code": invite_code, "invite_code_note": "Copy this new code now. The previous code is no longer valid."}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "The invite code could not be rotated.") from exc


@router.delete("/groups/{group_id}/membership")
async def leave_community_group(
    group_id: str,
    current_user: dict = Depends(get_current_user),
):
    sb = get_supabase()
    user_id = current_user["user_id"]
    try:
        loaded = _load_group_for_member(sb, group_id, user_id)
        members = (
            sb.table("community_group_members")
            .select("user_id, role, joined_at")
            .eq("group_id", group_id)
            .execute()
        ).data or []
        if loaded["group"].get("owner_user_id") == user_id:
            others = sorted(
                [row for row in members if row.get("user_id") != user_id],
                key=lambda row: str(row.get("joined_at") or ""),
            )
            if others:
                successor = others[0]["user_id"]
                sb.table("community_groups").update({
                    "owner_user_id": successor,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }).eq("id", group_id).eq("owner_user_id", user_id).execute()
                sb.table("community_group_members").update({"role": "owner"}).eq(
                    "group_id", group_id
                ).eq("user_id", successor).execute()
            else:
                sb.table("community_groups").delete().eq("id", group_id).eq("owner_user_id", user_id).execute()
                return {"left": True, "group_closed": True}
        removed = (
            sb.table("community_group_members")
            .delete()
            .eq("group_id", group_id)
            .eq("user_id", user_id)
            .execute()
        )
        return {"left": bool(removed.data), "group_closed": False}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "You could not leave this group. Please retry.") from exc
