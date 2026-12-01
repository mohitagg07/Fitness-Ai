from datetime import date

import pytest

from services.community_groups import (
    build_group_leaderboard,
    hash_invite_code,
    normalize_display_name,
    normalize_group_name,
)


def test_invite_code_is_stored_as_a_one_way_hash():
    code = "AB12CD34EF"
    digest = hash_invite_code(code)
    assert digest != code
    assert digest == hash_invite_code(code.lower())
    assert len(digest) == 64


@pytest.mark.parametrize("value", ["short", "12345678901", "bad-code-!!"])
def test_invalid_invite_codes_are_rejected(value):
    with pytest.raises(ValueError):
        hash_invite_code(value)


def test_group_leaderboard_includes_only_opted_in_aliases_and_completed_sessions():
    members = [
        {"user_id": "u1", "display_name": "Lift One", "show_on_leaderboard": True},
        {"user_id": "u2", "display_name": "Private Athlete", "show_on_leaderboard": False},
        {"user_id": "u3", "display_name": "Lift Three", "show_on_leaderboard": True},
    ]
    sessions = [
        {"user_id": "u1", "session_date": "2026-11-28", "completed": True},
        {"user_id": "u1", "session_date": "2026-11-29", "completed": True},
        {"user_id": "u1", "session_date": "2026-11-30", "completed": False},
        {"user_id": "u2", "session_date": "2026-11-30", "completed": True},
        {"user_id": "u3", "session_date": "2026-11-29", "completed": True},
        {"user_id": "u3", "session_date": "2026-10-31", "completed": True},
    ]

    result = build_group_leaderboard(
        members,
        sessions,
        date(2026, 11, 1),
        date(2026, 11, 30),
    )

    assert result == [
        {"display_name": "Lift One", "sessions_completed": 2, "active_days": 2, "rank": 1},
        {"display_name": "Lift Three", "sessions_completed": 1, "active_days": 1, "rank": 2},
    ]
    assert all("user_id" not in row for row in result)
    assert all("email" not in row for row in result)


def test_group_names_and_display_names_are_normalized():
    assert normalize_group_name("  Early   Birds  ") == "Early Birds"
    assert normalize_display_name("  Lift   Buddy  ") == "Lift Buddy"
    assert normalize_display_name("", "Athlete") == "Athlete"


@pytest.mark.asyncio
async def test_group_owner_leave_uses_one_atomic_database_transition(monkeypatch):
    from api.routes import community

    class RpcResponse:
        data = {
            "left": True,
            "group_closed": False,
            "new_owner_user_id": "next-owner",
        }

    class RpcCall:
        def execute(self):
            return RpcResponse()

    class FakeSupabase:
        calls = []

        def rpc(self, function_name, params):
            self.calls.append((function_name, params))
            return RpcCall()

    fake = FakeSupabase()
    monkeypatch.setattr(community, "get_supabase", lambda: fake)

    result = await community.leave_community_group(
        "group-123", {"user_id": "current-owner"}
    )

    assert result == {
        "left": True,
        "group_closed": False,
        "new_owner_user_id": "next-owner",
    }
    assert fake.calls == [(
        "leave_community_group_atomic",
        {"p_group_id": "group-123", "p_user_id": "current-owner"},
    )]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("reason", "status_code"),
    [("group_not_found", 404), ("not_member", 403)],
)
async def test_group_leave_maps_membership_errors(monkeypatch, reason, status_code):
    from api.routes import community
    from fastapi import HTTPException

    class RpcResponse:
        data = {"left": False, "group_closed": False, "reason": reason}

    class RpcCall:
        def execute(self):
            return RpcResponse()

    class FakeSupabase:
        def rpc(self, *_args, **_kwargs):
            return RpcCall()

    monkeypatch.setattr(community, "get_supabase", lambda: FakeSupabase())

    with pytest.raises(HTTPException) as error:
        await community.leave_community_group("group-123", {"user_id": "user-1"})
    assert error.value.status_code == status_code
