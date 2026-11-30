"""Camera-video pose analysis for a small, explicitly supported exercise set.

The raw clip is processed from a temporary file and is never persisted. The
result contains 2D pose-derived movement measurements, not medical advice or
a guarantee that a movement is injury-safe.
"""
from __future__ import annotations

import math
import statistics
from dataclasses import dataclass
from pathlib import Path
from typing import Any

MODEL_VERSION = "mediapipe-pose-0.10.21"
MAX_VIDEO_SECONDS = 30
MAX_SAMPLED_FRAMES = 240
SAMPLE_FPS = 8

EXERCISE_CONFIG: dict[str, dict[str, Any]] = {
    "squat": {
        "label": "Squat",
        "primary_joint": "knee",
        "top_threshold": 155.0,
        "bottom_threshold": 112.0,
        "bottom_range": (75.0, 112.0),
        "description": "Side-view knee flexion through the squat cycle",
    },
    "deadlift": {
        "label": "Deadlift",
        "primary_joint": "hip",
        "top_threshold": 155.0,
        "bottom_threshold": 118.0,
        "bottom_range": (90.0, 125.0),
        "description": "Side-view hip hinge angle through the pull",
    },
    "bench_press": {
        "label": "Bench press",
        "primary_joint": "elbow",
        "top_threshold": 155.0,
        "bottom_threshold": 100.0,
        "bottom_range": (65.0, 110.0),
        "description": "Side-view elbow flexion through the press",
    },
    "push_up": {
        "label": "Push-up",
        "primary_joint": "elbow",
        "top_threshold": 155.0,
        "bottom_threshold": 100.0,
        "bottom_range": (65.0, 112.0),
        "description": "Side-view elbow flexion through the push-up",
    },
}


@dataclass(frozen=True)
class PoseFrame:
    timestamp_seconds: float
    primary_angle: float
    visibility: float
    alignment_angle: float | None = None
    trunk_lean_degrees: float | None = None


def calculate_angle(
    a: tuple[float, float],
    b: tuple[float, float],
    c: tuple[float, float],
) -> float:
    """Return the smaller angle ABC in degrees, robust to degenerate points."""
    ba = (a[0] - b[0], a[1] - b[1])
    bc = (c[0] - b[0], c[1] - b[1])
    denominator = math.hypot(*ba) * math.hypot(*bc)
    if denominator <= 1e-8:
        raise ValueError("Cannot calculate a joint angle from coincident landmarks.")
    cosine = (ba[0] * bc[0] + ba[1] * bc[1]) / denominator
    cosine = max(-1.0, min(1.0, cosine))
    return math.degrees(math.acos(cosine))


def count_reps(
    angles: list[float],
    timestamps: list[float],
    top_threshold: float,
    bottom_threshold: float,
) -> tuple[int, list[float], list[float]]:
    """Count stable top→bottom→top cycles and retain each rep's deepest angle.

    The first frame back in the top range is treated as a candidate, not an
    immediate completion. A second consecutive top-range frame confirms the
    return and filters one-frame landmark spikes. The bottom angle is tracked
    throughout the lowering/turnaround phase, rather than sampling only the
    first frame that crosses the bottom threshold.
    """
    if len(angles) != len(timestamps) or not angles:
        return 0, [], []

    armed = angles[0] >= top_threshold
    reached_bottom = False
    rep_start: float | None = timestamps[0] if armed else None
    current_bottom: float | None = None
    top_candidate = False
    bottom_angles: list[float] = []
    durations: list[float] = []

    for angle, timestamp in zip(angles[1:], timestamps[1:]):
        if not reached_bottom:
            if angle >= top_threshold:
                if not armed:
                    armed = True
                    rep_start = timestamp
                elif rep_start is None:
                    rep_start = timestamp
            elif armed and angle <= bottom_threshold:
                reached_bottom = True
                current_bottom = angle
                top_candidate = False
            continue

        # Retain the actual minimum joint angle reached during the rep.
        if current_bottom is None or angle < current_bottom:
            current_bottom = angle

        if angle >= top_threshold:
            if top_candidate:
                duration = timestamp - rep_start if rep_start is not None else 0.0
                if 0.35 <= duration <= 15.0 and current_bottom is not None:
                    bottom_angles.append(current_bottom)
                    durations.append(duration)

                # A confirmed top is the start of the next possible cycle.
                reached_bottom = False
                armed = True
                rep_start = timestamp
                current_bottom = None
                top_candidate = False
            else:
                top_candidate = True
        else:
            # A single noisy top-range frame must not complete the repetition.
            top_candidate = False

    return len(durations), bottom_angles, durations


