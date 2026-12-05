# VYRN Engineering Audit — 5 December 2026

This report records a source and local validation audit of `main` for the 5 December 2026 task. It follows the work committed alongside this report. The repository already contained the offline workout lifecycle, privacy-scoped Coach memory, Vision Coach, community groups and other Sprint 5 work before this audit.

## Changes made

- Raised explicit component text sizes below 10 px to 10 px across the affected welcome, authentication, Coach, dashboard, nutrition, profile, progress, rewards, simulation and workout screens. Added a CI check that rejects future explicit `fontSize` values below 10 in `frontend/src/components/**/*.tsx`.
- Added programmatic labels to authentication and password fields and accessible names/state to password visibility controls.
- Updated the README's Coach memory and ChromaDB descriptions to match the implementation: user memory is stored in user-scoped Supabase conversation records; ChromaDB is used for safety guardrails.
- Modernized the Pydantic settings configuration, removed a duplicate invalid `httpx[testing]` requirement, added pytest's function-scoped async fixture default, and ignored the local backend virtual environment.
- Refreshed the frontend lockfile within existing dependency ranges. `npm audit fix` and `npm dedupe` removed duplicate transitive packages while preserving Expo compatibility.
- Marked the older 30 November snapshots and 2 December audit as historical, and linked this report from the README.

## Validation completed

- Backend: `python -m compileall -q .` passed; importing `main.app` registered 126 routes; `pytest -q tests` passed **341 tests**.
- Frontend: TypeScript typecheck passed; the UI typography guard passed; `npx expo install --check` passed; Expo Doctor passed **18/18 checks**.
- Bundling: Expo exports for Android and iOS both completed using the configured Render API URL.
- Dependencies: clean `npm ci` completed. A second safe `npm audit fix` reported the tree up to date; `npm audit --omit=dev --audit-level=critical` passed while the audit still reports 26 advisories (20 moderate, 6 high), with no critical advisories. npm's forced blanket remediation would cross the current Expo Router / React Native compatibility range; targeted overrides need their own compatibility review.
- Repository hygiene: changes were reviewed with `git diff --check`; no production credentials or database migration were used during local validation.

## Audit findings and journey coverage

| Area / journey | Finding and evidence | Outcome |
|---|---|---|
| Frontend structure and routes | Expo Router has welcome, login, registration, onboarding and tab routes for dashboard, Coach, training, nutrition, progress, profile, rewards, community, form analysis and settings. TypeScript and Android/iOS exports pass. | The browser dev preview once showed `@react-navigation/core` missing. The package exists and resolves from Node; a fresh static Expo web export completed after the cache was cleared, so the resolver error was not reproduced there. The dev-server-only cause remains unconfirmed. No signed-in screen review was possible. |
| Typography and auth accessibility | Component source contained explicit text sizes below 10 px. Auth fields also lacked explicit accessibility names, and password toggles had no spoken labels. | Sizes were raised to 10 px with a CI guard; accessible input and toggle labels were added. |
| Register → onboarding → dashboard | Source routes a newly authenticated account to onboarding and login routes completed profiles to tabs. No configured test account or backend credentials were available. | Source path reviewed; persistence and auth lifecycle not executed against Supabase. |
| Dashboard → workout → history | Backend coverage includes training plans, workout review, local-day handling and ordered offline command replay. | 341 backend tests pass; server/device replay journey was not run end to end. |
| Coach and memory | Tests cover Coach output, memory persistence, user scoping and privacy filters. | Unit-level contracts pass; no live Groq or Supabase session was available. |
| Nutrition and progress | Backend tests cover nutrition CRUD/meal plans/target confidence and progress analytics/local dates. | Unit-level coverage passes; no live dashboard update was verified. |
| Notifications | Tests cover preference persistence, local dates and notification accuracy. | Scheduling and push delivery were not exercised against configured services. |
| Community and form analysis | Tests cover community ownership/membership and form-analysis consent. | Unit-level contracts pass; no live group or camera session was run. |
| Database and secrets | Migrations v23–v25 were reviewed for decision-history write restriction, atomic group ownership transitions and idempotent workout state changes. No migration was added or applied. | No production database was touched. The complete historical migration chain and deployed RLS state require a separate environment-backed review. |

