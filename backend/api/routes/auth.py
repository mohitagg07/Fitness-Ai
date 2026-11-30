"""
VYRN — Authentication routes.

Email confirmation is enforced by Supabase. When Supabase returns a user
without a session, the account exists but is not yet allowed into VYRN:
the app receives a verification-pending response and no VYRN access token.
"""
import asyncio
import hashlib
import logging
import secrets
import threading
import time
from typing import Literal
from urllib.parse import parse_qs, urlencode, urlsplit

from pydantic import BaseModel, Field

from fastapi import APIRouter, Depends, HTTPException, Response, status

from schemas.models import (
    RegisterRequest,
    RegisterResponse,
    LoginRequest,
    TokenResponse,
)
from core.config import get_settings
from core.security import create_access_token, get_current_user
from db.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Authentication"])


class OAuthStartRequest(BaseModel):
    provider: Literal["google", "apple"]


class OAuthExchangeRequest(BaseModel):
    flow_id: str
    client_nonce: str
    callback_url: str


class PasswordResetRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)


class PasswordUpdateRequest(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)


# Supabase's PKCE verifier lives inside the GoTrue client that starts the
# flow. Keep that client bound to a short-lived, unguessable flow ID until the
# app returns the authorization code. The client nonce is returned only to
# the initiating app and is never placed in the deep link.
_OAUTH_FLOWS: dict[str, dict] = {}
_OAUTH_LOCK = threading.Lock()
_OAUTH_FLOW_TTL_SECONDS = 300
# Email links need more time to arrive and be opened than a browser OAuth handoff.
_PASSWORD_RESET_FLOW_TTL_SECONDS = 900
_OAUTH_FLOW_LIMIT = 256


def _prune_oauth_flows(now: float | None = None) -> None:
    timestamp = now if now is not None else time.time()
    expired = [
        key for key, value in _OAUTH_FLOWS.items()
        if float(value.get("expires_at", 0)) <= timestamp
    ]
    for key in expired:
        _OAUTH_FLOWS.pop(key, None)

# Keep this below the mobile auth request timeout. A timeout in run_in_executor
# cannot stop the underlying network thread, so avoid an unnecessarily short
# limit that can make a successful signup look like a failed one.
_SUPABASE_TIMEOUT = 25
_settings = get_settings()


def _check_supabase_env():
    """Raise a clear 503 if required Supabase environment variables are missing."""
    try:
        return get_supabase()
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Auth service not configured. Contact support.",
        ) from exc


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(payload: RegisterRequest, response: Response):
    sb = _check_supabase_env()
    email = payload.email.strip().lower()
    full_name = payload.full_name.strip()

    try:
        res = await asyncio.wait_for(
            asyncio.get_event_loop().run_in_executor(
                None,
                lambda: sb.auth.sign_up(
                    {
                        "email": email,
                        "password": payload.password,
                        "options": {
                            "email_redirect_to": _settings.auth_email_redirect_url,
                            "data": {"full_name": full_name},
                        },
                    }
                ),
            ),
            timeout=_SUPABASE_TIMEOUT,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Supabase signup timed out. Your account may still have been created; "
                "check your inbox before trying again."
            ),
        ) from exc
    except Exception as exc:
        message = str(exc).lower()
        if "already registered" in message or "already exists" in message:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "This email is already registered. Sign in, or check your inbox "
                    "for an earlier confirmation email."
                ),
            ) from exc
        logger.exception("Supabase signup failed")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Registration could not be completed. Please check your details and try again.",
        ) from exc

    user = getattr(res, "user", None)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Registration could not be completed. Supabase returned no user.",
        )

    # Create the profile row now so FK-backed app features have a profile as
    # soon as the user verifies and signs in. This uses the backend service key.
    try:
        await asyncio.wait_for(
            asyncio.get_event_loop().run_in_executor(
                None,
                lambda: sb.table("profiles")
                .upsert(
                    {"id": user.id, "full_name": full_name},
                    on_conflict="id",
                )
                .execute(),
            ),
            timeout=_SUPABASE_TIMEOUT,
        )
    except asyncio.TimeoutError:
        logger.warning("Profile upsert timed out for new user %s", user.id)
    except Exception:
        logger.exception("Profile upsert failed for new user %s", user.id)

    # Supabase returns a user but NO session when Confirm email is enabled.
    # Never mint our own API token in that state: doing so would bypass the
    # email-verification requirement enforced by Supabase's password login.
    if getattr(res, "session", None) is None:
        response.status_code = status.HTTP_202_ACCEPTED
        return RegisterResponse(
            verification_required=True,
            message=(
                "We sent a confirmation link to your email. Open it on the phone "
                "where VYRN is installed. Once VYRN opens and confirms your address, "
                "return here and sign in."
            ),
            user_id=str(user.id),
        )

    token = create_access_token({"sub": user.id, "email": email})
    return RegisterResponse(
        verification_required=False,
        message="Your account is ready.",
        access_token=token,
        user_id=str(user.id),
    )


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest):
    sb = _check_supabase_env()
    email = payload.email.strip().lower()

    try:
        res = await asyncio.wait_for(
            asyncio.get_event_loop().run_in_executor(
                None,
                lambda: sb.auth.sign_in_with_password(
                    {"email": email, "password": payload.password}
                ),
            ),
            timeout=_SUPABASE_TIMEOUT,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication timed out. Please try again.",
        ) from exc
    except Exception as exc:
        message = str(exc).lower().replace("_", " ")
        if "email not confirmed" in message or "email is not confirmed" in message:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Please confirm your email address using the link we sent before signing in.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        ) from exc

    user = getattr(res, "user", None)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token({"sub": user.id, "email": user.email or email})
    return TokenResponse(access_token=token, user_id=str(user.id))