def _point(landmarks: Any, landmark_id: Any, width: int, height: int) -> tuple[tuple[float, float], float]:
    item = landmarks[landmark_id.value]
    return (item.x * width, item.y * height), float(item.visibility)


def _select_side(landmarks: Any, pose_landmark: Any) -> str:
    pairs = (
        (pose_landmark.LEFT_SHOULDER, pose_landmark.LEFT_HIP, pose_landmark.LEFT_KNEE, pose_landmark.LEFT_ANKLE, pose_landmark.LEFT_ELBOW, pose_landmark.LEFT_WRIST),
        (pose_landmark.RIGHT_SHOULDER, pose_landmark.RIGHT_HIP, pose_landmark.RIGHT_KNEE, pose_landmark.RIGHT_ANKLE, pose_landmark.RIGHT_ELBOW, pose_landmark.RIGHT_WRIST),
    )
    scores = []
    for ids in pairs:
        scores.append(sum(float(landmarks[item.value].visibility) for item in ids) / len(ids))
    return "left" if scores[0] >= scores[1] else "right"


def _extract_frame(
    landmarks: Any,
    pose_landmark: Any,
    exercise_key: str,
    width: int,
    height: int,
    timestamp: float,
) -> PoseFrame | None:
    side = _select_side(landmarks, pose_landmark)
    ids = {
        "shoulder": getattr(pose_landmark, f"{side.upper()}_SHOULDER"),
        "hip": getattr(pose_landmark, f"{side.upper()}_HIP"),
        "knee": getattr(pose_landmark, f"{side.upper()}_KNEE"),
        "ankle": getattr(pose_landmark, f"{side.upper()}_ANKLE"),
        "elbow": getattr(pose_landmark, f"{side.upper()}_ELBOW"),
        "wrist": getattr(pose_landmark, f"{side.upper()}_WRIST"),
    }
    needed = ["shoulder", "hip", "knee", "ankle"]
    if exercise_key in {"bench_press", "push_up"}:
        needed = ["shoulder", "elbow", "wrist", "hip", "ankle"]

    points: dict[str, tuple[float, float]] = {}
    visibility: list[float] = []
    for name in needed:
        point, visible = _point(landmarks, ids[name], width, height)
        if visible < 0.55:
            return None
        points[name] = point
        visibility.append(visible)

    config = EXERCISE_CONFIG[exercise_key]
    if config["primary_joint"] == "knee":
        primary = calculate_angle(points["hip"], points["knee"], points["ankle"])
    elif config["primary_joint"] == "hip":
        primary = calculate_angle(points["shoulder"], points["hip"], points["knee"])
    else:
        primary = calculate_angle(points["shoulder"], points["elbow"], points["wrist"])

    alignment: float | None = None
    trunk_lean: float | None = None
    if exercise_key == "push_up":
        alignment = calculate_angle(points["shoulder"], points["hip"], points["ankle"])
    elif exercise_key in {"squat", "deadlift"}:
        dx = points["shoulder"][0] - points["hip"][0]
        dy = points["shoulder"][1] - points["hip"][1]
        trunk_lean = abs(math.degrees(math.atan2(dx, -dy)))

    if not math.isfinite(primary):
        return None
    return PoseFrame(
        timestamp_seconds=timestamp,
        primary_angle=primary,
        visibility=sum(visibility) / len(visibility),
        alignment_angle=alignment,
        trunk_lean_degrees=trunk_lean,
    )


