"""
AI Coach route — chat endpoint backed by the LangGraph coach_agent.
main.py mounts this at prefix="/api/coach".

CHANGE: Injects prior_messages from conversation history into run_coach()
so the LLM has genuine session continuity without the user re-explaining context.
"""
import asyncio
import json
import logging
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from schemas.models import ChatMessage, ChatResponse

logger = logging.getLogger(__name__)
from core.security import get_current_user
from db.supabase_client import (
    get_supabase,
    get_full_user_context,
    upsert_agent_state,
    save_conversation_message,
)
from services.athlete_context import build_athlete_context
from services.decision_run_store import get_latest_decision_run
from agents.coach_agent import run_coach
from db.memory_client import MEMORY_SESSION_ID

router = APIRouter(tags=["AI Coach"])


async def _profile_with_daily_mission_context(user_id: str, athlete_context) -> dict:
    """Attach today's saved Mission run as read-only Coach context."""
    profile = dict(athlete_context.profile or {})
    profile["timezone"] = athlete_context.timezone_name
    run = await asyncio.to_thread(
        get_latest_decision_run, user_id, athlete_context.local_date
    )
    if not run:
        profile["daily_mission_context"] = None
        return profile

    payload = run.get("decision_payload") or {}
    profile["daily_mission_context"] = {
        "decision_run_id": run.get("id"),
        "local_date": run.get("local_date"),
        "timezone_name": run.get("timezone_name"),
        "graph_version": run.get("graph_version"),
        "status": run.get("status"),
        "workout": payload.get("workout"),
        "recovery": payload.get("recovery"),
        "nutrition": payload.get("nutrition"),
        "targets": payload.get("targets"),
        "consumed": payload.get("consumed"),
        "progress": payload.get("progress"),
        "policy_events": run.get("policy_events") or [],
        "missing_inputs": run.get("missing_inputs") or [],
    }
    return profile


