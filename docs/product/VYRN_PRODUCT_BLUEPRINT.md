# VYRN Product Blueprint

**Status:** Working product contract for the redesign  
**Visual reference:** Approved graphite / acid-lime / cyan VYRN concept board  
**Principle:** Real product behavior first; visual polish makes that behavior easier to understand.

## 1. Product direction

VYRN is a personal performance system, not a chatbot wrapped in a workout tracker. A returning athlete should understand: what is the most useful next action, why it is recommended, which real signals support it, what requires confirmation, and whether the action actually happened.

The approved concept establishes art direction, not literal content or sample metrics. Numbers, names, exercise prescriptions, scores and food data in a concept image are placeholders unless backed by the authenticated athlete's records.

## 2. Visual language

| Token | Value | Use |
|---|---|---|
| Graphite | `#060B0D` | Main canvas |
| Deep surface | `#0D191D` | Primary content surfaces |
| Elevated surface | `#142329` | Hierarchy and overlays |
| Border | `#20383C` / `#254145` | Separation, used sparingly |
| Acid lime | `#A8FF00` | Primary action and key performance emphasis |
| Cyan | `#00CFF0` | Secondary data family and selective accents |
| Main text | `#F4F6F2` | High-priority content |
| Secondary text | `#B8C3CD` | Supporting information |
| Muted text | `#8795A3` | Metadata only, never critical instructions |

Typography uses Inter for language and Space Grotesk for key numeric displays. Semantic status colors are reserved for their actual meanings, not decoration.

### Anti-template rules

- One dominant message and one primary action per screen.
- Do not render every datum as a rounded card. Use typography, grouped rows, charts, dividers and whitespace to establish hierarchy.
- Gradients are reserved for high-value actions or rare hero treatments. Most surfaces stay quiet and opaque.
- Avoid blanket glows, random badges, repetitive icon tiles, excessive pills, fake AI activity, generic chatbot decoration and decorative charts.
- Do not reuse the same stock photograph across multiple experiences. Use curated, licensed or original photography with documented credits and relevant alt text.
- Photography is editorial context, not evidence of progress. It must never imply an exercise, session type or achievement that the data did not confirm.
- Motion communicates a state change or interaction. Respect reduced-motion preferences.
- Button labels describe the outcome ("Start workout", "Save plan", "Log meal") rather than vague actions.

### Styling convention

NativeWind 4 / Tailwind CSS 3 are already configured alongside a mature React Native `StyleSheet` codebase. Use a deliberate hybrid:

- NativeWind for straightforward layout, spacing and token-based static styling when it improves readability.
- `StyleSheet` for complex responsive composition, animated values, computed dimensions, platform-specific behavior and reusable native primitives.
- Do not convert the app wholesale just to increase utility-class usage.
- New styles consume central VYRN tokens; avoid one-off hex values and arbitrary spacing.
- Shared primitives define button, card, section, input, metric and state behavior.

## 3. Navigation and information architecture

Primary destinations:
- **Home** — today's mission and next best action.
- **Train** — the active training journey: Before, During and After.
- **Vern Coach** — explanation, conversation, proposals and confirmed actions.
- **Nutrition** — independent food logging and intake tracking.
- **Progress** — performance trends, body measurements, recovery, reviews and analytics.

**Profile** remains reachable from the Home / screen header and owns personalization. Onboarding is a guided setup flow, not a permanent tab.

Nutrition is already a dedicated route and screen; keep it independent from Progress.

## 4. Screen contracts

### Onboarding
**Job:** Collect enough reliable context to make the first plan useful without exhausting the athlete.

Cover goal and experience, relevant body metrics, available equipment and training days, movement preferences / limitations, nutrition preferences, coaching style and consent. Break the flow into short steps, preserve progress, validate values, distinguish missing data from zero and explain what can be edited later. Do not present a plan as personalized until the necessary inputs exist.

### Home
**Job:** Answer "What matters today?" within the first viewport.

Priority: greeting and local date; one mission based on real schedule / plan state; today's workout or recovery action with one primary CTA; one reason supported by backend signals; concise recovery, nutrition and recent-performance context; relevant secondary shortcuts.

Respect rest days, safety reviews, missing check-ins, incomplete profiles and unknown session types. Do not show generic gym photography for rest, safety review, check-in or unknown workout categories. Home states the decision; Coach explains it. Do not duplicate the full Coach briefing.

### Train — Before
Show session purpose, exercise sequence, sets, reps, load, rest, cues, previous comparable performance where recorded, source of each target (prescribed / last performed / athlete-entered), readiness adjustments with rationale, and review / edit / replace / start actions.

Unknown loads remain unknown. A draft is not an approved or active plan. Preserve server-side plan version checks.

### Train — During
Show current exercise and set, completed / remaining sets, weight and reps with units, previous-set context where available, RPE / RIR where applicable, rest timer, next movement and clear pause / skip / replace / finish actions.

Keep set logging low-friction and keyboard-safe. Preserve atomic / idempotent set writes, pending offline outbox behavior and safe resume. Do not hide a failed save by auto-advancing. Preserve the existing 409 plan-version conflict behavior.

### Train — After
Show planned versus completed work, volume / duration only when computed from persisted session records, genuine PRs / milestones, optional effort feedback, a comparable-session delta and one useful next recovery action.

