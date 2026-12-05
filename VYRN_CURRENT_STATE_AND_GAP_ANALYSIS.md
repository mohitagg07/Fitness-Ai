# VYRN — Current Product Snapshot & Gap Analysis

> **Historical snapshot:** this report describes `main` at `44b0df3` on 30 November 2026 and a then-unmerged feature branch. `main` has since advanced through the Sprint 5 work. Use [README.md](README.md) and the [5 December engineering audit](docs/ENGINEERING_AUDIT_2026-12-05.md) for current implementation status.

**Snapshot date:** 30 November 2026  
**Repository:** `mohitagg07/Fitness-Ai`  
**Baseline:** `main` at `44b0df3a9cd5d61804bc472a32aa5cd5e9883154`  
**Work in progress:** `feature/vyrn-live-analysis-community-offline` at `7e7602167d2bfb46800dadba52e46a059e573bf1`  
**Comparison:** 34 commits ahead of main, 0 behind; 26 changed files.  
**Release status:** Not merged, not deployed, and not yet validated by a CI run on this branch.

This document separates (1) what is already in the product on `main`, (2) what the current feature branch adds, and (3) what is still required before the requested experiences can honestly be described as complete.

---

## 1. What the product looks like today

### Main app experience

| Area | Current user experience on `main` |
|---|---|
| Home / Dashboard | A training dashboard with the daily mission, recovery and habit context, workout momentum, and the VYRN rewards experience merged in PR #42. |
| Workout | An approved workout-plan flow, set-by-set logging, rest timer, pause/resume lifecycle, workout summary and history. |
| Form Analysis | A guided 3D anatomy/technique reference. Athletes can choose a movement, inspect its phases and read technique checkpoints. It does **not** process camera video on `main`. |
| Community | A catalogue of challenges and self-guided events. Athletes can join or leave an item and see progress derived from completed workout sessions. It is not a social network or a live competition platform. |
| Progress | Overview, body, nutrition, recovery, weekly Coach Review and analytics views. Charts and records exist, but are not all interpreted together by the AI review. |
| Notifications | In-app notification centre, Expo push token registration, backend-generated Coach alerts and scheduled local workout/wellness reminders. |
| Offline | A durable local outbox for individual workout-set writes. Pending sets are replayed with stable request IDs when connectivity returns. The whole workout is not yet offline-first. |

### Important existing foundations

- Workout sessions are created against an approved server-side plan version. Set writes use stable request IDs and a local AsyncStorage outbox.
- The weekly review already considers completed/planned sessions, working-set records, strength changes, logged nutrition and measured recovery. It also reports a Low/Medium/High data-confidence label.
- The Progress area already exposes server-backed weekly statistics, a training heatmap, muscle-balance and personal-record views.
- Push delivery already exists. The server generates data-driven alerts, stores notification rows and sends Expo pushes to registered devices.
- Local hydration, protein, sleep and training-window reminders already exist. Their settings are stored locally on the device.

---

## 2. What this feature branch adds right now

### A. Camera-based form analysis — **partially built**

The branch adds:

- A short recorded-set capture flow in Form Analysis.
- Side-view pose processing for four movements: squat, deadlift, bench press and push-up.
- MediaPipe Pose landmark processing, joint-angle measurements and a top-to-bottom-to-top repetition counter.
- A confidence estimate, broad movement-consistency estimate and exercise-specific coaching cues.
- A private analysis-history table. The raw clip is written to a temporary server file and removed after processing; pose-derived metrics are stored.
- A clear limitation statement: the result is a 2D side-view estimate, not a medical or injury-risk assessment.

Two integration issues found during inspection were corrected in this branch: the UI's bench/push-up movement keys are translated to the backend's supported enum values, and the upload no longer forces a multipart Content-Type without a boundary.

**What this is not:** live camera tracking, an AR skeleton overlay, a validated coaching-grade form score, or a model that understands bar path and external load. The current score bands are heuristic movement-consistency checks and still need validation against reviewed exercise footage.

### B. Community and competition — **partially built**

The branch adds:

- Invite-only groups.
- A one-time group invite code stored as a hash rather than as plain text.
- Group membership and an owner role.
- Explicit, off-by-default leaderboard visibility.
- Weekly and monthly rankings using completed workout count and active training days.
- Alias-based display. The leaderboard does not display email, body metrics, nutrition logs or raw exercise logs.

**What this is not:** a complete community experience. It has no activity feed, member posts, comments, reactions, private group chat, member discovery, live-hosted events, user-created competitions or moderation/reporting workflow. The leaderboard currently measures consistency, not strength, skill or a broad competition score.

### C. Notifications and reminders — **partially built**

The branch adds:

