"""User-scoped camera-video form analysis API.

The request video is held only in a temporary file for inference and removed
before returning. Only pose-derived metrics and the athlete's selected
exercise are persisted.
"""
from __future__ import annotations

import asyncio
import os
import tempfile
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from core.security import get_current_user
from db.supabase_client import get_supabase
from services.pose_analysis import MAX_VIDEO_SECONDS, analyze_pose_video

router = APIRouter(tags=["Form Analysis"])
MAX_VIDEO_BYTES = 30 * 1024 * 1024
ALLOWED_VIDEO_TYPES = {"video/mp4", "video/quicktime", "video/webm", "application/octet-stream"}


@router.post("/analyze")
async def analyze_form_video(
    video: UploadFile = File(...),
    exercise_key: Literal["squat", "deadlift", "bench_press", "push_up"] = Form(...),
    camera_view: Literal["side"] = Form("side"),
    consent_to_process: bool = Form(...),
    current_user: dict = Depends(get_current_user),
):
    if consent_to_process is not True:
        raise HTTPException(400, "Consent is required before processing a form-analysis video.")
    content_type = (video.content_type or "").lower()
    if content_type not in ALLOWED_VIDEO_TYPES:
        raise HTTPException(415, "Upload an MP4, MOV or WEBM exercise video.")
    suffix = Path(video.filename or "recording.mp4").suffix.lower()
    if suffix not in {".mp4", ".mov", ".webm", ".m4v"}:
        suffix = ".mp4"

    temp_path: str | None = None
    try:
        data = await video.read(MAX_VIDEO_BYTES + 1)
        if len(data) > MAX_VIDEO_BYTES:
            raise HTTPException(413, "Keep the recorded set under 30 MB.")
        if len(data) < 1024:
            raise HTTPException(400, "The recorded video is empty or too small to analyse.")

        with tempfile.NamedTemporaryFile(prefix="vyrn-pose-", suffix=suffix, delete=False) as handle:
            handle.write(data)
            temp_path = handle.name

        try:
            result = await asyncio.to_thread(analyze_pose_video, temp_path, exercise_key, camera_view)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(503, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(422, "The pose model could not analyse this clip. Record a clear side-view set and try again.") from exc

        user_id = current_user["user_id"]
        row = {
            "user_id": user_id,
            "exercise_key": exercise_key,
            "camera_view": camera_view,
            "duration_seconds": result["duration_seconds"],
            "reps_counted": result["reps_counted"],
            "movement_score": result["movement_score"],
            "confidence_pct": result["confidence_pct"],
            "model_version": result["model_version"],
            "analysis_payload": result,
        }
        try:
            saved = (
                get_supabase()
                .table("form_analysis_sessions")
                .insert(row)
                .execute()
            )
        except Exception as exc:
            raise HTTPException(
                503,
                "The analysis ran, but its history could not be saved. Verify MIGRATION_v18_form_analysis.sql before retrying.",
            ) from exc
        if not saved.data:
            raise HTTPException(500, "The form analysis result could not be saved.")
        return {"id": saved.data[0]["id"], **result, "created_at": saved.data[0].get("created_at")}
    finally:
        await video.close()
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass


@router.get("/history")
async def list_form_analysis_history(
    limit: int = 20,
    current_user: dict = Depends(get_current_user),
):
    bounded_limit = max(1, min(limit, 50))
    try:
        response = (
            get_supabase()
            .table("form_analysis_sessions")
            .select("id, exercise_key, camera_view, duration_seconds, reps_counted, movement_score, confidence_pct, model_version, created_at, analysis_payload")
            .eq("user_id", current_user["user_id"])
            .order("created_at", desc=True)
            .limit(bounded_limit)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(503, "Form-analysis history is unavailable. Verify migration v18.") from exc
    return {"items": response.data or []}


@router.delete("/history/{analysis_id}")
async def delete_form_analysis(
    analysis_id: str,
    current_user: dict = Depends(get_current_user),
):
    try:
        response = (
            get_supabase()
            .table("form_analysis_sessions")
            .delete()
            .eq("id", analysis_id)
            .eq("user_id", current_user["user_id"])
            .select("id")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(503, "Form-analysis history could not be deleted.") from exc
    if not response.data:
        raise HTTPException(404, "Form-analysis result not found.")
    return {"deleted": True}