def _score_movement(
    exercise_key: str,
    bottom_angles: list[float],
    frames: list[PoseFrame],
    confidence_pct: int,
) -> tuple[int | None, list[dict[str, str]]]:
    if confidence_pct < 60 or not bottom_angles:
        return None, [{
            "kind": "capture_quality",
            "severity": "info",
            "title": "A clearer side-view clip is needed",
            "detail": "Keep the full movement and the required joints in frame, use steady lighting, and record at least one complete repetition.",
        }]

    config = EXERCISE_CONFIG[exercise_key]
    low, high = config["bottom_range"]
    mean_bottom = statistics.mean(bottom_angles)
    if low <= mean_bottom <= high:
        range_score = 100
    elif mean_bottom < low:
        range_score = 72
    elif mean_bottom <= high + 15:
        range_score = 78
    else:
        range_score = 55

    consistency = 100
    if len(bottom_angles) > 1:
        spread = statistics.pstdev(bottom_angles)
        consistency = 100 if spread <= 10 else 88 if spread <= 18 else 70 if spread <= 28 else 55

    alignment_score = 85
    if exercise_key == "push_up":
        alignment_values = [f.alignment_angle for f in frames if f.alignment_angle is not None]
        if alignment_values:
            mean_alignment = statistics.mean(alignment_values)
            alignment_score = 100 if mean_alignment >= 168 else 85 if mean_alignment >= 158 else 60
    score = max(0, min(100, round((range_score + consistency + alignment_score) / 3)))

    cues: list[dict[str, str]] = []
    if range_score < 80:
        if exercise_key == "squat":
            cue = "Your recorded knee-flexion range was shallower than the target band used by this assessment. Use only a depth you can control comfortably."
        elif exercise_key == "deadlift":
            cue = "The measured hip-hinge range did not consistently reach the assessment band. Review your setup and control the hinge without forcing range."
        else:
            cue = "The recorded elbow range did not consistently reach the assessment band. Slow the rep and use a comfortable range."
        cues.append({"kind": "range_of_motion", "severity": "coaching", "title": "Review your movement range", "detail": cue})
    if consistency < 80:
        cues.append({
            "kind": "rep_consistency",
            "severity": "coaching",
            "title": "Make each repetition more consistent",
            "detail": "Your measured bottom-position angles varied across repetitions. Try a steadier tempo and repeatable range.",
        })
    if exercise_key == "push_up" and alignment_score < 80:
        cues.append({
            "kind": "body_alignment",
            "severity": "coaching",
            "title": "Keep your trunk aligned",
            "detail": "The side-view shoulder-to-hip-to-ankle line changed during the clip. Brace gently and consider an incline variation if needed.",
        })
    if not cues:
        cues.append({
            "kind": "consistency",
            "severity": "positive",
            "title": "Your recorded reps were consistent",
            "detail": "The detected joint-angle pattern stayed within the current assessment bands. Keep using a comfortable, controlled range.",
        })
    return score, cues