- Server-persisted notification categories and a master push preference.
- User-timezone-aware quiet hours.
- A server preference filter before remote push delivery.
- A retry path for push notifications deferred by quiet hours or temporary delivery problems.

The existing device-level push registration and local reminder scheduler remain in place.

**What is still split:** hydration/protein/sleep reminder preferences still live in local device storage. They are not yet one cross-device reminder plan. The new `challenge_updates` preference also needs complete event-to-category wiring before it can control a real stream of challenge notifications.

### D. AI performance analysis — **not upgraded in this branch**

The existing weekly/monthly Coach reviews and analytics remain in place. This branch has not added a new performance-analysis engine.

The current weekly review compares the week's best working-set load with the previous week's best load for each exercise and reports increases of at least 1.25 kg. It also calculates workout consistency and logged nutrition/recovery summaries. This is useful, but it is not a comprehensive longitudinal performance model.

It does not yet combine rep-specific strength estimates, volume and intensity trends, working-set quality, plan adherence, fatigue/recovery changes, plateau detection and progression recommendations into one evidence-linked analysis. Existing charts should not be mistaken for that AI reasoning layer.

### E. Offline workout support — **not upgraded in this branch**

The existing outbox still handles individual set writes only. The branch does not add offline session creation, a locally persisted active-workout snapshot, offline plan caching, offline exercise edits, or offline completion.

Today:
- Starting a session still requires the server to create it from an approved plan.
- The workout UI can queue set writes locally and retry them.
- Restoring an active session currently relies on fetching the server session.
- Completing a workout first attempts to sync every pending set. If the server has not accepted all of them, completion is blocked.

The README was corrected on this branch so it no longer claims that local active-session restoration has already been implemented.

---

## 3. The main difference between today's product and the product it should become

| Capability | Current / branch state | Target experience | Main work still required |
|---|---|---|---|
| Form analysis | Recorded side-view assessment for four movements | Reliable, exercise-aware form coaching during and after a set | Better capture guidance, temporal analysis, more movements/views, camera overlay, progression history, coach-reviewed validation data, deletion controls and explicit consent UX. |
| Community | Challenges plus invite-only groups and opt-in consistency leaderboard | A real athlete community with meaningful competitions | Social feed, profiles/aliases, comments/reactions, group activity, challenge creation, team competitions, rules, moderation, reporting, blocking and anti-abuse controls. |
| AI performance | Existing weekly/monthly summaries and separate analytics charts | Coach explains what is improving, what is stalling, why, and what to change next | Evidence model using comparable sets, estimated strength trends, volume/intensity, rep performance, adherence, recovery/fatigue, plateau signals, confidence and cited source measurements. |
| Notifications | Push + local reminders + new account-level push categories/quiet hours | One coordinated, configurable reminder and notification system | Sync local reminder settings to the account, map every notification type to a category, add per-type frequency limits, snooze/digest controls, delivery status and complete deep links. |
| Offline workouts | Individual set queue | A workout can start, continue, survive app restarts and finish without connectivity | Cache the latest approved plan, persist the live session and timer, queue the complete session lifecycle, sync in dependency order, resolve conflicts and show clear pending/synced/blocked states. |

---

## 4. Detailed target definition and acceptance criteria

### Form Analysis

The first release should be described as **recorded-set pose analysis**, not real-time form coaching.

Before calling the first release ready:
1. Verify MediaPipe/OpenCV installation on the actual deployment runtime and run device capture tests on iOS and Android.
2. Test every supported movement with valid, invalid, occluded, partial and low-light clips.
3. Calibrate exercise-specific thresholds with qualified human review. Do not present the heuristic score as a medical, safety or injury-risk score.
4. Provide an explicit consent step, clear recording instructions, retry states and a visible way to delete stored analysis history.
5. Compare successive analyses only when exercise, camera view and capture quality are sufficiently comparable.

A later real-time experience should add an on-device or low-latency pose overlay, rep-by-rep feedback and more camera views. Bar-path tracking requires a separate reliable object-tracking signal; body landmarks alone do not measure the bar.

### Community and competition

A proper community should have distinct modules:
- **Groups:** invite, membership, roles, leave/transfer ownership and privacy controls.
- **Activity:** group updates, posts, reactions and comments.
- **Challenges:** clear rules, time windows, eligible activity, progress and completion conditions.
- **Competition:** week/month/team formats, fair scoring and visible scoring rules.
- **Safety:** report, block, remove member, owner/moderator controls, invite rotation and abuse/rate limits.

Keep body weight, body measurements, calorie intake and private workout logs private by default. A consistency leaderboard is only one competition format; it should not be treated as a measure of athletic ability.

The current group creation and owner-transfer paths also need transactional database handling so a partial write cannot leave a group without a consistent owner/membership state.

