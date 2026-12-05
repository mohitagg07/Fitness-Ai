# VYRN Engineering Audit — 2 December 2026

> Historical audit for the 2 December main revision. The repository has since advanced through the 4 December Sprint 5 work; see [the current engineering audit](ENGINEERING_AUDIT_2026-12-05.md) for the 5 December state.

This report records the source-level engineering audit completed against `main`. It separates changes implemented in source from migration and real-world validation requirements.

## Implemented

- Recovery, pain-review, check-in, rest, light-session and deload actions now take precedence over routine workout copy across Home, Coach, Daily Mission and Decision Center.
- Missing recovery and nutrition data are not treated as healthy readiness or personalized targets. The seven-day consistency window is exactly seven athlete-local dates.
- PR suggestions require explicit recovery approval and sufficient evidence; measured multi-day fatigue trends remain supported only when their source values exist.
- Migration v23 restricts decision-history writes to the backend service role.
- Migration v24 makes community group ownership transfer or closure atomic.

## Offline workout lifecycle: P1 implementation

The complete source implementation for the first offline lifecycle pass is now on `main`.

- Offline start is allowed only for a plan version already approved by the server. A local session ID is used until the create command is accepted, then it is mapped to the server session UUID without changing command identity.
- A per-account ordered command log records create, set log, exercise skip/replace, pause/resume, abandon and finish. Each command carries a stable client request ID, sequence, attempts and pending/blocked state.
- Existing set-only outbox entries migrate into the ordered log before new entries for that session are appended. Legacy entries are removed only after the new durable copy is written.
- Replays are strictly sequential. A transient network error keeps the command pending with the same ID; a permanent API validation error blocks that command and prevents later commands from overtaking it. The athlete can explicitly retry the first blocked command from SYNC.
- Active sessions restore from the server or the device snapshot. Pending sets merge by client request ID, and unsynced skip/replace events are projected back onto the exercise list.
- Pause/resume/abandon are server-idempotent under migration v25. A lost response can be retried with the same ID and returns the original transition result.
- Finish and abandon are terminal commands. They follow earlier set/event/state commands, lock further edits, and remain on-device until the server confirms. Terminal metadata/commands are removed in one local-store write after server confirmation. Completion can recover a minimal summary if the server completed but the richer cached response was lost.

**Boundaries:** an unapproved Coach draft cannot be started offline; approval remains server-authoritative. The ordered log is durable in AsyncStorage on the same device, not a cloud multi-device queue. Physical-device airplane-mode, force-kill/relaunch, low-storage and reconnect testing remains a release gate.

## Remaining release gates

| Area | Current state | Remaining work |
|---|---|---|
| Offline workouts | Owner-scoped ordered command log, local session snapshot, stable replay IDs, legacy set-queue migration, terminal command replay and server-idempotent transitions | Physical-device airplane-mode/force-kill/reconnect testing and production application of v25 remain required |
| Vision Coach | Recorded side-view analysis for a small exercise set | Human-reviewed benchmark, device QA and explicit uncertainty; not real-time or clinically validated |
| Community | Invite-only groups and opt-in alias leaderboards | Moderation, reporting, blocking, anti-abuse controls and group safety operations |
| Notifications | Preference-aware scheduling exists | Deploy exactly one `python worker.py` process with `SCHEDULER_ENABLED=true`; keep API replicas false |
| Performance intelligence | Weekly/monthly review and strength/load signals exist | Comparable-set evidence, coverage/uncertainty and outcome calibration |
| Production | CI supports frontend exports and backend smoke tests | Production DB migrations, real-device QA, request rate limits, observability and persistence checks |

## Required deployment actions

1. Apply v23 after migrations v21/v22 and verify decision_runs grants/RLS in the target Supabase project.
2. Apply v24 after v19 before deploying the community leave endpoint.
3. Configure one background worker instance. The API must not start APScheduler in each replica. Railway requires a separate worker service using `python worker.py` if scheduled automation is required.
4. Apply `MIGRATION_v25_offline_workout_transitions.sql` after v14 before deploying the P1 client/server build.
5. Test workout restoration, offline replay, duplicate retries, blocked-command recovery, push permissions/deep links and camera capture on physical iOS and Android devices.

## Verification boundaries

This is a repository source audit, not a production database or device audit. GitHub Actions covers configured static frontend checks, Expo validation, Android/iOS bundle exports, backend compilation and the configured backend test command. It cannot prove that migrations are applied, the deployed worker is running, or real-device and human-reviewed form validation has passed.