@router.post("/oauth/start")
async def start_oauth(payload: OAuthStartRequest):
    """Start a Supabase PKCE OAuth flow for Google or Apple."""
    sb = _check_supabase_env()
    flow_id = secrets.token_urlsafe(24)
    client_nonce = secrets.token_urlsafe(32)
    redirect = _settings.auth_email_redirect_url + (
        "&" if "?" in _settings.auth_email_redirect_url else "?"
    ) + urlencode({"oauth_flow_id": flow_id})

    try:
        response = await asyncio.wait_for(
            asyncio.get_event_loop().run_in_executor(
                None,
                lambda: sb.auth.sign_in_with_oauth({
                    "provider": payload.provider,
                    "options": {"redirect_to": redirect},
                }),
            ),
            timeout=_SUPABASE_TIMEOUT,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(503, "The sign-in provider did not respond in time. Please try again.") from exc
    except Exception as exc:
        logger.exception("OAuth start failed for provider %s", payload.provider)
        raise HTTPException(
            503,
            "This sign-in provider is not available. Check that it is enabled in Supabase Auth and try again.",
        ) from exc

    authorization_url = getattr(response, "url", None)
    if not authorization_url:
        authorization_url = getattr(getattr(response, "data", None), "url", None)
    if not authorization_url or not str(authorization_url).startswith("https://"):
        raise HTTPException(503, "The sign-in provider did not return a secure authorization URL.")

    with _OAUTH_LOCK:
        _prune_oauth_flows()
        if len(_OAUTH_FLOWS) >= _OAUTH_FLOW_LIMIT:
            oldest = min(_OAUTH_FLOWS, key=lambda key: _OAUTH_FLOWS[key]["created_at"])
            _OAUTH_FLOWS.pop(oldest, None)
        _OAUTH_FLOWS[flow_id] = {
            "client": sb,
            "provider": payload.provider,
            "purpose": "oauth",
            "nonce_hash": hashlib.sha256(client_nonce.encode("utf-8")).hexdigest(),
            "created_at": time.time(),
            "expires_at": time.time() + _OAUTH_FLOW_TTL_SECONDS,
        }

    return {
        "authorization_url": str(authorization_url),
        "flow_id": flow_id,
        "client_nonce": client_nonce,
        "expires_in": _OAUTH_FLOW_TTL_SECONDS,
    }


@router.post("/oauth/exchange")
async def exchange_oauth(payload: OAuthExchangeRequest):
    """Exchange the returned PKCE code and issue a VYRN API token."""
    parsed = urlsplit(payload.callback_url)
    if parsed.scheme != "vyrn" or parsed.netloc != "auth" or parsed.path != "/callback":
        raise HTTPException(400, "The authentication callback URL is not valid.")
    query = parse_qs(parsed.query)
    if query.get("oauth_flow_id", [None])[0] != payload.flow_id:
        raise HTTPException(400, "The authentication flow does not match this callback.")
    if not query.get("code", [None])[0]:
        raise HTTPException(400, "The provider callback did not contain an authorization code.")

    with _OAUTH_LOCK:
        _prune_oauth_flows()
        flow = _OAUTH_FLOWS.get(payload.flow_id)
    if not flow:
        raise HTTPException(410, "This sign-in attempt expired. Please start again.")
    supplied_hash = hashlib.sha256(payload.client_nonce.encode("utf-8")).hexdigest()
    if not secrets.compare_digest(supplied_hash, str(flow.get("nonce_hash", ""))):
        raise HTTPException(401, "This sign-in callback does not belong to the device that started it.")

    sb = flow["client"]
    try:
        await asyncio.wait_for(
            asyncio.get_event_loop().run_in_executor(
                None,
                lambda: sb.auth.initialize_from_url(payload.callback_url),
            ),
            timeout=_SUPABASE_TIMEOUT,
        )
        session = sb.auth.get_session()
        supabase_access_token = getattr(session, "access_token", None)
        if not supabase_access_token:
            raise RuntimeError("Supabase did not establish an authenticated session.")
        user_response = await asyncio.wait_for(
            asyncio.get_event_loop().run_in_executor(
                None,
                lambda: sb.auth.get_user(supabase_access_token),
            ),
            timeout=_SUPABASE_TIMEOUT,
        )
        user = getattr(user_response, "user", None)
        if not user:
            raise RuntimeError("The provider session did not resolve to a Supabase user.")

        user_id = str(user.id)
        email = str(getattr(user, "email", "") or "")
        metadata = getattr(user, "user_metadata", None) or {}
        full_name = (
            metadata.get("full_name")
            or metadata.get("name")
            or metadata.get("display_name")
            or (email.split("@", 1)[0] if email else "Athlete")
        )
        # Use a fresh service-role client for the FK-backed profile upsert.
        db = get_supabase()
        db.table("profiles").upsert(
            {"id": user_id, "full_name": str(full_name)[:120]},
            on_conflict="id",
        ).execute()
        password_reset = flow.get("purpose") == "password_reset"
        token_payload = {"sub": user_id, "email": email}
        if password_reset:
            token_payload["auth_purpose"] = "password_reset"
        token = create_access_token(token_payload)
    except asyncio.TimeoutError as exc:
        raise HTTPException(503, "The sign-in confirmation timed out. Please retry the sign-in flow.") from exc
    except Exception as exc:
        logger.exception("OAuth callback exchange failed for flow %s", payload.flow_id)
        raise HTTPException(401, "The provider sign-in could not be verified. Please try again.") from exc
    finally:
        # An authorization code can be exchanged only once. Drop the verifier
        # after every exchange attempt, including failures.
        with _OAUTH_LOCK:
            _OAUTH_FLOWS.pop(payload.flow_id, None)

    return {
        "access_token": token,
        "user_id": user_id,
        "email": email,
        "full_name": str(full_name)[:120],
        "password_reset": password_reset,
    }



@router.post("/password/reset/request")
async def request_password_reset(payload: PasswordResetRequest):
    """Send a password-reset link without revealing whether an account exists."""
    sb = _check_supabase_env()
    flow_id = secrets.token_urlsafe(24)
    client_nonce = secrets.token_urlsafe(32)
    redirect = _settings.auth_email_redirect_url + (
        "&" if "?" in _settings.auth_email_redirect_url else "?"
    ) + urlencode({"oauth_flow_id": flow_id, "auth_flow_type": "recovery"})
    try:
        await asyncio.wait_for(
            asyncio.get_event_loop().run_in_executor(
                None,
                lambda: sb.auth.reset_password_for_email(
                    payload.email.strip().lower(),
                    {"redirect_to": redirect},
                ),
            ),
            timeout=_SUPABASE_TIMEOUT,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(503, "The reset request timed out. Please try again.") from exc
    except Exception as exc:
        logger.exception("Password reset email could not be requested")
        raise HTTPException(503, "The reset email could not be sent. Please try again.") from exc

    with _OAUTH_LOCK:
        _prune_oauth_flows()
        if len(_OAUTH_FLOWS) >= _OAUTH_FLOW_LIMIT:
            oldest = min(_OAUTH_FLOWS, key=lambda key: _OAUTH_FLOWS[key]["created_at"])
            _OAUTH_FLOWS.pop(oldest, None)
        _OAUTH_FLOWS[flow_id] = {
            "client": sb,
            "provider": "email",
            "purpose": "password_reset",
            "nonce_hash": hashlib.sha256(client_nonce.encode("utf-8")).hexdigest(),
            "created_at": time.time(),
            "expires_at": time.time() + _PASSWORD_RESET_FLOW_TTL_SECONDS,
        }

    # Supabase deliberately returns the same success result for an existing
    # and unknown address. Keep the response equally generic.
    return {
        "message": "If an account exists for this address, a password reset link has been sent.",
        "flow_id": flow_id,
        "client_nonce": client_nonce,
        "expires_in": _PASSWORD_RESET_FLOW_TTL_SECONDS,
    }


@router.post("/password/reset/complete")
async def complete_password_reset(
    payload: PasswordUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    """Update the authenticated user's password after the PKCE recovery callback."""
    if current_user.get("auth_purpose") != "password_reset":
        raise HTTPException(403, "Request a fresh password-reset link before changing your password.")

    user_id = str(current_user["user_id"])
    try:
        result = get_supabase().auth.admin.update_user_by_id(
            user_id,
            {"password": payload.new_password},
        )
        if not getattr(result, "user", None) and not getattr(result, "data", None):
            raise RuntimeError("Supabase did not confirm the password update.")
    except Exception as exc:
        logger.exception("Password update failed for user %s", user_id)
        raise HTTPException(400, "Your new password could not be saved. Request a fresh reset link and try again.") from exc
    # Rotate the one-purpose reset token to an ordinary VYRN session so the
    # reset capability cannot be reused after a successful password change.
    access_token = create_access_token({
        "sub": user_id,
        "email": str(current_user.get("email", "")),
    })
    return {"updated": True, "access_token": access_token}
