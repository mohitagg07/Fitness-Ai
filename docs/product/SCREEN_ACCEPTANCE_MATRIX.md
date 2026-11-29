# VYRN Screen Acceptance Matrix

A screen is not complete because its happy path looks correct. It is complete when its actions, data integrity and states are verified.

| Experience | Core checks | Data integrity | Failure / edge cases |
|---|---|---|---|
| Onboarding | Step progression, back, resume, validation, completion | Only submitted values persist; missing differs from zero | Interrupted flow, invalid input, save failure |
| Home | Daily mission, workout / recovery CTA, notifications, profile | Real mission / profile / session APIs; photo only for classified session | Rest day, no plan, incomplete profile, missing signals, offline |
| Train — Before | Review, previous-session comparison, edit / replace, start | Draft vs approved vs active version distinguished | Missing load, empty plan, 409 conflict, API failure |
| Train — During | Set entry, RPE/RIR, timer, next movement, pause / skip / finish | Idempotent set log, saved status, session state consistent | Duplicate tap, network loss, pending outbox, app suspension, keyboard |
| Train — After | Summary, planned vs actual, volume, PR, effort feedback | Derived from persisted session; no duplicate completion | Partial session, delayed write, refresh failure |
| Vern Coach | Stream, structured cards, proposal, approval, memory | Real tool metadata / evidence only; approval API confirms action | Stream interruption, unavailable tool, malformed response, denied action |
| Nutrition | Intake, target provenance, macros, food logging, history | Actual logs and valid targets; correct local date | No target, no meals, partial API success, timezone boundary |
| Progress | Ranges, charts, PRs, body metrics, review, recovery | Correct units / periods, comparable records, explicit target | No history, one observation, missing values, stale cache |
| Profile | Goals, metrics, equipment, schedule, injuries, preferences, memory | Validated user-owned fields and respected consent | Validation, save conflict, network failure, delete confirmation |

## Global interaction checks

- [ ] Every visible button has a real action or is disabled with a reason.
- [ ] Pressed, disabled, loading and error states are consistent.
- [ ] Important controls have accessibility labels and state announcements.
- [ ] Tap targets work on small screens.
- [ ] Keyboard and safe areas do not cover primary controls.
- [ ] Reduced-motion preference is respected.
- [ ] Larger text remains readable and does not hide actions.
- [ ] Cached data is not presented as freshly synchronized.
- [ ] Error copy makes the next step clear.
- [ ] No fake scores, photos, achievements, progress or AI/tool status appear.

## Visual sign-off

Capture real Android and iOS screenshots at small, typical and large handset viewports. Inspect Home, Train Before / During / After, Coach, Nutrition, Progress, Profile and onboarding. Compare hierarchy, spacing, typography, photo crop, keyboard / overlay behavior and contrast with the approved art direction. A Metro export or TypeScript pass is not visual sign-off.