Do not represent incomplete sessions as complete, guarantee predicted results or duplicate session completion. Refresh from the server after save.

### Vern Coach
**Job:** Turn context into clear reasoning and consent-aware actions.

The user-facing loop is **Observe → Decide → Propose → Confirm → Act → Verify → Learn**. Support streamed chat, structured responses when useful, grounded rationale, missing-input disclosure, clear draft / approved / executed distinctions, confirmation for consequential changes, verified action outcomes and inspectable memory.

Only show tools / agents as active when backend activity metadata confirms their use. Never invent tools, confidence, sources or results. Failed tools are unavailable, not successful. Workout proposals do not activate until the existing plan approval flow succeeds. Deterministic safety rules remain authoritative; do not expose hidden internal reasoning.

### Nutrition
Keep a dedicated task-oriented surface for actual intake, valid targets, target provenance (profile vs estimated), meal timeline and details, add / edit / delete food flow, hydration when supported and short intake history.

Missing target is "not set", never silently replaced with an arbitrary number. Partial API success should preserve the data that did load. Successful mutations invalidate relevant queries. Respect local-date / timezone grouping. Distinguish measured / user-entered food values from estimates.

### Progress
Focus on strength progression, training volume and consistency, actual PRs, recorded bodyweight / measurements, recovery patterns, weekly review and deeper analytics.

Charts require clear title, unit, period and scale. Missing data is not zero progress. Comparisons use comparable sessions / periods. Do not infer trends from too few observations. Body photography is optional and user-controlled; performance evidence stays primary. Protein adherence is calculated only where an explicit valid target exists.

### Profile
Own goals, experience, body measurements, equipment, schedule, movement limitations, nutrition preferences, coach style, memory consent, saved facts, units and account / privacy controls.

Each editable field has validation, save feedback and a failure path. Incomplete fields explain why they matter. Profile changes refresh dependent screens. Automatic memory remains opt-in; users can inspect and delete saved facts. Do not persist speculative symptoms, hypothetical examples or third-party details as facts.

## 5. Cross-screen state contract

| State | Required behavior |
|---|---|
| Initial loading | Stable layout / skeleton; don't shift the primary action |
| Empty | Explain what is missing and how to create the first record |
| Partial | Preserve successfully loaded data and label unavailable sections |
| Error | Human-readable reason and retry path; no fabricated fallback values |
| Offline | Show cached data only when actually available; label stale state |
| Populated | Show data freshness / period where it changes interpretation |
| Saving | Prevent duplicate submission and show progress |
| Success | Confirm the action and refresh relevant data |
| Reduced motion | Remove / simplify non-essential movement |

## 6. Shared component system

Refine existing primitives rather than creating a competing UI kit: screen shell / safe-area container; header and page heading; section heading / divider; primary / secondary / ghost / destructive buttons; form field / validation message; content and quiet surfaces; metric / score display with label and source; chart container / accessible summary; exercise row / set logger; meal row; coach recommendation / evidence / approval panel; bottom sheet / modal; empty / offline / loading / error states.

Share a component when its behavior and meaning are genuinely shared. Do not create abstractions that merely hide one-off markup.

## 7. Verified source baseline

- Expo SDK 54, React Native 0.81.5, React 19.1 and strict TypeScript.
- NativeWind 4.2.7 and Tailwind CSS 3.4.17 configured through Babel, Metro and `global.css`.
- Reanimated 4, Gesture Handler, Expo Haptics, Expo Image, SVG and FlashList are installed.
- TanStack Query and persisted-cache infrastructure are installed.
- Theme tokens live in `frontend/src/theme`; shared primitives live in `frontend/src/components/ui`.
- Home uses mission summary data and a category-aware photography resolver.
- Coach has streamed chat, structured decision rendering and a memory interface.
- Workout HUD has plan preview, set logging, previous-set context, RPE, rest timer, offline mutation support and session completion.
- Nutrition is a dedicated screen.
- Progress contains body, nutrition, recovery, review and analytics experiences.
- Profile and onboarding already collect several personalization inputs.

### Coach memory architecture truth

Personal facts are stored in user-scoped Supabase `ai_conversations` records with reserved session ID `__vyrn_memory__`, not in ChromaDB. Recall fetches facts and applies lexical token / category overlap with recency fallback. Automatic extraction defaults off and only runs when the athlete explicitly enables it; current extraction uses conservative rules over first-person messages. ChromaDB is used for fitness / safety knowledge retrieval. Do not describe Coach memory as semantic vector search until that is implemented and tested.

## 8. Dependency policy

Prefer already-installed libraries and verify compatibility with this app's Expo SDK before adding anything. Current candidates include NativeWind / Tailwind, Reanimated, Gesture Handler, Expo Haptics, Expo Image, React Native SVG, TanStack Query and FlashList.

Do not add chart, icon, animation, blur or form libraries unless a concrete requirement cannot be met by the current stack. Document native compatibility, bundle impact and fallback before adoption.

## 9. Visual sign-off

The approved concept board is art direction; it is not proof that every pictured feature or sample value exists. Visual sign-off requires screenshots captured from the actual app on target devices and compared against this blueprint.
