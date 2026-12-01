"""Shared provenance labels for athlete-derived nutrition targets."""
from __future__ import annotations
from typing import Any

REQUIRED_NUTRITION_MEASUREMENTS = ("weight_kg", "height_cm", "age", "gender")


def nutrition_measurement_confidence(profile: dict[str, Any] | None) -> dict[str, Any]:
    """Mark targets as estimated unless all required profile measurements exist."""
    values = profile or {}
    missing = [name for name in REQUIRED_NUTRITION_MEASUREMENTS if values.get(name) is None]
    return {
        "nutrition_target_source": "profile" if not missing else "estimated_defaults",
        "nutrition_target_confidence": "personalized" if not missing else "estimated",
        "missing_measurements": missing,
        "measurement_sources": {
            name: "profile" if values.get(name) is not None else "estimated_default"
            for name in REQUIRED_NUTRITION_MEASUREMENTS
        },
    }
