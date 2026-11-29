# VYRN Agile Execution Plan

**Parent epic:** [#33 — VYRN product redesign](https://github.com/mohitagg07/Fitness-Ai/issues/33)  
**Delivery model:** Small vertical slices, continuously validated, committed directly to `main` as requested.

## Working agreement

1. Keep the product running. Preserve existing APIs and persisted data contracts unless a separately reviewed migration is required.
2. Plan around user value, not files changed. Each sprint should deliver a usable, testable improvement.
3. Keep commits focused. Do not batch unrelated UI, backend and dependency changes into one risky update.
4. Run relevant validation after each slice: TypeScript, Expo install check, Expo Doctor, Android export, iOS export, backend compile and tests.
5. Inspect CI after commits. A green bundle validates compilation, not visual quality.
6. Do not call a screen visually approved without actual app screenshots from target devices.
7. No new library by default. Check SDK compatibility, platform support, bundle cost and fallback before adding one.
8. Use deterministic backend rules for safety and scores. LLMs explain grounded decisions; they must not manufacture evidence or claim execution before an API confirms it.

## Sprint sequence

### Sprint 0 — Discovery and product contracts
**Issue:** [#34](https://github.com/mohitagg07/Fitness-Ai/issues/34)

Inventory routes, component owners, API calls, mutations, cache keys and persisted data. Mark capabilities existing / partial / proposed. Reconcile README claims, finalize screen contracts and acceptance matrix, establish CI and visual QA baseline.

**Exit:** no major feature is specified without an owner, data source, action path and failure behavior.

### Sprint 1 — Design system and app shell
**Issue:** [#35](https://github.com/mohitagg07/Fitness-Ai/issues/35)

Audit tokens and primitives. Document NativeWind vs StyleSheet usage without wholesale conversion. Align type, surfaces, spacing, buttons, forms, section hierarchy and semantic states. Validate navigation, safe areas, pressed feedback, reduced motion and responsive behavior.

**Exit:** shared primitives are stable and representative screens render consistently on web, Android and iOS.

### Sprint 2 — Home + Coach
**Issue:** [#36](https://github.com/mohitagg07/Fitness-Ai/issues/36)

Make Home the concise daily mission surface and Coach the reasoning / planning / execution surface. Reduce repeated briefing content. Make suggestions relevant to athlete context where available. Expose evidence, uncertainty, tool availability, approval and verified outcomes.

**Exit:** a recommendation travels from Home to Coach, is approved and executed, and the refreshed state shows the real result.

### Sprint 3 — Training lifecycle
**Issue:** [#37](https://github.com/mohitagg07/Fitness-Ai/issues/37)

Refine Before, During and After as distinct states of one training journey. Preserve existing mutation, conflict, outbox and completion protections. Optimize in-session interaction for low friction and one-hand use.

**Exit:** start → log sets → pause / resume → complete → review works through an interrupted network and produces consistent history.

### Sprint 4 — Nutrition + Progress
**Issue:** [#38](https://github.com/mohitagg07/Fitness-Ai/issues/38)

Keep Nutrition dedicated and task-oriented. Focus Progress on real performance trends. Make provenance, units, periods and missing data explicit. Verify food and chart cache invalidation.

**Exit:** each chart and target traces to real athlete records and a defined calculation.

### Sprint 5 — Personalization
**Issue:** [#39](https://github.com/mohitagg07/Fitness-Ai/issues/39)

Make onboarding progressive and resumable. Keep Profile the source of personalization. Propagate changes to dependent screens. Keep memory opt-in, inspectable and deletable.

**Exit:** a profile change demonstrably updates a relevant recommendation without cross-user data leakage.

### Sprint 6 — Release quality
**Issue:** [#40](https://github.com/mohitagg07/Fitness-Ai/issues/40)

Verify UI on representative sizes and both native platforms. Validate offline, stale-cache, partial success, errors and accessibility. Check performance, image loading, keyboard and navigation behavior. Update docs and release notes.

**Exit:** CI is green, device QA evidence is attached, limitations are documented and no critical acceptance item remains open.

## Definition of Done

A story is done only when:
- Acceptance criteria pass.
- Existing behavior is preserved or the change is explicitly documented.
- No fake data or unverified AI activity is introduced.
- TypeScript and relevant automated tests pass.
- Expo compatibility and platform export pass for frontend changes.
- Backend tests pass for backend changes.
- Loading, empty, partial, error and offline cases are checked.
- New controls have accessible labels, disabled / saving feedback and reduced-motion support.
- Changes are committed to `main` and the resulting CI run is inspected.

## Current execution status

- [x] Verified repository permissions and current `main` baseline.
- [x] Confirmed NativeWind / Tailwind and animation, gesture, haptic, image, chart and query libraries are already present.
- [x] Confirmed Nutrition is independent from Progress.
- [x] Confirmed training lifecycle and set-logging infrastructure exists and must be preserved.
- [x] Corrected the documented Coach memory storage / consent description.
- [x] Created the Agile epic and Sprint 0–6 issue backlog.
- [x] Added the screen-to-data / endpoint inventory.
- [x] Complete the source-level route-to-screen and endpoint map in `docs/product/SCREEN_DATA_MAP.md`.
- [x] Publish screen contracts and the acceptance matrix; reconcile the known README memory architecture mismatch.
- [ ] Capture and inspect actual Android/iOS screenshots for the visual QA baseline (requires a real app runtime / device session).
- [x] Start Sprint 1 with shared Button action-state and accessibility hardening ([commit](https://github.com/mohitagg07/Fitness-Ai/commit/7a1f66e2153279f229f00506b55fa627aede2312)).
- [ ] Continue cross-screen visual alignment after the real-device baseline is available.

## Product documentation

- [Product blueprint](VYRN_PRODUCT_BLUEPRINT.md)
- [Screen acceptance matrix](SCREEN_ACCEPTANCE_MATRIX.md)
- [Screen-to-data / API map](SCREEN_DATA_MAP.md)

## Backlog

- Epic: [#33](https://github.com/mohitagg07/Fitness-Ai/issues/33)
- Sprint 0: [#34](https://github.com/mohitagg07/Fitness-Ai/issues/34)
- Sprint 1: [#35](https://github.com/mohitagg07/Fitness-Ai/issues/35)
- Sprint 2: [#36](https://github.com/mohitagg07/Fitness-Ai/issues/36)
- Sprint 3: [#37](https://github.com/mohitagg07/Fitness-Ai/issues/37)
- Sprint 4: [#38](https://github.com/mohitagg07/Fitness-Ai/issues/38)
- Sprint 5: [#39](https://github.com/mohitagg07/Fitness-Ai/issues/39)
- Sprint 6: [#40](https://github.com/mohitagg07/Fitness-Ai/issues/40)
