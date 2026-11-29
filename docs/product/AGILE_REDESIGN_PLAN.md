# VYRN Product Redesign & Agile Delivery Plan

**Status:** Active delivery plan  
**Baseline branch:** main  
**Baseline commit:** 7a879a44da17887ffd337c5bc3c62e9fad67424b  
**Baseline validation:** [VYRN Mobile CI run 46285966950](https://github.com/mohitagg07/Fitness-Ai/actions/runs/46285966950) — Expo and backend validation passed.

## 1. Product goal

Deliver VYRN as a premium, trustworthy training-performance product. The approved visual concept is the art-direction reference; the implementation must be grounded in real athlete data, robust interactions and the existing backend.

The app must not resemble a generic AI dashboard or a chatbot with fitness cards. Its interface should feel intentionally art-directed, calm, athletic and precise. Every prominent element must answer one of three questions:

1. What matters to this athlete now?
2. What can the athlete do next?
3. What evidence explains the recommendation or result?

## 2. Non-negotiable product principles

- Preserve working authentication, onboarding, workout planning and logging, coach streaming, nutrition operations, profile editing, memory consent, query persistence, API contracts and backend safety checks.
- Never present mock values, stock metrics, fabricated history, invented PRs or speculative recommendations as real athlete data.
- Use editorial photography only where it supports context. It must not displace measurable performance information.
- Use a restrained graphite / acid-lime identity with cyan as a limited semantic accent. Avoid decorative gradients, glow, badges, cards and glass effects repeated without purpose.
- Each screen must have populated, loading, empty, error, offline and (where appropriate) permission-denied states.
- Consequential plan, nutrition or profile changes must be reviewable and require confirmation where appropriate.
- Use deterministic calculations for scores, thresholds and safety constraints. Use the LLM to interpret and communicate grounded context, not invent facts or make safety-critical decisions.
- Keep small-screen ergonomics, accessibility, reduced-motion preference, keyboard handling and safe-area behavior in acceptance criteria.

## 3. Current technical baseline and constraints

The repository is an Expo SDK 54 / React Native 0.81.5 / React 19 / TypeScript application with Expo Router. Existing infrastructure includes TanStack Query persistence, Reanimated 4.1, Gesture Handler, Expo Haptics, Expo Image, React Native SVG, Inter and Space Grotesk, FastAPI, Supabase and LangGraph.

Do not replace these foundations without evidence that a change is necessary.

### Styling decision

Run a bounded NativeWind compatibility spike before adopting Tailwind classes in production screens. Target the stable NativeWind v4 line with Tailwind CSS 3; do not adopt the NativeWind v5 release candidate as the production baseline. Preserve the custom Metro resolver behavior for TanStack Query and prove that Android, iOS and web bundles still work before merging the setup. If integration creates a second styling system without measurable benefit, retain the existing StyleSheet tokens and use NativeWind only for new, well-defined components—or do not adopt it.

### Animation and interaction decision

Reuse Reanimated, Gesture Handler and Expo Haptics already in the app. Add no animation library unless an actual capability gap is demonstrated. Respect reduced-motion settings and never block an essential action behind an animation.

### Charts and photography decision

First audit current SVG charts and API data. Evaluate a new chart package only against actual performance requirements and the exact Expo / React Native compatibility matrix. Do not introduce a Skia dependency solely for visual novelty. Use expo-image and approved editorial assets with explicit loading, fallback and accessibility behavior.

## 4. Experience specifications

### Home — daily mission

**Job:** Give the athlete a clear, personalized next action.

Required content:
- Greeting and local date.
- Today's mission from the actual schedule and training context.
- Readiness / recovery summary with its source and explanation.
- One primary training action.
- One concise coach insight, not a duplicate of the entire Coach screen.
- Nutrition progress and one useful performance snapshot.
- Contextual quick actions.

Acceptance:
- No generic hardcoded session or repeated stock hero photograph.
- Missing profile, missing program, rest day, no recovery data, offline and failed mission states are designed.
- Primary CTA routes to the actual planned workout and carries only validated session context.

### Train — three distinct phases

**Before training — Plan**
- Session intent, exercise order, prescribed sets, reps, load and rest.
- Previous-session performance where available.
- Readiness-based changes with visible reasons and a review step.
- Start, edit and replace actions with appropriate validation.

**During training — Workout HUD**
- One active exercise with an obvious current set.
- Fast weight / rep entry, completed-set state and last-set comparison.
- RPE, rest timer, next-exercise preview and session progress.
- Pause, skip, replace, undo/correct and finish paths.
- Haptics only for meaningful completed actions.

**After training — Session report**
- Planned vs completed work, volume, sets and duration where known.
- Validated PRs and comparison with previous comparable sessions.
- Athlete feedback / RPE.
- Recovery and next-session guidance.

Acceptance:
- Preserve atomic set logging, idempotency, plan-version conflict handling, rest timer, exercise replacement, session recovery and completion safeguards.
- A failed request must never silently mark a set or workout as complete.
- The HUD is usable one-handed and during active training.

### VYRN Coach — agentic, evidence-led assistance

Required behavior:
- Context-aware briefing based on profile, program, recent workouts, nutrition, recovery and consented memory.
- Specialist capabilities (training, nutrition, recovery, progress and memory) exposed only when they actually run.
- Recommendation explanation, evidence, missing context and uncertainty.
- Proposed changes separated from executed changes.
- Confirmation before consequential mutations.
- Execution status, verified result and a feedback path.
- Persistent memory with consent, review, correction and deletion.

Agent interaction contract:

**Observe → Decide → Propose → Confirm → Act → Verify → Learn**

Acceptance:
- No fake agent activity, unsupported claims or invented confidence.
- Tools are scoped to the authenticated user and validated by the backend.
- A plan mutation is idempotent / version-aware and is verified after execution.
- Memory behavior and consent are described accurately in product copy.

### Nutrition — independent product area

Required content:
- User-specific daily calorie and macro targets and remaining amounts.
- Meal timeline and food details.
- Food search / manual entry / quantity editing using existing API capabilities.
- Water tracking where supported.
- History and adherence trends.
- Contextual coach suggestions.

Acceptance:
- Nutrition no longer renders ProgressScreen as a hidden-tab variant.
- Nutrition owns its loading/error/refetch behavior and asks only for the data it needs.
- Targets originate from configured profile / plan data; no arbitrary default target is silently presented as authoritative.
- Existing food logging and navigation hand-offs remain functional.

### Progress — athlete performance centre

Required content:
- Strength trends by exercise.
- Training volume and frequency across selectable periods.
- PRs and verified milestones.
- Consistency and adherence.
- Bodyweight/body measurements only when actually recorded.
- Recovery context and trend relationships, clearly labelled as correlations rather than causes.

Acceptance:
- Real performance data leads the hierarchy; photography is secondary and optional.
- Chart axes, units, periods, empty states and comparisons are explicit.
- Calculations use consistent targets and defensible denominators. Missing targets are not silently replaced with made-up values.

### Profile and onboarding — personalization source of truth

Required content:
- Goals, experience, measurements and preferred units.
- Weekly schedule, available equipment and training constraints.
- Injuries / limitations and movement preferences.
- Nutrition preferences, dietary constraints and goals.
- Coach style, memory consent and privacy controls.

Acceptance:
- Useful first-run prompts explain why fields improve personalization.
- Profile changes update dependent cached views correctly.
- Sensitive fields and memory permissions are explicit, editable and deletable.

## 5. Shared design system

Create and document a small, purposeful component vocabulary before large-scale screen styling:

- Screen layout / safe-area / scroll container.
- App header and section heading.
- Surface variants for hero, standard content, inset and outlined information.
- Primary, secondary, quiet and destructive actions.
- Metric display with unit and context.
- Exercise row, meal row and history row.
- Chart container, legend and empty-data state.
- Coach recommendation with evidence and action.
- Bottom sheet / confirmation dialog.
- Loading skeleton, offline banner, error and empty states.

Tokens are the source of truth for color, typography, spacing, radii, borders and motion. Component variants must be intentional; avoid introducing one-off values to imitate the mockup.

## 6. Agile delivery sequence

Use one-week sprints as the initial cadence, with a review and reprioritization at the end of each sprint. This is a rolling backlog: scope can change after real-device feedback, but acceptance criteria and preservation requirements remain stable.

### Sprint 0 — Baseline and discovery (completed)
- Repository and route inventory.
- Review design tokens, navigation, core components and existing backend capabilities.
- Confirm successful Expo and backend CI baseline.
- Record architecture constraints and delivery acceptance criteria.

### Sprint 1 — Design foundation and first vertical slice
- NativeWind compatibility spike; document adopt / do-not-adopt decision.
- Define and implement missing shared UI primitives on top of existing tokens.
- Create screen-state conventions and interaction checklist.
- Begin independent Nutrition route extraction without breaking current food logging.
- Correct verified data-display inconsistencies uncovered during implementation.

Sprint goal: establish a repeatable quality bar and deliver the first fully independent, functional redesigned section.

### Sprint 2 — Home and personalization
- Make Home's primary mission contextual and data-backed.
- Remove static athlete/workout hero imagery where it implies false personalization.
- Ensure Profile and onboarding completion states are clear.
- Reduce duplicated information between Home and Coach.

Sprint goal: every athlete sees an accurate daily next action.

### Sprint 3 — Train journey
- Refine Before / During / After as distinct states.
- Improve one-handed logging and error recovery.
- Validate plan version, set logging, rest timer and session completion on Android and iOS.

Sprint goal: complete a workout reliably without navigation friction.

### Sprint 4 — Coach and agentic execution
- Contextualize initial prompts and recommendations.
- Build evidence-first proposals and confirmation patterns.
- Verify tool execution and outcome persistence.
- Make consented memory reviewable and correctable.

Sprint goal: coach recommendations result in safe, verifiable actions.

### Sprint 5 — Progress and nutrition analytics
- Complete Nutrition separation and historical views.
- Improve strength, volume, consistency and body-metric charts.
- Audit all targets, units, date windows and calculation fallbacks.

Sprint goal: athletes can trust the numbers and understand their trends.

### Sprint 6 — Production hardening and release candidate
- Accessibility and reduced motion.
- Offline / loading / retry / empty / error coverage.
- Responsive QA on compact and large screens.
- Android and iOS build verification.
- Backend tests, type checks, Expo Doctor, bundle checks and release notes.

Sprint goal: ship a stable, coherent release candidate.

## 7. Definition of Ready

A story is ready only when it has:
- A clear user problem and user journey.
- Screen references and content hierarchy.
- Existing route/component/API/data ownership identified.
- Acceptance criteria for behavior, visual states and accessibility.
- A rollback / preservation note for any existing critical feature.
- Test plan and required platform coverage.

## 8. Definition of Done

A story is done only when:
- The actual screen is implemented in React Native, not just represented by a static mockup.
- Every displayed metric is sourced and labelled correctly.
- Every visible action is wired to a real flow and has success, error and disabled behavior.
- Loading, empty, offline and populated states are reviewed.
- Compact Android and iOS layouts and web preview are validated where supported.
- TypeScript, Expo compatibility, Expo Doctor, platform bundles and relevant backend tests pass.
- No unrelated feature or backend contract regresses.
- The change is committed to main with a descriptive commit message and the validation run is checked.

## 9. Release quality gates

- [ ] TypeScript passes.
- [ ] Expo package compatibility check passes.
- [ ] Expo Doctor passes.
- [ ] Android bundle passes.
- [ ] iOS bundle passes.
- [ ] Backend compile and tests pass.
- [ ] Authenticated data access and Supabase RLS remain intact.
- [ ] Existing workout safeguards remain intact.
- [ ] Manual device walkthrough covers all critical journeys.
- [ ] No fabricated numbers, dead controls or fake agent states remain.

## 10. Delivery discipline

- Work in small, reviewable vertical slices.
- Commit to main as requested; before each write, verify the branch head and use expected-SHA protection.
- Do not claim simulator/device validation when only source and CI were checked.
- Do not add dependencies without a compatibility and maintenance reason.
- After each sprint, report completed stories, CI result, remaining risks and the next sprint goal.

## 11. Sprint 1 execution log — 29 November 2026

**Status: In progress.** The first independent feature vertical slice is implemented and CI-validated. The sprint is not complete: the shared design-system work and NativeWind compatibility spike remain open.

### Completed: Nutrition vertical slice

Changes committed directly to main:

- \`c17936b\` — product plan and Agile delivery baseline.
- \`bed4c17\`, \`0082ae4\` — remove fabricated macro-target fallbacks and scope the legacy Nutrition fetch to Nutrition data.
- \`26a2891\`, \`1e3b5d3\`, \`5d85a25\` — add \`NutritionScreen\`, stabilize its focus refresh, and route the Nutrition tab to the independent screen.
- \`89fcf2c\`, \`2686ecb\`, \`f86f95d\` — aggregate meal logs by \`log_date\`, add explicit unavailable states and fix React Native percentage-width typing.
- \`3b8521c\`, \`76a1ef8\` — count distinct protein log days (not meal rows) and anchor the seven-day window to the backend's returned date.
- \`e806200\` — disclose when backend targets use estimated defaults rather than complete profile measurements.

### Nutrition screen behavior now present

- Dedicated React Native route and screen; the Nutrition tab no longer renders ProgressScreen.
- Daily calories, consumed macros, targets and remaining values from the existing API.
- Clear distinction between personalized profile targets and estimated starting targets.
- Existing food database search, portion selection, server-calculated quick logging and user-reviewed AI food estimate flow retained.
- Meal diary, hydration display, seven-calendar-day calorie history aggregated from actual meal-level log rows, and protein logging consistency (explicitly not target adherence).
- Independent loading, API-error, retry and empty states; pull-to-refresh and Nutrition cache invalidation.
- No new UI libraries or backend migration introduced in this slice.

### Data model findings captured

- \`GET /nutrition/history\` returns individual rows from \`nutrition_logs\`, not day-level rollups. Consumers must aggregate rows by \`log_date\` before charting days.
- \`GET /nutrition/today\` returns a backend date and target-source/confidence metadata. Use the response date as the chart's time-window anchor and disclose estimated targets when profile measurements are missing.
- Historical meal-log rows do not persist a per-day protein target. Do not claim historical protein-target adherence from those rows.

### Validation

Current head at this checkpoint: \`76a1ef89029dcdf045b011971e034f5194325ec9\`.

GitHub Actions [run 46290228637](https://github.com/mohitagg07/Fitness-Ai/actions/runs/46290228637) completed successfully:
- TypeScript check
- Expo package compatibility
- Expo Doctor
- Android bundle
- iOS bundle
- Backend compile
- Backend smoke tests

**Not yet performed:** live authenticated end-to-end testing with a real user account, simulator/emulator visual walkthrough, physical-device touch/keyboard/haptics validation, accessibility audit, or screenshot comparison against the approved visual reference. CI bundle success is not a substitute for those checks.

### Remaining Sprint 1 tasks

1. Complete the NativeWind v4 compatibility spike against Expo SDK 54 and current Metro config; record an adopt / do-not-adopt decision. No NativeWind production setup has been merged yet.
2. Normalize shared UI primitives and document the screen-state / interaction patterns, without forcing a wholesale StyleSheet rewrite.
3. Finish independent Nutrition verification on real devices, including log/estimate/retry flows and the Coach/Home \`openLog\` hand-off.
4. Review the legacy Nutrition branch inside ProgressScreen and decide whether to remove or redirect it after confirming there are no in-app deep-link dependencies.
5. Reassess sprint scope during review before moving to Home.

## 12. NativeWind compatibility spike — result recorded 29 November 2026

**Decision: adopt NativeWind v4 incrementally, with the existing VYRN theme system retained.**

### Implemented

- Added exact runtime dependency \`nativewind@4.2.7\` and development dependency \`tailwindcss@3.4.17\`.
- Added \`frontend/tailwind.config.js\` with VYRN graphite, surface, lime, cyan and typography tokens.
- Added \`frontend/global.css\` and \`frontend/nativewind-env.d.ts\`.
- Updated Babel to use NativeWind's v4 preset and JSX import source while retaining production console stripping.
- Wrapped the existing Metro resolver with \`withNativeWind\` without removing the custom TanStack Query module pins.
- Imported the generated CSS once in the Expo Router root layout.
- Introduced real \`className\` utility usage in the Nutrition screen for layout and surface structure; richer typography, semantic data, complex surfaces and component behavior continue to use the established design tokens and React Native styles.
- Regenerated and committed \`frontend/package-lock.json\` through a temporary GitHub Actions lockfile job, then removed that temporary workflow.

### Validation

Current feature commit: \`0089fb86d494fc5a9fc557d5d6e55f7c52201fd1\`.

GitHub Actions [run 46290957101](https://github.com/mohitagg07/Fitness-Ai/actions/runs/46290957101) completed successfully:
- Locked dependency installation
- Production dependency audit gate
- TypeScript
- Expo package compatibility
- Expo Doctor
- Android export
- iOS export
- Backend compile and smoke tests

This validates that the NativeWind/Tailwind CSS pipeline is accepted by the project's current CI build toolchain and that the custom Metro resolver still bundles. It does **not** replace actual device rendering, interaction, reduced-motion or accessibility QA.

### Styling policy

NativeWind is an authoring layer, not a new visual identity. Continue to use VYRN's semantic tokens and established type scale. Adopt utility classes where they make layout and repetitive spacing easier to maintain. Do not mass-convert StyleSheet components, add animation libraries for decoration, or move design decisions into scattered ad-hoc utility strings. Reusable shared components remain the source of consistency.

## 13. Shared design primitives — first adoption slice

**Implemented:** commit \`c34cdb1d9dbafdebb78ecd8f7201ada640c10935\`.

- Extended the shared app Header with an optional contextual eyebrow label.
- Added reusable \`PageHeading\` and \`SectionHeading\` components using the canonical VYRN Text variants and NativeWind layout utilities.
- Exported the components from the UI component index.
- Refactored Nutrition to consume the shared Header, PageHeading, SectionHeading and Card components rather than maintaining a separate header/title/card vocabulary.
- Kept feature-specific metric and data visualization elements local where their semantics are unique.

GitHub Actions [run 46291362573](https://github.com/mohitagg07/Fitness-Ai/actions/runs/46291362573) passed TypeScript, Expo dependency compatibility, Expo Doctor, Android export, iOS export, backend compile and backend smoke tests.

This is the initial shared-component adoption, not a wholesale migration. The next screens should adopt the primitives where they improve consistency, not mechanically replace every component.

## 14. Home daily mission — contextual focus treatment

**Implemented:** commit \`8097a65e04346fcedcea2e5aa2caea7ce2445593\`.  
**Validation:** GitHub Actions [run 46291828968](https://github.com/mohitagg07/Fitness-Ai/actions/runs/46291828968) is validating this change.

- Removed the single hardcoded Unsplash squat photo that appeared for every athlete and every session.
- Added a small, explicit workout-category-to-editorial-photo resolver for known strength, conditioning/running and mobility session types.
- Rest days, recovery check-ins, safety reviews, missing plans and unknown workout categories use a designed icon fallback rather than a visually misleading photo.
- Added image-load failure fallback so a remote asset failure never leaves a broken hero.
- Updated the daily focus title/status/copy so an unscheduled day says to plan a session, not that a session exists.
- Added photographer/source credit and license references in \`frontend/assets/IMAGE_CREDITS.md\`.

The images are contextual editorial art direction, not athlete-owned photographs or proof of completed activity. The actual schedule, readiness and action remain sourced from the API.

**Still not verified:** remote image behavior on physical devices and on slow/offline connections, visual crop against different screen densities, and full screenshot review.
