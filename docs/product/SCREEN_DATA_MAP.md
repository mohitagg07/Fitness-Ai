# VYRN Screen-to-Data and API Map

**Purpose:** Trace each user-facing experience to its current frontend owner, state mechanism and backend contract. This map is source-level documentation, not a claim that every endpoint is exercised in every runtime state.

## 1. Route and screen ownership

| Route | Screen owner | Product role |
|---|---|---|
| `/(tabs)/index` | `DashboardScreen` | Daily mission, notifications, recovery check-in |
| `/(tabs)/workout` | `WorkoutHUD` | Before / During / After training lifecycle |
| `/(tabs)/coach` | `CoachScreen` | Conversation, structured recommendations, plan proposals, memory entry points |
| `/(tabs)/nutrition` | `NutritionScreen` | Independent food logging and intake |
| `/(tabs)/progress` | `ProgressScreen` | Performance overview, body, recovery, reviews and analytics |
| `/(tabs)/profile` | `ProfileScreen` | Editable athlete context and preferences |
| `/onboarding` | `OnboardingScreen` | Progressive initial athlete setup |
| `/login`, `/register` | Auth screens | Session creation |
| `/decisions`, `/simulate`, `/formanalysis`, `/prs` | Dedicated feature screens | Supporting performance / analysis workflows |

The tab shell currently exposes Home, Train, Vern Coach, Nutrition and Progress. Profile is hidden from the tab bar and opened from screen-level profile navigation.

## 2. Shared data architecture

- REST client: `frontend/src/utils/api.ts` (Axios client; base URL / auth handling live in the same utility/config path).
- Server state: TanStack Query, persisted query cache, query-key registry in `frontend/src/lib/queryKeys.ts`.
- Global client/session state: `frontend/src/store`.
- Dashboard mission hook: `useMissionSummary` uses `GET /mission/today`; the legacy dashboard summary is used only for HTTP 404 / 405 / 501 compatibility fallback, not general network failures.
- Workout mutations: `useLogSet` and `useCompleteSession`; pending set writes are kept in the workout outbox and replayed in order. Backend request IDs preserve idempotency.
- Coach transport: `useCoachChatStream` opens `POST /coach/chat/stream` using SSE. The frontend progressively reveals server-returned chunks; the hook explicitly documents that this is not model-token streaming.
- Profile, mission, nutrition and workout query invalidation must remain explicit when a mutation succeeds.

## 3. Screen contracts and endpoint families

### Authentication and onboarding

**Frontend:** `app/index.tsx`, auth screens, `OnboardingScreen.tsx`

- `POST /auth/register`
- `POST /auth/login`
- `GET /profile/username-available`
- `POST /profile/onboard`
- `GET /profile/me` after session/profile hydration where needed

Onboarding currently uses username availability and onboarding submission. Profile state is written into the app store and the profile query cache is refreshed. Do not make a duplicate network call if the onboarding response already contains the new profile.

### Home

**Frontend:** `DashboardScreen.tsx`, `useDashboardQueries.ts`

- `GET /mission/today` — primary daily mission, workout/recovery/nutrition/proactive context.
- `GET /dashboard/summary` — compatibility fallback only when the mission endpoint is unsupported (404 / 405 / 501).
- `GET /recovery/check-in/today` — existing check-in state.
- `PUT /recovery/check-in/today` — save the athlete's check-in.
- `GET /notifications/?limit=30` — notification list / unread count.
- `PATCH /notifications/{notification_id}/read` — mark one read.
- `POST /notifications/read-all` — mark all read.

Home reads the authenticated user, profile and active session from the global store. Dashboard refresh invalidates the relevant mission, analytics, review, program, coach timeline and consistency query families. Photography is resolved from a recognized workout category; rest, safety-review, check-in and unknown categories must not receive a misleading training photo.

### Train — Before / During / After

**Frontend:** `WorkoutHUD.tsx`, `WorkoutPlanPreview.tsx`, `WorkoutSummaryCard.tsx`, `useWorkoutMutations.ts`

Plan lifecycle:
- `GET /mission/today` — context used to prepare the daily session.
- `GET /training-plans/active`
- `POST /training-plans/drafts`
- `GET /training-plans/{plan_id}/versions`
- `PATCH /training-plans/{plan_id}/versions/{version_id}`
- `POST /training-plans/{plan_id}/versions/{version_id}/approve`
- `POST /training-plans/{plan_id}/versions/{version_id}/reject`
- `POST /training-plans/{plan_id}/versions/{version_id}/rollback`

Session lifecycle and logging:
- `GET /workouts/sessions?limit=...`
- `POST /workouts/sessions`
- `PATCH /workouts/sessions/{session_id}/state` — pause / resume / abandon.
- `POST /workouts/sessions/{session_id}/logs` and `GET /workouts/sessions/{session_id}/logs`
- `POST /workouts/sessions/{session_id}/exercise-events` and `GET /workouts/sessions/{session_id}/exercise-events`
- `PATCH /workouts/sessions/{session_id}/complete`
- `GET /workouts/sessions/{session_id}/detail`
- `GET /workouts/exercise-details`
- `GET /workouts/exercise-performance`
- `GET /workouts/strength-progression`
- `GET /workouts/history`