No real API failure was hidden with a mock in the UI review. Automated tests use isolated test doubles by design; they do not establish that configured third-party services are reachable.

## Product experience follow-up — 5 December 2026

### Findings and changes

- The welcome page was a three-panel neon carousel, while its fallback photograph was a small remote image. Replaced it with one VYRN-led welcome composition and a locally bundled, optimized editorial image (170 KB). The primary action now starts the shorter plan setup.
- Registration repeated generic “personal AI fitness” language. Updated welcome, registration and sign-in copy to describe the actual product: a plan around the athlete's week, with the coach already using available context.
- Onboarding had four slides and asked for a username, birth date, body measurements and preferences before a first plan. It now uses two steps: goal/experience and training schedule. Age remains a safety input; equipment is optional; measurements, diet preferences and coach style can be completed later. Legacy draft restoration converts birth date to age and writes back only the current fields, removing obsolete personal fields from the draft. The profile API omits unprovided measurements so an existing athlete's measurements are preserved.
- Home repeated recovery, streak and progress information across several cards and loaded unrelated challenges/reward summaries at the same time. It now prioritizes the daily recommendation and its single next action, a compact factual snapshot, three direct actions, a small set of secondary tool links, and collapsible adaptive-plan history. Existing progress, reward, challenge and plan features remain reachable through their respective destinations.
- Coach previously returned a generic failure when its server could not reply. It now gives a clearly labeled, deterministic local note from information already available in the current app session (saved plan, profile, active workout or latest loaded nutrition/recovery summary). Pain questions receive cautious safety guidance. It never claims a live model response, edits an approved plan, logs data, or sends the local note to the account. Local replies are session-only and are not persisted or synchronized.
- The repository already uses open-source LangGraph for agent orchestration. This pass did not add CrewAI or another hosted model dependency. VYRN's current 3D anatomy view remains an instructional visualization, not a body scan; recorded-set form analysis retains its existing limited scope.

### Follow-up validation

- `npm ci` installed the committed frontend lockfile. TypeScript, UI typography guard, Expo package compatibility, Expo Doctor and Android, iOS and web exports passed. Expo Doctor reported 18/18 checks.
- The configured backend requirements were already satisfied in the project environment. `python -m compileall -q .` passed and `pytest -q tests` passed **342 tests**, including the new minimal-onboarding preservation regression.
- `npm audit --omit=dev --audit-level=critical` exited successfully. npm still reports 26 advisories (20 moderate, 6 high, no critical); automatic remediation would require a breaking Expo / React Native upgrade, so no forced dependency changes were made.
- The exported web app was visually reviewed at 320×800 and 390×844 phone viewports for welcome and authentication. The primary actions and registration fields fit without horizontal overflow. No authenticated session or backend credentials were available, so signed-in Home and Coach screens could not be visually exercised. No simulator or physical device was available; native exports verify bundling only.

## Visual review and limits

The Expo web preview rendered the welcome, login and registration screens at a narrow 320 px viewport. Registration scrolling kept its submit action and account footer reachable. The initial development preview displayed the navigation resolver error recorded above; the production web export and Android/iOS exports built. The minimum-size correction was applied across the component source tree and is guarded in CI. A signed-in review was not possible because this workspace had no configured backend credentials or user session. No native simulator or physical-device session was available, so the exports establish bundle compatibility rather than device-level visual or interaction validation.

The local runtime was Node 22.19.0 while `.nvmrc` pins Node 20.19.4. The current CI/runtime version remains the final compatibility check. No live Supabase, Groq or Render workflows were exercised, and no database migrations were applied.

## Remaining risks and release work

- Review and resolve the 26 remaining npm advisories as compatible upstream Expo/React Native releases become available; do not force a major dependency upgrade without validating SDK compatibility.
- Run authenticated end-to-end flows for onboarding, Coach memory consent and deletion, offline workout recovery, community moderation, and account deletion against a non-production environment.
- Complete physical-device checks for small-screen typography, offline/force-quit recovery, camera permissions and Vision Coach quality before release.
- Apply and verify pending database migrations through the project's approved deployment process; this audit intentionally did not alter a live database.
- Replace the README's manually maintained feature/status claims with release-tagged verification where appropriate.