def analyze_pose_video(
    video_path: str | Path,
    exercise_key: str,
    camera_view: str = "side",
) -> dict[str, Any]:
    """Analyse a short side-view clip; throws clear errors for unsupported clips."""
    if exercise_key not in EXERCISE_CONFIG:
        raise ValueError("Choose squat, deadlift, bench press or push-up.")
    if camera_view != "side":
        raise ValueError("The current pose assessment requires a side-view recording.")

    try:
        import cv2
        import mediapipe as mp
    except ImportError as exc:
        raise RuntimeError("Pose analysis is not installed on this server. Deploy the backend requirements and retry.") from exc

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        capture.release()
        raise ValueError("VYRN could not read this video. Record an MP4 or MOV clip and try again.")

    try:
        fps = float(capture.get(cv2.CAP_PROP_FPS) or 0)
        frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        if fps <= 0 or frame_count <= 0 or width <= 0 or height <= 0:
            raise ValueError("The video metadata is incomplete. Record a new clip and try again.")
        duration = frame_count / fps
        if duration < 2 or duration > MAX_VIDEO_SECONDS:
            raise ValueError("Record one set between 2 and 30 seconds.")
        frame_step = max(1, round(fps / SAMPLE_FPS))
        processed: list[PoseFrame] = []
        attempted = 0

        pose_api = mp.solutions.pose
        with pose_api.Pose(
            static_image_mode=False,
            model_complexity=1,
            smooth_landmarks=True,
            enable_segmentation=False,
            min_detection_confidence=0.55,
            min_tracking_confidence=0.55,
        ) as pose:
            frame_index = 0
            while len(processed) < MAX_SAMPLED_FRAMES:
                ok, frame = capture.read()
                if not ok:
                    break
                if frame_index % frame_step == 0:
                    attempted += 1
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    rgb.flags.writeable = False
                    result = pose.process(rgb)
                    if result.pose_landmarks:
                        parsed = _extract_frame(
                            result.pose_landmarks.landmark,
                            pose_api.PoseLandmark,
                            exercise_key,
                            width,
                            height,
                            frame_index / fps,
                        )
                        if parsed is not None:
                            processed.append(parsed)
                frame_index += 1
    finally:
        capture.release()

    if len(processed) < 12 or attempted < 12:
        raise ValueError("Not enough clear body landmarks were detected. Move the camera farther back and keep your full body visible.")

    config = EXERCISE_CONFIG[exercise_key]
    angles = [f.primary_angle for f in processed]
    timestamps = [f.timestamp_seconds for f in processed]
    reps, bottom_angles, durations = count_reps(
        angles,
        timestamps,
        config["top_threshold"],
        config["bottom_threshold"],
    )
    detection_rate = len(processed) / max(1, attempted)
    visibility = statistics.mean(f.visibility for f in processed)
    confidence_pct = max(0, min(100, round(100 * detection_rate * visibility)))
    score, cues = _score_movement(exercise_key, bottom_angles, processed, confidence_pct)

    metrics: dict[str, Any] = {
        "primary_joint": config["primary_joint"],
        "joint_angle_mean_deg": round(statistics.mean(angles), 1),
        "joint_angle_min_deg": round(min(angles), 1),
        "joint_angle_max_deg": round(max(angles), 1),
        "mean_bottom_angle_deg": round(statistics.mean(bottom_angles), 1) if bottom_angles else None,
        "rep_consistency_std_deg": round(statistics.pstdev(bottom_angles), 1) if len(bottom_angles) > 1 else None,
        "mean_rep_duration_seconds": round(statistics.mean(durations), 2) if durations else None,
        "landmark_detection_rate_pct": round(100 * detection_rate),
    }
    trunk_values = [f.trunk_lean_degrees for f in processed if f.trunk_lean_degrees is not None]
    if trunk_values:
        metrics["trunk_lean_mean_deg"] = round(statistics.mean(trunk_values), 1)
    alignment_values = [f.alignment_angle for f in processed if f.alignment_angle is not None]
    if alignment_values:
        metrics["body_alignment_mean_deg"] = round(statistics.mean(alignment_values), 1)

    if reps == 0:
        cues.insert(0, {
            "kind": "rep_detection",
            "severity": "info",
            "title": "No complete rep cycle detected",
            "detail": "The model found body landmarks but did not see a complete top-to-bottom-to-top cycle. Record the full set from a steady side view.",
        })

    return {
        "exercise_key": exercise_key,
        "exercise_label": config["label"],
        "camera_view": camera_view,
        "duration_seconds": round(duration, 2),
        "sampled_frames": len(processed),
        "reps_counted": reps,
        "movement_score": score,
        "confidence_pct": confidence_pct,
        "score_label": "Movement consistency estimate" if score is not None else "Not enough evidence to score",
        "metrics": metrics,
        "coaching_cues": cues,
        "limitations": [
            "This is a 2D side-view pose estimate. Camera angle, clothing, lighting and occlusion can affect landmark accuracy.",
            "The score reflects joint-angle consistency against broad exercise-specific bands; it is not a medical assessment or an injury-risk prediction.",
            "The system does not estimate barbell load, detect pain, or certify safe technique.",
        ],
        "model_version": MODEL_VERSION,
    }
