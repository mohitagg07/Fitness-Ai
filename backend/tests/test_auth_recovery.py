from types import SimpleNamespace
import asyncio

import pytest
from fastapi import HTTPException


def test_authenticated_context_preserves_password_reset_purpose(monkeypatch) -> None:
    from core import security

    monkeypatch.setattr(security, "validate_secret_key", lambda _value: "test-signing-key")
    monkeypatch.setattr(
        security.jwt,
        "decode",
        lambda *_args, **_kwargs: {
            "sub": "athlete-1",
            "email": "athlete@example.com",
            "auth_purpose": "password_reset",
        },
    )

    async def ensure_profile(_user_id: str) -> None:
        return None

    monkeypatch.setattr(security, "_ensure_profile_exists", ensure_profile)

    current_user = asyncio.run(security.get_current_user("signed-reset-token"))

    assert current_user == {
        "user_id": "athlete-1",
        "email": "athlete@example.com",
        "auth_purpose": "password_reset",
    }


def test_password_update_rejects_normal_access_tokens(monkeypatch) -> None:
    from api.routes import auth as auth_routes

    monkeypatch.setattr(
        auth_routes,
        "get_supabase",
        lambda: (_ for _ in ()).throw(AssertionError("Supabase must not be called")),
    )
    with pytest.raises(HTTPException) as error:
        asyncio.run(
            auth_routes.complete_password_reset(
                auth_routes.PasswordUpdateRequest(new_password="StrongPass123"),
                {"user_id": "athlete-1", "email": "athlete@example.com"},
            )
        )
    assert error.value.status_code == 403


def test_password_update_rotates_recovery_token_after_success(monkeypatch) -> None:
    from api.routes import auth as auth_routes

    captured: dict = {}

    def update_user_by_id(user_id: str, payload: dict):
        captured["user_id"] = user_id
        captured["payload"] = payload
        return SimpleNamespace(user=SimpleNamespace(id=user_id))

    fake_supabase = SimpleNamespace(
        auth=SimpleNamespace(
            admin=SimpleNamespace(update_user_by_id=update_user_by_id)
        )
    )
    monkeypatch.setattr(auth_routes, "get_supabase", lambda: fake_supabase)
    monkeypatch.setattr(
        auth_routes,
        "create_access_token",
        lambda payload: captured.update({"token_payload": payload}) or "normal-access-token",
    )

    result = asyncio.run(
        auth_routes.complete_password_reset(
            auth_routes.PasswordUpdateRequest(new_password="StrongPass123"),
            {
                "user_id": "athlete-1",
                "email": "athlete@example.com",
                "auth_purpose": "password_reset",
            },
        )
    )

    assert captured["user_id"] == "athlete-1"
    assert captured["payload"] == {"password": "StrongPass123"}
    assert captured["token_payload"] == {
        "sub": "athlete-1",
        "email": "athlete@example.com",
    }
    assert result == {"updated": True, "access_token": "normal-access-token"}
