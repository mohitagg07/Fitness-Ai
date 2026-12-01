# VYRN Engineering Audit — 2 December 2026

This report records the source-level engineering audit completed against `main`. It separates changes implemented in source from migration and real-world validation requirements.

## Implemented

- Recovery, pain-review, check-in, rest, light-session and deload actions now take precedence over routine workout copy across Home, Coach, Daily Mission and Decision Center.
- Missing recovery and nutrition data are not treated as healthy readiness or personalized targets. The seven-day consistency window is exactly seven athlete-local dates.
- PR suggestions require explicit recovery approval and sufficient evidence; measured multi-day fatigue trends remain supported only when their source values exist.
- Migration v23 restricts decision-history writes to the backend service role.
- Migration v24 makes community group ownership transfer or closure atomic.

## Remaining release gates

| Area | Current state | Remaining work |
|---|---|---|
| Offline workouts | Per-set outbox and active-session snapshot exist | Full offline create, pause/resume, skip/replace and finish command log with ordered, idempotent replay |
| Vision Coach | Recorded side-view analysis for a small exercise set | Human-reviewed benchmark, device QA and explicit uncertainty; not real-time or clinically validated |
| Community | Invite-only groups and opt-in alias leaderboards | Moderation, reporting, blocking, anti-abuse controls and group safety operations |
| Notifications | Preference-aware scheduling exists | Deploy exactly one `python worker.py` process with `SCHEDULER_ENABLED=true`; keep API replicas false |
| Performance intelligence | Weekly/monthly review and strength/load signals exist | Comparable-set evidence, coverage/uncertainty and outcome calibration |
| Production | CI supports frontend exports and backend smoke tests | Production DB migrations, real-device QA, request rate limits, observability and persistence checks |

## Required deployment actions

1. Apply v23 after migrations v21/v22 and verify decision_runs grants/RLS in the target Supabase project.
2. Apply v24 after v19 before deploying the community leave endpoint.
3. Configure one background worker instance. The API must not start APScheduler in each replica. Railway requires a separate worker service using `python worker.py` if scheduled automation is required.
4. Test workout restoration, offline replay, push permissions/deep links and camera capture on physical iOS and Android devices.

## Verification boundaries

This is a repository source audit, not a production database or device audit. GitHub Actions covers configured static frontend checks, Expo validation, Android/iOS bundle exports, backend compilation and the configured backend test command. It cannot prove that migrations are applied, the deployed worker is running, or real-device and human-reviewed form validation has passed.
