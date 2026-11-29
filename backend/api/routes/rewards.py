"""Athlete rewards and achievement summary."""
from fastapi import APIRouter, Depends, HTTPException, Query

from core.security import get_current_user
from services.rewards import get_rewards_summary

router = APIRouter(tags=["Athlete Rewards"])


@router.get("/summary")
async def rewards_summary(current_user: dict = Depends(get_current_user)):
    try:
        return get_rewards_summary(current_user["user_id"])
    except Exception as exc:
        raise HTTPException(
            503,
            "Rewards are not available yet. Apply MIGRATION_v16_athlete_rewards.sql and deploy the matching backend.",
        ) from exc