def _load_prior_messages(
    user_id: str,
    limit: int = 10,
    session_id: str | None = None,
) -> list:
    """Load recent user-owned coach turns, optionally scoped to an explicit chat session.

    The main Coach screen uses one persistent thread (session_id=None). The
    optional filter is retained for future explicitly separate conversations.
    It must never be inferred from a workout session identifier.
    """
    try:
        sb = get_supabase()
        query = (
            sb.table("ai_conversations")
            .select("role,content,metadata")
            .eq("user_id", user_id)
            .or_(f"session_id.is.null,session_id.neq.{MEMORY_SESSION_ID}")
        )
        if session_id is not None:
            query = query.eq("session_id", session_id)
        res = (
            query.order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        # Reverse so oldest-first, which is the natural conversation order
        return list(reversed(res.data or []))
    except Exception:
        return []


# Workout recommendations are proposals. The versioned training-plan API
# is the only path that can make a Coach-generated plan active, and it requires
# an explicit athlete approval call.

@router.post("/chat", response_model=ChatResponse)
async def chat(
    payload: ChatMessage,
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["user_id"]

    athlete_context = await asyncio.to_thread(
        build_athlete_context, user_id, payload.timezone
    )
    profile = await _profile_with_daily_mission_context(user_id, athlete_context)
    agent_state = athlete_context.agent_state

    # Load prior conversation for context injection
    prior_messages = await asyncio.to_thread(
        _load_prior_messages, user_id, 10, payload.session_id
    )

    try:
        result = await run_coach(
            user_message=payload.content,
            user_id=user_id,
            user_profile=profile,
            agent_state=agent_state,
            prior_messages=prior_messages,
        )
    except Exception as e:
        logger.exception(f"run_coach failed for user {user_id}: {e}")
        return JSONResponse(
            status_code=500,
            content={"detail": "VYRN couldn't process that right now. Please try again."},
        )

    try:
        await asyncio.to_thread(save_conversation_message, user_id, payload.session_id, "user", payload.content)
        await asyncio.to_thread(upsert_agent_state, user_id, result["updated_agent_state"])
        await asyncio.to_thread(
            save_conversation_message,
            user_id,
            payload.session_id,
            "assistant",
            result["reply"],
            {
                "structured_decision": result.get("structured_decision"),
                "coach_intelligence": result.get("coach_intelligence"),
            },
        )

        # Do not promote generated workouts here. Coach recommendations are
        # proposals; the athlete must save and approve a validated plan draft.
    except Exception as e:
        import logging
        logging.getLogger(__name__).error(f"Failed to persist coach conversation for user {user_id}: {e}")

    return ChatResponse(
        reply=result["reply"],
        guardrails_triggered=result["guardrails_triggered"],
        emergency=result["emergency"],
        cns_fatigue_score=result["cns_fatigue_score"],
        workout_blocks=result["workout_blocks"],
        new_prs=[],
        motivation_message=None,
        structured_decision=result.get("structured_decision"),
    )


# ─── Streaming variant ───────────────────────────────────────────────────────
# PERF: /chat above is a single request/response round trip — the client
# waits for the *entire* LangGraph pipeline (parse → guardrails → build
# workout → persist) to finish before it can render a single character of
# the reply. On a slow connection or a cold Groq call that's 2-4s of a
# blank "thinking" bubble.
#
# This endpoint runs the exact same run_coach() pipeline (so the
# deterministic-first decision engine and guardrails are untouched — the
# LLM still only phrases the rationale, nothing here changes *what* gets
# decided) but streams the resulting `reply` text back over SSE in small
# chunks as soon as it's computed, followed by one final `event: done`
# frame carrying the rest of the structured payload (workout_blocks,
# structured_decision, cns_fatigue_score, guardrails). The frontend can
# then render the reply progressively (a typing effect) instead of one
# flash-in of the full paragraph, and — just as importantly — the
# connection's headers/first bytes arrive immediately, so slow/lossy
# mobile networks show *something* moving right away instead of a
# frozen spinner that looks identical to "the request died".
#
# NOTE: this is chunk-level (post-hoc) streaming — the full reply string
# is already known before the first chunk is sent, since it comes out of
# one LangGraph invocation rather than a token-by-token generator. True
# token streaming would mean refactoring the graph's final node to call
# ChatGroq(streaming=True) and yielding tokens through the graph, which
# is a larger change to agents/coach_agent.py than this pass covers. This
# still gives the real, measurable perceived-latency win described above.
def _sse_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


async def _stream_coach_reply(payload: ChatMessage, user_id: str):
    try:
        athlete_context = await asyncio.to_thread(
            build_athlete_context, user_id, payload.timezone
        )
        profile = await _profile_with_daily_mission_context(user_id, athlete_context)
        agent_state = athlete_context.agent_state
        prior_messages = await asyncio.to_thread(
            _load_prior_messages, user_id, 10, payload.session_id
        )

        try:
            result = await run_coach(
                user_message=payload.content,
                user_id=user_id,
                user_profile=profile,
                agent_state=agent_state,
                prior_messages=prior_messages,
            )
        except Exception as e:
            logger.exception(f"run_coach failed for user {user_id}: {e}")
            yield _sse_event("error", {
                "detail": "VYRN couldn't process that right now. Please try again.",
            })
            return

        reply_text: str = result.get("reply") or ""

        # Chunk on word boundaries so partial words never render mid-token.
        # ~4 words/chunk reads at a natural "typing" cadence without making
        # the client re-render on every single word.
        words = reply_text.split(" ")
        chunk_size = 4
        for i in range(0, len(words), chunk_size):
            chunk = " ".join(words[i:i + chunk_size])
            if i + chunk_size < len(words):
                chunk += " "
            yield _sse_event("chunk", {"text": chunk})
            # Yield control back to the event loop between chunks so this
            # generator doesn't monopolize it — keeps other in-flight
            # requests (and the ASGI server's socket writes) responsive.
            await asyncio.sleep(0.02)

        try:
            await asyncio.to_thread(save_conversation_message, user_id, payload.session_id, "user", payload.content)
            await asyncio.to_thread(upsert_agent_state, user_id, result["updated_agent_state"])
            await asyncio.to_thread(
                save_conversation_message,
                user_id,
                payload.session_id,
                "assistant",
                reply_text,
                {
                "structured_decision": result.get("structured_decision"),
                "coach_intelligence": result.get("coach_intelligence"),
            },
            )

            # Plan activation is handled only by the explicit approval endpoint.
        except Exception as e:
            logger.error(f"Failed to persist coach conversation for user {user_id}: {e}")

        yield _sse_event("done", {
            "reply": reply_text,
            "guardrails_triggered": result["guardrails_triggered"],
            "emergency": result["emergency"],
            "cns_fatigue_score": result["cns_fatigue_score"],
            "workout_blocks": result["workout_blocks"],
            "structured_decision": result.get("structured_decision"),
        })
    except Exception as e:
        logger.exception(f"Streaming coach chat failed for user {user_id}: {e}")
        yield _sse_event("error", {"detail": "Something went wrong. Please try again."})


@router.post("/chat/stream")
async def chat_stream(
    payload: ChatMessage,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["user_id"]
    return StreamingResponse(
        _stream_coach_reply(payload, user_id),
        media_type="text/event-stream",
        headers={
            # Disables buffering on nginx-style proxies so chunks flush
            # immediately instead of being held until the response closes.
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@router.get("/history")
async def get_history(
    limit: int = 20,
    session_id: str | None = None,
    current_user: dict = Depends(get_current_user),
):
    try:
        sb = get_supabase()
        query = (
            sb.table("ai_conversations")
            .select("id,session_id,role,content,metadata,created_at")
            .eq("user_id", current_user["user_id"])
            .or_(f"session_id.is.null,session_id.neq.{MEMORY_SESSION_ID}")
        )
        if session_id is not None:
            query = query.eq("session_id", session_id)
        res = (
            query.order("created_at", desc=True)
            .limit(max(1, min(limit, 100)))
            .execute()
        )
        return list(reversed(res.data or []))
    except Exception as e:
        logger.exception(f"get_history failed: {e}")
        return JSONResponse(status_code=500, content={"detail": "Could not load chat history."})


@router.post("/regenerate-workout", response_model=ChatResponse)
async def regenerate_workout(
    current_user: dict = Depends(get_current_user)
):
    """
    "Regenerate" action button on WorkoutCard. Deliberately NOT a separate
    template/codepath from /chat — it runs the exact same run_coach()
    pipeline (same profile injection, same weight caps from real PRs, same
    fatigue-aware system prompt, same guardrails) with an explicit
    instruction to produce a *different* plan than whatever was last
    generated. This guarantees the regenerated workout is just as
    profile-aware as a normal chat-requested one, never a canned fallback.
    """
    user_id = current_user["user_id"]
    profile, agent_state = await asyncio.to_thread(get_full_user_context, user_id)
    prior_messages = await asyncio.to_thread(_load_prior_messages, user_id, 10)

    regenerate_prompt = (
        "Regenerate today's workout. Give me a different exercise selection "
        "than whatever you last suggested — same training goal and fatigue "
        "constraints, but vary the exercises, order, or rep scheme so this "
        "feels like a genuinely new plan, not the same one repeated."
    )

    try:
        result = await run_coach(
            user_message=regenerate_prompt,
            user_id=user_id,
            user_profile=profile,
            agent_state=agent_state,
            prior_messages=prior_messages,
        )
    except Exception as e:
        logger.exception(f"regenerate_workout run_coach failed for {user_id}: {e}")
        return JSONResponse(
            status_code=500,
            content={"detail": "Couldn't regenerate workout right now. Please try again."},
        )

    try:
        await asyncio.to_thread(save_conversation_message, user_id, None, "user", regenerate_prompt)
        await asyncio.to_thread(upsert_agent_state, user_id, result["updated_agent_state"])
        await asyncio.to_thread(
            save_conversation_message,
            user_id,
            None,
            "assistant",
            result["reply"],
            {
                "structured_decision": result.get("structured_decision"),
                "coach_intelligence": result.get("coach_intelligence"),
            },
        )
        await asyncio.to_thread(_log_timeline_event, user_id, "workout_generated", "Workout regenerated")
        # Regeneration returns a proposal; it does not activate a plan.
    except Exception as e:
        import logging
        logging.getLogger(__name__).error(f"Failed to persist regenerated workout for {user_id}: {e}")

    return ChatResponse(
        reply=result["reply"],
        guardrails_triggered=result["guardrails_triggered"],
        emergency=result["emergency"],
        cns_fatigue_score=result["cns_fatigue_score"],
        workout_blocks=result["workout_blocks"],
        new_prs=[],
        motivation_message=None,
        structured_decision=result.get("structured_decision"),
    )


@router.get("/timeline")
async def get_timeline(
    limit: int = 15,
    current_user: dict = Depends(get_current_user)
):
    """
    Compact feed of recent AI decisions for the Dashboard's "AI Timeline"
    card. Reads ai_timeline_events, which agents/routes write to directly
    as each decision happens (see _log_timeline_event in workouts.py and
    the write here in regenerate_workout) — this endpoint only reads, it
    never invents events that didn't actually happen.
    """
    sb = get_supabase()
    res = (
        sb.table("ai_timeline_events")
        .select("event_type, message, created_at")
        .eq("user_id", current_user["user_id"])
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )
    return {"events": res.data or []}


@router.get("/memory")
async def get_coach_memory(
    current_user: dict = Depends(get_current_user)
):
    """
    Backs the "Coach Memory Panel." Deliberately built ONLY from data that
    genuinely exists and is genuinely used elsewhere in the app — never
    invented placeholder preferences:
      - goal / experience_level / workout_time_preference / equipment come
        straight from `profiles`, the same row /profile/me returns and
        onboarding writes to.
      - injuries come from `injury_profiles`, the same table the Profile
        screen and the coach's safety-guardrail system both read.
      - freeform facts come from recall_all() against the real ChromaDB
        user-memory collection the coach agent's recall_memory_node
        queries on every chat turn — so what's shown here is exactly what
        the coach actually has access to, not a separate display-only copy.
    """
    user_id = current_user["user_id"]
    profile, _ = await asyncio.to_thread(get_full_user_context, user_id)

    sb = get_supabase()
    injuries_res = await asyncio.to_thread(
        lambda: sb.table("injury_profiles").select("body_part, issue_type, severity").eq("user_id", user_id).execute()
    )
    injuries = injuries_res.data or []

    try:
        from db.memory_client import recall_all
        freeform_memories = await asyncio.to_thread(recall_all, user_id)
    except Exception:
        freeform_memories = []

    return {
        "known_preferences": {
            "goal": profile.get("goal"),
            "experience_level": profile.get("experience_level"),
            "workout_time_preference": profile.get("workout_time_preference"),
            "equipment": profile.get("equipment") or [],
            "food_preference": profile.get("food_preference"),
        },
        "injuries": [
            {
                "body_part": i.get("body_part"),
                "issue_type": i.get("issue_type"),
                "severity": i.get("severity"),
            }
            for i in injuries
        ],
        "freeform_memories": freeform_memories,
    }

@router.get("/coach-timeline")
async def get_coach_timeline(
    current_user: dict = Depends(get_current_user),
):
    """
    Coach Timeline — assembles a chronological feed from:
      - personal_records (PRs achieved)
      - workout_sessions (milestones: streak starts, completions)
      - ai_timeline_events (AI decisions, rewrite triggers)
      - program_versions (program changes)

    Everything comes from tables that already exist and are already
    written to — this is assembly, not invention.
    Returned newest-first; the frontend reverses it for the timeline UI.
    """
    user_id = current_user["user_id"]
    sb = get_supabase()
    events = []

    # 1. PRs
    try:
        pr_res = (
            sb.table("personal_records")
            .select("exercise_name, weight_kg, reps, achieved_at")
            .eq("user_id", user_id)
            .order("achieved_at", desc=True)
            .limit(30)
            .execute()
        )
        for r in (pr_res.data or []):
            events.append({
                "type": "pr",
                "icon": "trophy",
                "color": "#FFD700",
                "title": f"PR — {r['exercise_name']}",
                "detail": f"{r['weight_kg']}kg × {r['reps']} reps",
                "date": r.get("achieved_at", ""),
            })
    except Exception:
        pass

    # 2. AI timeline events (decisions, rewrite triggers)
    try:
        tl_res = (
            sb.table("ai_timeline_events")
            .select("event_type, message, created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(30)
            .execute()
        )
        icon_map = {
            "workout_generated": ("barbell", "#FF9500"),
            "workout_completed": ("checkmark-circle", "#16EC06"),
            "recovery_changed": ("heart", "#FF2D55"),
            "nutrition_updated": ("nutrition", "#34C759"),
            "report_ready": ("document-text", "#5AC8FA"),
            "program_rewrite": ("git-branch", "#BF5AF2"),
        }
        for r in (tl_res.data or []):
            icon, color = icon_map.get(r.get("event_type", ""), ("flash", "#AEAEB2"))
            events.append({
                "type": r.get("event_type", "event"),
                "icon": icon,
                "color": color,
                "title": r.get("message", "AI Event"),
                "detail": None,
                "date": r.get("created_at", "")[:10],
            })
    except Exception:
        pass

    # 3. Program versions
    try:
        pv_res = (
            sb.table("program_versions")
            .select("version_number, trigger, explanation, created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(10)
            .execute()
        )
        for r in (pv_res.data or []):
            events.append({
                "type": "program_rewrite",
                "icon": "git-branch",
                "color": "#BF5AF2",
                "title": f"Program v{r['version_number']} — {r.get('trigger', 'rewrite').replace('_', ' ').title()}",
                "detail": r.get("explanation", "")[:100] + "…" if r.get("explanation") else None,
                "date": r.get("created_at", "")[:10],
            })
    except Exception:
        pass

    # Sort all events newest-first by date string (ISO format sorts correctly)
    events.sort(key=lambda e: e.get("date", ""), reverse=True)

    return {"timeline": events[:50]}


def _log_timeline_event(user_id: str, event_type: str, message: str):
    """Helper used by other routes/agents to append to ai_timeline_events."""
    try:
        sb = get_supabase()
        sb.table("ai_timeline_events").insert({
            "user_id": user_id,
            "event_type": event_type,
            "message": message,
        }).execute()
    except Exception as e:
        logger.error(f"Timeline event log failed for {user_id}: {e}")