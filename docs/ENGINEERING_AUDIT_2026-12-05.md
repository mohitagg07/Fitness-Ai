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

## Visual review and limits

The Expo web preview rendered the welcome, login and registration screens at a narrow 320 px viewport. Registration scrolling kept its submit action and account footer reachable. The initial development preview displayed the navigation resolver error recorded above; the production web export and Android/iOS exports built. The minimum-size correction was applied across the component source tree and is guarded in CI. A signed-in review was not possible because this workspace had no configured backend credentials or user session. No native simulator or physical-device session was available, so the exports establish bundle compatibility rather than device-level visual or interaction validation.

The local runtime was Node 22.19.0 while `.nvmrc` pins Node 20.19.4. The current CI/runtime version remains the final compatibility check. No live Supabase, Groq or Render workflows were exercised, and no database migrations were applied.

## Remaining risks and release work

- Review and resolve the 26 remaining npm advisories as compatible upstream Expo/React Native releases become available; do not force a major dependency upgrade without validating SDK compatibility.
- Run authenticated end-to-end flows for onboarding, Coach memory consent and deletion, offline workout recovery, community moderation, and account deletion against a non-production environment.
- Complete physical-device checks for small-screen typography, offline/force-quit recovery, camera permissions and Vision Coach quality before release.
- Apply and verify pending database migrations through the project's approved deployment process; this audit intentionally did not alter a live database.
- Replace the README's manually maintained feature/status claims with release-tagged verification where appropriate.