### Smarter AI performance analysis

Build the analysis layer from deterministic, inspectable performance facts first, then have the LLM explain them. The target review should cover:
- Exercise-specific progress using comparable rep ranges and working sets.
- Estimated strength trend (clearly labeled as an estimate), rep PRs and load progression.
- Weekly working-set volume and intensity trends, with warm-ups handled consistently.
- Plan adherence and completed versus planned training.
- Recovery and fatigue context, without claiming that correlation proves causation.
- Plateau or regression signals across multiple weeks, not a single missed session.
- Specific next actions with the measurements and date range that support each recommendation.
- Explicit confidence/data coverage when the evidence is sparse.

The Coach should recommend a plan change, explain why, and preserve the athlete's existing approval flow. It should not silently rewrite an approved plan.

### Notifications and reminders

Unify the local and remote systems around one account-level preference model:
- Training, recovery, nutrition, challenges, rewards and weekly-review categories.
- Quiet hours in the athlete's IANA timezone.
- Per-category cadence, cooldown, snooze and digest controls.
- Cross-device settings for local reminders as well as push.
- De-duplication and a clear distinction between queued, accepted by push provider, delivered (when receipts are available) and read.
- A deep link for every notification type, verified against an existing route.

The device OS permission remains separate from the account preference: a server preference cannot override a user denying push permission on their phone.

### Offline workout lifecycle

The target flow should be:
1. Cache the latest server-approved plan and immutable prescription before the athlete goes offline.
2. Create a durable local session from that approved snapshot, with a stable client/session ID.
3. Save every set and session action locally first: set log, skip/replace, pause/resume, notes, feedback and completion request.
4. Restore the full workout state after app termination or device restart, including selected exercise and timer timestamps.
5. Replay queued operations in dependency order with idempotency keys.
6. Resolve expired plan versions, duplicate submissions, server validation errors and partial sync without deleting the local copy.
7. Show whether the workout is local-only, syncing, synced or blocked. Award points/PRs only after the server confirms the authoritative session.

Offline AI plan generation is not required. The athlete must have a previously approved plan cached to start a workout without connectivity.

---

## 5. Recommended build order

| Priority | Workstream | Why it comes in this order |
|---|---|---|
| P0 | Validate the current branch and migrations in a staging environment | The new screens depend on migrations v18, v19 and v20 and on a new server-side pose runtime. |
| P1 | Complete offline workout lifecycle | It protects the most important workout data and closes a core reliability gap. |
| P1 | Upgrade AI performance analysis | This is the main VYRN differentiator and is currently not changed by this feature branch. |
| P2 | Finish community competition and safety | The new private groups are a foundation; social and competition rules remain to be built. |
| P2 | Validate and improve form analysis | Recorded pose analysis exists in code, but model quality and device/runtime behaviour need real evidence. |
| P2 | Unify reminders and notification delivery | Server push preferences now exist, but local reminder settings and all event categories still need integration. |

---

## 6. Release and verification checklist

Before merging or deploying this branch:

- [ ] Apply `MIGRATION_v18_form_analysis.sql`, `MIGRATION_v19_community_groups.sql` and `MIGRATION_v20_notification_preferences.sql` in order after v17, first in staging.
- [ ] Confirm the backend deployment supports the pinned MediaPipe version and can install its native dependencies.
- [ ] Run the full backend pytest suite and the mobile CI pipeline (TypeScript, Expo Doctor, Android and iOS export).
- [ ] Add route-level tests for group creation/join/leave/visibility/leaderboard, form upload ownership/consent and notification-preference enforcement.
- [ ] Test iOS and Android camera upload, upload failure, low-confidence clips, permission denial and history deletion.
- [ ] Test multiple group members, concurrent joins, invite rotation and owner departure.
- [ ] Test notification quiet hours across midnight and across time zones, category suppression and retry after quiet hours.
- [ ] Test offline logging through app termination, restart, reconnect, duplicate sync, server rejection and completion.
- [ ] Confirm the Supabase migrations and Render backend deployment are complete before enabling dependent mobile UI for production.

**Current verification note:** this report is based on source inspection and the Git comparison. It is not a claim that the current feature branch has passed CI, that the migrations have been applied to Supabase, or that the new services have been exercised on a deployed device/server.

---

## Bottom line

VYRN already has a substantial training, analytics, Coach, notification and rewards foundation. The current feature branch adds credible first steps for recorded form checks, private groups and account-level notification controls. However, the two biggest unbuilt pieces are **full offline workout lifecycle support** and **a genuinely smarter, evidence-based AI performance engine**. Community still needs social features and competition rules, and form analysis needs model/device validation before its scores should be trusted as coaching feedback.