Preservation requirements:
- Keep the server-approved plan/version guard and 409 conflict behavior.
- Keep atomic, idempotent set writes and client request IDs.
- Keep offline outbox replay and visible permanent 4xx failures.
- Do not display a set as server-saved merely because an optimistic UI update rendered.
- After completion, summary and history derive from persisted session results.

### Vern Coach

**Frontend:** `CoachScreen.tsx`, `useCoachChatStream.ts`, `CoachMemoryModal.tsx`

- `POST /coach/chat/stream` — SSE response used by the UI.
- `POST /coach/chat` — non-streaming call used by supporting / fallback paths.
- `GET /coach/history`
- `GET /coach/coach-timeline`
- `GET /coach/memory` — coach-associated memory view.
- `GET /nutrition/today` and `GET /nutrition/meal-plan` — nutrition context.
- `GET /training-plans/active`
- `POST /training-plans/drafts`
- `POST /training-plans/{plan_id}/versions/{version_id}/approve`

Memory management uses the separate `/memory` route family:
- `GET /memory`
- `GET /memory/settings`
- `PATCH /memory/settings`
- `POST /memory`
- `DELETE /memory/{fact_id}`

Only show agent/tool activity when server response metadata reports it. The coach may propose a plan, but the proposal must not be represented as active until the approval endpoint succeeds and the client observes the resulting state.

### Nutrition

**Frontend:** `NutritionScreen.tsx`, `NutritionSearchModal.tsx`

- `GET /nutrition/today`
- `GET /nutrition/history?limit=...`
- `GET /nutrition/targets`
- `GET /nutrition/search`
- `POST /nutrition/estimate`
- `POST /nutrition/log`
- `POST /nutrition/quick-log`
- `GET /nutrition/meal-plan`
- `GET /nutrition/grocery-list`

The current screen independently fetches today's summary and nutrition history using partial-failure handling. Targets expose whether they are profile-personalized or estimated. The UI must keep a missing target as not set; it must not invent calories or macros.

### Progress

**Frontend:** `ProgressScreen.tsx`, `AnalyticsScreen.tsx`, `WeightChart.tsx`, `StrengthProgressionChart.tsx`, `WeeklyReviewScreen.tsx`, `MuscleRecoveryMap.tsx`

Endpoint families available to progress / analytics views:
- `GET /progress/metrics` and `POST /progress/metrics`
- `GET /progress/heatmap`
- `GET /progress/predictions/trajectory`
- `GET /progress/muscle-recovery`
- `GET /progress/exercise-catalog`
- `GET /progress/muscle-balance`
- `GET /progress/pr-timeline`
- `GET /progress/consistency`
- `GET /progress/weekly-stats`
- `GET /workouts/strength-progression`
- `GET /bodyweight/history` and `POST /bodyweight/log`, `DELETE /bodyweight/{entry_id}`
- `GET /profile/prs`
- `GET /review/weekly` and `GET /review/monthly`

The ProgressScreen currently loads metrics, nutrition context/history and profile PR data for its internal experiences. Subsequent optimization should fetch data only when the corresponding section needs it, without removing cached state or breaking section navigation.

### Profile

**Frontend:** `ProfileScreen.tsx`, `useProfileQueries.ts`

- `GET /profile/me`
- `PUT /profile/me`
- `POST /profile/avatar`
- `POST /profile/injuries`
- `DELETE /profile/injuries/{injury_id}`
- `GET /profile/prs`
- `POST /profile/prs`
- Additional profile context shown in the UI comes from `GET /mission/today` and `GET /progress/weekly-stats`.

Profile mutations should update profile queries and global athlete context. Never store speculative facts or present unconfirmed memory extraction as complete.

## 4. Supporting feature endpoints

| Feature | Endpoint family |
|---|---|
| Decision Center | `/decisions/`, `/decisions/save`, `/decisions/{id}/outcome`, `/decisions/accuracy` |
| Scenario simulation | `POST /simulate/scenario` |
| Program history / rewrite | `/program/versions`, `/program/latest`, `/program/rewrite`, `/program/propose-rewrite` |
| Training strategy | `/strategy/current`, `/strategy/history` |
| Habits | `GET /habits` |
| Push registration | `POST /notifications/push-token`, `DELETE /notifications/push-token` |
| Admin operations | `/admin/*` — admin-only; never expose as ordinary athlete actions |

## 5. Important implementation notes

1. This document records current code wiring and available backend endpoints, not a guarantee that every endpoint is called on each visit.
2. `/coach/memory` and `/memory` are distinct route families. Keep their responsibilities clear during any refactor.
3. Do not use the legacy dashboard summary as a broad retry after timeouts; its fallback is limited to unsupported-endpoint responses.
4. A failed request must not erase another successfully loaded resource (Nutrition and Progress partial success).
5. Keep the user's local timezone for day-boundary decisions and date grouping.
6. Use the query-key registry rather than inventing cache-key strings.
7. Never let a static visual, generated copy or concept-board number be mistaken for a persisted athlete metric.
