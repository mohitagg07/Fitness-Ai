# VYRN — Product Architecture & Six-Phase Implementation Specification

**Document status:** Draft architecture baseline for review  
**Prepared:** 1 December 2026  
**Target repository:** `mohitagg07/Fitness-Ai`  
**Target branch:** `main` only  
**Baseline commit inspected:** `ce2848054f382f8f016d179066d0262707b169ee`  
**Product direction:** Refine and preserve the VYRN brand  
**Implementation status:** Specification only; no application behaviour, schema, dependency, deployment or production data has been changed by this document.

---

## 1. Executive direction

VYRN is to become an **Adaptive Athlete Operating System**: a multimodal, agentic coaching product that understands the athlete's training history, constraints, schedule, food preferences, recovery reports and goals, then helps the athlete decide what to do next and follow through.

The product is not a chat interface with workout features attached. The main experience is a continuously updated athlete plan and timeline. Chat, camera analysis, nutrition, recovery, training, community and rewards are specialist capabilities connected to that plan.

### Product promise

> VYRN understands the athlete's context, recommends the next useful action, explains the evidence behind it, and adapts when real life changes the plan.

### Product principles

1. **Athlete-first, not prompt-first.** The home screen should answer “What should I do now, and why?” without requiring a prompt.
2. **Evidence before explanation.** Calculations and safety constraints are deterministic and inspectable. An LLM explains evidence; it does not invent it.
3. **Adapt, do not silently override.** A new workout, programme change, schedule shift or consequential action is a proposal until the athlete approves it.
4. **Unknown is not healthy.** Missing sleep, pain, nutrition, training or wearable data remains unavailable. It is never silently changed to zero, normal or recovered.
5. **Coach the whole day.** Training, food, recovery, sleep, schedule and accountability are coordinated in one timeline.
6. **Multimodal with explicit consent.** Text, voice, images, recorded movement, optional live camera and optional wearable/calendar sources have separate permissions and data-retention rules.
7. **Earn trust over time.** Recommendations are linked to source measurements, time windows, confidence/data coverage and observed outcomes.
8. **One source of truth.** Keep the current main branch and existing FastAPI, Supabase and LangGraph foundations. Consolidate duplicated logic rather than replacing working systems with another stack.

### What success should feel like

An athlete opens VYRN and sees a concise daily briefing, a realistic timeline, the planned workout (or a reason to modify it), remaining nutrition priorities, recovery guidance and the next action. When the athlete reports pain, misses a session, changes availability, logs a difficult set or uploads a video, VYRN updates the relevant proposal and explains what changed.

---

## 2. Repository baseline and branch decision

### 2.1 Current repository baseline

The current main branch was inspected at commit `ce2848054f382f8f016d179066d0262707b169ee` on 1 December 2026.

| Area | Present implementation |
|---|---|
| Mobile application | React Native 0.81, Expo SDK 54, Expo Router, React 19, TypeScript |
| Backend | Python 3.11, FastAPI |
| Agent orchestration | LangGraph |
| LLM inference | Groq provider, configured GPT-OSS-120B model; provider configuration also recognises OpenAI and Gemini |
| Primary database and authentication | Supabase PostgreSQL, Supabase Auth and row-level security |
| Retrieval | ChromaDB safety guardrails; separate source-linked fitness knowledge retrieval |
| 3D surfaces | Three.js and React Three Fiber |
| Client state/data | Custom app store, TanStack Query, secure/local storage |
| Push notifications | Expo push tokens and notification delivery; local wellness reminders |
| Background jobs | Dedicated APScheduler worker, separate from FastAPI web processes |
| Current CI | TypeScript, Expo compatibility/Doctor, Android/iOS bundle exports, backend compilation and pytest |

The repository contains distinct agent modules for Coach, Coach Brain, intent intelligence, research/tool use, workout selection, recovery, nutrition, progress, pattern detection, motivation, consistency, training strategy, programme rewriting and weekly/monthly reviews.

The API already exposes authenticated routes for profiles, workouts, training plans, Coach, memory, mission, nutrition, recovery, progress, decisions, notifications, rewards, community, form analysis, habits, simulation and administration.

### 2.2 Existing product capabilities

| Capability | Current state on main | What must not be overstated |
|---|---|---|
| Daily mission | Server-generated mission endpoint and dashboard | It is not yet one canonical orchestration graph shared with every other Coach surface |
| Conversational Coach | LangGraph workflow, structured responses, bounded read-only tools | Chat is not itself the complete athlete operating system |
| Long-term Coach memory | User-scoped records in Supabase through the conversation store; manual facts and opt-in automatic capture | Retrieval is primarily lexical, and memory is not yet a dedicated typed athlete-memory domain |
| Decision Center | Deterministic signal evaluation and persisted decision history | A weighted favourable-signal percentage is not calibrated probability of being correct |
| Recovery | Check-ins, recent training/RPE/pain observations, missing-data coverage and conservative action labels | It is an estimate based on tracked inputs, not a physiological or clinical readiness measurement |
| Nutrition | Macro calculations, logs, meal suggestions, food lookup and confirm-before-save AI estimates | Food/portion values and targets can be estimates; an AI estimate is not a verified nutrition label |
| Workout lifecycle | Approved plan versions, session/set logging, rest timer, pause/resume, summaries and history | Offline support currently queues individual set writes; the full workout lifecycle is not offline-first |
| Programme adaptation | Pattern detection, training strategy and versioned programme proposals | Changes must remain reviewable and athlete-approved |
| Vision | Recorded-set video upload and pose analysis for squat, deadlift, bench press and push-up from a side view | Not live camera coaching, not certified technique grading, not bar-path tracking and not a medical assessment |
| 3D | Exercise/muscle reference visualisations | An anatomy reference scene is not a measured 3D reconstruction of the athlete |
| Community | Challenges, events, private groups and opt-in alias-based consistency leaderboard | Not yet a complete social network or moderated live competition platform |
| Rewards | Server-authoritative, idempotent rewards and milestones | Rewards must never incentivise overtraining, unsafe behaviour or restrictive eating |
| Notifications | Push registration/delivery, local reminders and account-level preferences | Local wellness reminder settings and server notification preferences are still split |

### 2.3 The 114-commit gap: decision

The branch `feature/vyrn-live-analysis-community-offline` is 59 commits ahead and 114 commits behind current main. A direct tree comparison was performed:

- The old branch has 321 tracked blobs.
- Current main has 325 tracked blobs.
- **Zero files exist only on the old branch.**
- 276 old-branch files are byte-identical to main.
- 45 shared file paths have different content because the two branch tips evolved independently.
- Main has four additional files that are not present on the old branch.

The old branch's key feature suite was already integrated through PR #45, which is merged. PR #47 is also merged and contains subsequent nutrition reliability and mobile UI fixes. The latest main CI run on 1 December 2026 completed successfully for both Expo and backend validation.

**Decision: do not merge, rebase or force-push the old branch.** Its 114-commit divergence is not a list of missing features to recover. The feature capabilities are already represented on main, while main contains later fixes and additional assets/components. The old branch should remain untouched as historical reference until it can be safely archived.

Relevant merged work:
- PR #45 — feature suite and responsive mobile UI: https://github.com/mohitagg07/Fitness-Ai/pull/45
- PR #47 — nutrition 500 fix and mobile UI refinement: https://github.com/mohitagg07/Fitness-Ai/pull/47

### 2.4 Verification boundary

The main-branch CI run is green. That proves the configured automated checks passed; it does not prove production Supabase migrations are applied, deployed services are healthy, physical-device camera behaviour is validated, wearable/calendar integrations exist, or real-world coaching accuracy has been established.

No production Supabase, Render or Expo deployment state is asserted in this document. Phase 1 must verify those environments before enabling any database- or native-runtime-dependent capability.

---

## 3. Product information architecture

Preserve the current VYRN visual identity and use the existing navigation model as the starting point. Avoid adding a tab for every agent or turning the app into a grid of unrelated tools.

### 3.1 Primary destinations

| Destination | Primary purpose | Core experience |
|---|---|---|
| **Home** | Athlete command centre | Today's decision, now/next timeline, readiness context, training focus, nutrition/recovery priorities and accountability |
| **Train** | Execute the approved prescription | Session preparation, live workout, set logging, rest, substitutions, session feedback and completion |
| **Coach** | Ask, understand and approve | Conversational Coach, evidence cards, memory controls, plan proposals, decision explanations |
| **Food** | Make nutrition practical | Food search, meal logging, photo-assisted estimates, meal plans, hydration and grocery planning |
| **Progress** | Understand adaptation | Strength trends, training load, body metrics, recovery history, programme health, weekly/monthly reviews |

Form Analysis/Vision Studio, Community/Groups, Events, Rewards, Decisions and Settings remain accessible as focused sub-screens or contextual entry points. The UI must not flatten every feature into the bottom navigation.

### 3.2 Home: athlete command centre

Home is the product's defining surface. Its hierarchy should be:

1. **Today's decision:** Train, train lighter, recovery check-in, rest proposal, or no personalised recommendation because evidence is insufficient.
2. **Why:** Two or three supporting facts, with measurement source and observation window.
3. **Now / next / later:** A practical timeline; never invent a calendar appointment or claim an action has been scheduled unless a durable event/reminder exists.
4. **Training focus:** Approved workout, time window, duration estimate and primary performance target.
5. **Nutrition focus:** One practical next meal or food-log action, with remaining targets labelled as estimates where applicable.
6. **Recovery focus:** Sleep, soreness, energy, hydration and recovery action.
7. **Progress and accountability:** A small number of trends, milestones and community commitments.

The dashboard should show loading, stale-data, partial-data, offline and error states explicitly. Do not render zero-valued or green “ready” metrics when a data source failed.

### 3.3 Visual design direction

Keep VYRN recognisable:
- Graphite/near-black surfaces as the base.
- Mineral/acid lime for the primary action and positive training emphasis.
- Cyan as a secondary information accent, not a competing primary colour.
- Inter for readable UI text and Space Grotesk for display/numeric emphasis.
- Clear typographic hierarchy, restrained gradients, purposeful photography and real content density.
- Restrained motion and transitions that communicate state changes; respect reduced-motion preferences.
- Avoid generic neon-glass cards, excessive glows, oversized decorative orbs, constant motion and dense micro-labels.

Design every screen for narrow phones, larger text settings, safe areas, keyboard visibility, screen readers and low-end device performance. Target WCAG 2.2 AA contrast where applicable, meaningful accessibility labels and comfortable touch targets. A visual redesign is only accepted when the actual data, interactions, error states and responsive behaviour are also correct.

---

## 4. Target system architecture

### 4.1 Architectural shape

The intended flow is:

**Mobile VYRN app → authenticated FastAPI API → Athlete Context service → deterministic domain services → LangGraph orchestration → Decision/Safety Policy → stored decision and timeline → mobile presentation and permitted notification delivery.**

The LLM is a language and reasoning component inside a controlled workflow. It is not the database, the final safety authority, the source of truth for metrics, or an unrestricted actor.

### 4.2 Responsibilities by layer

| Layer | Responsibility | Must not own |
|---|---|---|
| Mobile client | UI, local workout state, camera capture, media selection, optimistic feedback, offline queue, permission UX | Authoritative training plans, reward balances, decision scores or cross-user access rules |
| API boundary | Authentication, validation, user ownership, request contracts, idempotency and response shaping | Hidden business decisions duplicated across routes |
| Athlete Context | Assemble one versioned snapshot of athlete profile, constraints, recent events, plan, metrics, preferences, time zone and data availability | LLM prose or mutation of source records |
| Domain services | Deterministic calculations for training load, recovery evidence, nutrition targets, progress, schedule constraints, rewards and safety | Unbounded LLM decisions |
| LangGraph orchestration | Coordinate bounded agents/tools, decide which evidence is needed, manage workflow state and produce typed proposals | Direct unrestricted SQL writes or unbounded autonomous loops |
| Decision and Safety Policy | Apply hard constraints, confidence/data coverage rules, approval requirements and action permissions | Natural-language-only safety decisions |
| Persistence | Store source records, plans, sessions, events, decisions, outcomes, preferences and audit data | Treating an LLM summary as a replacement for source measurements |
| Background worker | Scheduled reviews, reminder generation, data maintenance and notification delivery | Duplicating scheduler execution across API replicas |
| Observability/evaluation | Trace agent runs, tool results, policy outcomes, latency, cost and quality regressions | Logging sensitive raw prompts, videos or health details without a defined need |

### 4.3 Keep LangGraph as the single orchestration framework

Do not add CrewAI or another autonomous-agent runtime alongside LangGraph. A second orchestration runtime would duplicate state, tools, retries, approval semantics and observability.

Keep domain agents modular, but make their interfaces typed and deterministic where possible. The word “agent” should describe a bounded responsibility, not imply that every calculation needs an LLM.

### 4.4 Two canonical graph workflows

**A. Daily Mission Graph**

This workflow should become the canonical source for the Home decision and daily plan:

1. Resolve authenticated athlete and local clock.
2. Load a versioned Athlete Context snapshot.
3. Check onboarding/data completeness and consent.
4. Collect hard safety constraints and recent pain reports.
5. Compute training history/load and recovery evidence.
6. Evaluate approved training plan and the day's prescription.
7. Evaluate nutrition targets/logs and practical meal options.
8. Evaluate user availability, sleep/wake preferences and reminder settings.
9. Apply deterministic decision policy and produce one recommendation or “insufficient evidence”.
10. Generate evidence-linked explanation and one to three next actions.
11. Persist the decision run, evidence references and proposed actions idempotently.
12. Render the same result to Home, Coach and timeline.

The current mission endpoint already runs multiple agents concurrently, and the Coach Brain also generates a proactive brief. The target is not to add another layer on top; it is to consolidate the final decision assembly so mission, daily brief and Decision Center cannot disagree.

**B. Coach Conversation Graph**

1. Classify intent with deterministic policy support.
2. Apply high-priority safety routing.
3. Load the minimum required Athlete Context and intent-specific records.
4. Retrieve source-linked fitness knowledge and user-approved memories where relevant.
5. Expose only scoped, read-only tools to the LLM for research.
6. Limit tool rounds and output size.
7. Generate a typed response: explanation, plan draft, nutrition suggestion, recovery guidance, progress review or safe hand-off.
8. Validate the output schema and all numeric claims against retrieved evidence.
9. Persist conversation and feedback separately from durable athlete memory.
10. When a mutation is needed, create an explicit action proposal and route it through an authenticated approval API.

The existing research subgraph already has a strict tool-round limit and read-only, user-scoped tools. Preserve this boundary.

### 4.5 Agent responsibility map

| Agent/domain capability | Reads | Produces |
|---|---|---|
| Context Resolver | Profile, consent, schedule, recent records | Typed Athlete Context snapshot |
| Safety Gate | Pain reports, clinician restrictions, red-flag language, exercise constraints | Allow, restrict, pause, ask or escalate policy result |
| Training Strategist | Approved plan, sessions, set logs, training load and goals | Training recommendation or versioned programme proposal |
| Progress Analyst | Comparable working sets, rep/load history, adherence and body measurements | Evidence-linked trend and plateau hypotheses |
| Recovery Analyst | Sleep check-ins, soreness, energy, effort, training load and optional wearable data | Readiness estimate with coverage and conservative next step |
| Nutrition Planner | Profile, goals, food preferences, allergies, restrictions, logs and trusted food data | Targets, meal alternatives, shopping list and uncertainty |
| Schedule Planner | Local time, available windows, routines, approved plan and optional calendar blocks | Conflict-aware suggested timeline and reminder proposals |
| Vision Analyst | Consented video/image and exercise metadata | Capture-quality result, pose features, rep analysis and limited coaching cues |
| Accountability | Athlete-chosen habits, streaks, groups and challenges | Check-ins, encouragement and progress events |
| Rewards | Server-confirmed eligible events | Idempotent points and achievement records |

Agents should not all run on every request. Intent and mission context determine which capabilities are required. The system should use cached or precomputed facts when fresh enough, with source timestamps.

---

## 5. Canonical athlete context and evidence model

### 5.1 Athlete Context snapshot

Create one typed domain object, assembled server-side for a single athlete and a specific decision timestamp. It should include:

- Identity reference and authenticated user ID.
- IANA time-zone name, UTC instant and athlete-local date.
- Goal, experience, training age and onboarding completeness.
- Current body measurements with observation date and source.
- Available equipment, gym/home location, training preferences and weekly availability.
- Injury/clinician restrictions and athlete-reported movement constraints.
- Approved active programme ID, version and today's prescription.
- Recent sessions, set logs, working/warm-up classification, RPE/RIR, session effort and post-session feedback.
- Training-load facts and comparable strength history.
- Recovery check-in and optional wearable observations.
- Nutrition targets, logged intake, food preferences, allergies, restrictions and source quality.
- Sleep/wake preference, routine constraints and optional calendar availability.
- Notification, camera, wearable, calendar, community and memory consent.
- Per-source availability, freshness, completeness and error status.

Every field must carry a distinction between measured, athlete-reported, inferred, externally sourced, estimated and unavailable values.

### 5.2 Evidence record

A fact used in a consequential recommendation should be traceable to:
- Source type and source record identifier.
- Measurement or observation timestamp.
- Athlete-local date and UTC timestamp where relevant.
- Value and unit.
- Measurement method or model version.
- Lookback window.
- Confidence/data-quality metadata.
- Whether it is directly observed, user-reported, estimated or inferred.

The UI should show a compact evidence explanation, not expose internal chain-of-thought. Explain the actual signals, policy rule and uncertainty without revealing hidden internal reasoning.

### 5.3 Source-of-truth hierarchy

1. Supabase source records and approved plan versions are authoritative.
2. Deterministic derived metrics are reproducible projections from source records.
3. Cached summaries are disposable and rebuildable.
4. LLM text is explanatory content, not authoritative data.
5. Client optimistic state is provisional until confirmed or reconciled by the server.

---

## 6. Decision engine, safety and action governance

### 6.1 Separate four concepts

Do not compress all decision quality into one percentage.

- **Data coverage:** how much required evidence is available.
- **Signal alignment:** whether available evidence supports or conflicts with a recommendation.
- **Model uncertainty:** uncertainty in a derived estimate, such as pose landmark quality or food portion estimation.
- **Outcome calibration:** how often a specific recommendation class performs as expected when outcomes are independently observed.

The current Decision Center derives a percentage from weighted favourable signals. That can be a deterministic signal-alignment indicator, but it must not be presented as a probability of recommendation correctness unless calibrated on held-out outcome data. Rename/relabel existing confidence fields before the product makes stronger claims.

### 6.2 Decision object

Every durable decision should include:
- Decision ID and version.
- Athlete ID and local decision date.
- Decision category and chosen action.
- Status: proposed, approved, rejected, applied, expired or superseded.
- Supporting evidence references and missing inputs.
- Policy rules triggered.
- Human-readable explanation.
- Valid-until time and re-evaluation conditions.
- Source plan version and target schedule event where relevant.
- Athlete feedback and later observed outcome.

### 6.3 Action classes

| Action class | Example | Permission |
|---|---|---|
| Informational | Explain last week's strength trend | No approval required |
| Low-risk suggestion | Suggest a meal from declared food preferences | Athlete chooses |
| Training adjustment proposal | Reduce one session's volume or swap an exercise | Explicit athlete approval |
| Programme mutation | Activate a revised multi-week programme | Explicit approval and immutable version |
| Schedule mutation | Move a workout or create a reminder | Explicit approval or a previously configured automation preference |
| Sensitive external action | Share community progress or link a calendar | Explicit, scoped consent |
| Safety escalation | Stop an aggravating movement or seek urgent help for a red flag | Safety policy takes precedence; no LLM override |

The existing approved-plan/version flow is a critical trust boundary and must be retained.

### 6.4 Safety hierarchy

- Hard safety constraints are evaluated before the LLM recommendation.
- Acute red-flag symptoms route away from exercise coaching and toward appropriate urgent professional care.
- Sharp, worsening or persistent pain must not be “fixed” by an automatic exercise substitution or diagnosis.
- The LLM cannot override a deterministic restriction or invent a medical clearance.
- Never label camera output as an injury-risk score or medical diagnosis.
- Recovery estimates and training-load ratios are not clinical screening tools.
- If required evidence is absent, ask for the minimal relevant check-in or keep the approved plan unchanged with conservative effort guidance.

---

## 7. Athlete memory and privacy architecture

### 7.1 Separate memory classes

| Memory class | Examples | Storage/retention approach |
|---|---|---|
| Profile facts | Goals, equipment, food preferences, schedule preference | Profile/preference tables; athlete-editable |
| Training facts | PRs, completed sessions, sets and feedback | Existing source-of-truth training tables |
| Episodic context | Recent Coach conversations and decisions | Conversation/decision history with retention controls |
| Durable Coach memory | “Prefers evening sessions”, “does not have a cable machine” | Dedicated typed memory records with source, consent and edit/delete |
| Derived behavioural pattern | Common training windows or missed-session patterns | Versioned derived profile with freshness and evidence references |

### 7.2 Target memory record

A durable memory should include:
- User ID, category and normalized fact.
- Source conversation/event reference.
- Created/updated/last-confirmed timestamps.
- Confidence and provenance.
- Explicit/manual versus automatic capture method.
- Consent state and consent version.
- Optional expiry or re-confirmation date.
- Active/deleted status and audit metadata.

The current memory implementation is durable and user-scoped, but records facts as assistant messages in a reserved conversation session and recalls them using lexical token overlap. Keep the existing controls while migrating toward a dedicated typed store in an additive migration. Do not silently turn on automatic memory extraction.

### 7.3 User controls

Provide clear controls to:
- Inspect what VYRN remembers and why.
- Edit, confirm, dismiss or delete a memory.
- Disable automatic capture without losing manually saved facts.
- Delete conversation history separately from training source records.
- Revoke camera, wearable, calendar, push and community permissions independently.

Store only what is needed. Never send raw video or unrelated sensitive context into a language model tool call.

---

## 8. Training intelligence and complete workout lifecycle

### 8.1 Training data model

Treat a workout as a structured lifecycle, not only a list of set writes:

1. A plan is generated or adapted.
2. The athlete reviews and approves an immutable plan version.
3. The client starts a session from that approved version.
4. Each exercise/set is logged with stable IDs and idempotency keys.
5. The athlete can pause, resume, skip or request a replacement.
6. The session is completed with optional RPE, effort, energy, pain and notes.
7. The server validates the final session, calculates derived facts and rewards once.
8. The athlete reviews progress and receives a proposed next adaptation.

Preserve plan snapshots, approved version references, server-side session validation, atomic set logging and idempotent reward events.

### 8.2 Progression engine

Progression must compare like with like:
- Exercise identity and meaningful variation.
- Equipment and loading method.
- Rep range, set type and working-set status.
- Load, reps, RPE/RIR and tempo when recorded.
- Exercise order and session context.
- Comparable time windows and sufficient repeated observations.

Use multiple signals: rep/load progress, estimated 1RM where appropriate and clearly marked, weekly working-set volume, intensity distribution, plan adherence, exercise substitutions and subjective effort/recovery.

Do not infer improvement from a single heavier set if reps, range, equipment or execution are not comparable. Do not prescribe automatic load increases based only on a generic fixed percentage. Deload and programme-block rules should be validated, explained and presented as proposals.

### 8.3 Full session state

The long-term workout state machine should include:
- Planned and cached.
- Ready to start.
- Active.
- Paused.
- Pending sync.
- Syncing.
- Server confirmed.
- Completed.
- Abandoned.
- Conflict/blocked, with explicit recovery action.

A workout must survive app termination, restart, network interruption and token refresh without losing locally captured sets or session events.

---

## 9. Recovery intelligence

### 9.1 Inputs

Use available, time-stamped signals:
- Daily sleep-duration and sleep-quality self-report.
- Soreness by relevant muscle/body area.
- Energy and mood.
- Session effort/RPE and post-session feedback.
- Recent working-set volume and training frequency.
- Pain status and movement-related notes.
- Nutrition observations only when the athlete has logged sufficient data.
- Optional wearable observations such as sleep, resting heart rate or HRV, with explicit consent and clear source labels.

### 9.2 Decision behaviour

- Keep measured recovery, athlete-reported readiness and wearable estimates distinct.
- Show data coverage and missing signals.
- Use conservative recommendations when evidence is sparse or conflicting.
- Explain whether a recommendation is based on self-report, logged training or wearable data.
- Keep the approved weekly programme unchanged until the athlete approves a proposal.
- Avoid deterministic “injury prediction” based on training-load ratios.
- Provide an accessible manual check-in path when a wearable is not connected.

The current weighted recovery implementation is a useful prototype because unavailable inputs remain unavailable and it tracks pain feedback. Its weights and thresholds must be evaluated against real outcomes before they are promoted as a validated athlete-readiness model.

---

## 10. Nutrition intelligence and practical food planning

### 10.1 Inputs and source precedence

1. Verified food database entry and portion selected by the athlete.
2. Packaged-food label or trusted external nutrition source.
3. Athlete-entered recipe/portion with explicit assumptions.
4. AI image/text estimate clearly labelled low/medium confidence and requiring confirmation.

Keep logged intake separate from estimates that have not been confirmed. Do not silently save an AI estimate as fact.

### 10.2 Athlete-specific nutrition

Nutrition planning should consider:
- Goal and training/rest day.
- Complete, current profile measurements.
- Food preference: vegetarian, vegan, eggetarian or non-vegetarian.
- Allergies, exclusions, religious/cultural or personal preference supplied by the athlete.
- Meal timing, budget, cooking access, work/school schedule and locally available ingredients.
- Logged meals and actual remaining targets.
- Whether a target is personalized, estimated or unavailable.

Build practical meal alternatives around real foods and quantities. Indian food patterns should be first-class, including dal, rice, roti, curd, paneer, tofu, eggs, chicken, fish, legumes and common mixed dishes where relevant. Never assume all athletes eat the same diet.

### 10.3 Nutrition safeguards

- Do not claim exact calories from a photo without sufficient portion/recipe data.
- Require confirmation before persisting AI-derived food values.
- Display portion assumptions and data source.
- Do not generate clinical diets or medical nutrition therapy.
- Do not reward calorie restriction or aggressive weight loss.
- If required profile measurements are missing, ask for onboarding completion or mark the target as a generic estimate rather than presenting it as personalized.

The current nutrition route has a confirm-before-save AI estimate path and source/measurement confidence fields. Preserve that explicit confirmation pattern and expand the verified-food catalogue and portion handling.

---

## 11. Schedule intelligence and day planning

### 11.1 One athlete-local clock

Use one server-side clock/context for:
- Current UTC instant.
- IANA time-zone name.
- Athlete-local date and time.
- Date windows for workouts, food logs, check-ins, weekly reviews and reminders.

Store event timestamps in UTC and date-only facts using a clearly defined athlete-local date. Persist the athlete's time zone as a profile preference and validate it against IANA time-zone data. Do not let individual routes choose their own default date semantics.

The repository already has a timezone helper, but multiple services still use direct server dates. Phase 1 must inventory and remove inconsistent date boundaries.

### 11.2 Schedule planner

The planner should combine:
- Approved training plan.
- Athlete's preferred training windows and learned routine.
- Wake/sleep preferences.
- User-entered availability and commitments.
- Optional linked calendar busy blocks, only after explicit OAuth and calendar scope consent.
- Meal and recovery priorities.
- Quiet hours and reminder preferences.
- Travel/time-zone changes and local-day boundaries.

Historical training time is a useful routine hint, not a calendar appointment. The current calendar intelligence learns typical hours from workout timestamps; keep this as a labelled estimate until actual session start-time capture is reliable.

### 11.3 Adaptive timeline

Represent daily items as typed events:
- Workout.
- Meal suggestion.
- Hydration check-in.
- Recovery check-in.
- Walk/cardio/mobility suggestion.
- Sleep wind-down.
- Reminder or community commitment.

Each event must have an owner, source, due window, timezone, status, notification preference and idempotent event key. When an athlete misses a task, propose a realistic adjustment without endlessly pushing every missed item later.

### 11.4 Notification policy

Unify current local wellness reminders and server push preferences into one account-level preference model, while respecting OS permission separately. Support category controls, quiet hours, cadence/cooldowns, snooze, digest and deep links. Track queued, provider-accepted, receipt-confirmed when available, and read as separate statuses. Do not tell the athlete a push was delivered when only an API request was accepted.

---

## 12. Multimodal Vision Coach and 3D analysis

### 12.1 What exists now

The current main branch includes:
- A guided exercise/anatomy reference experience.
- A video upload and server-side pose-analysis route.
- Side-view analysis for squat, deadlift, bench press and push-up.
- MediaPipe Pose and OpenCV processing.
- A transient server-side video file that is deleted after processing.
- Stored pose-derived metrics and a private history record.
- Explicit user consent and a limitation statement.

This is a recorded-set analysis foundation, not live camera coaching. The mobile form-analysis screen currently uses Expo Image Picker for media selection; the project does not yet have a complete live camera pose overlay. The existing Three.js/React Three Fiber model is a visual reference, not measured 3D capture.

### 12.2 Vision roadmap

**Stage 1 — Recorded-set quality and evidence**
- Improve camera-position instructions, framing and lighting checks.
- Detect whether the required joints remain visible.
- Return capture quality separately from movement observations.
- Validate repetition segmentation and exercise-specific angles.
- Add clear “unable to assess” results.
- Support deletion and consent revocation.
- Use reviewed human annotations and a versioned test set.

**Stage 2 — Near-real-time on-device feedback**
- Evaluate a native camera/pose pipeline compatible with the Expo prebuild/EAS workflow.
- Run pose inference locally when device performance permits.
- Render skeletal landmarks and movement phases with low latency.
- Give one correction at a time, only when confidence thresholds are met.
- Keep the session usable when camera permission or inference is unavailable.

**Stage 3 — Advanced biomechanics**
- Add front/side views where exercise mechanics require them.
- Track tempo, range-of-motion consistency and rep-to-rep change.
- Treat barbell/object tracking as a separate vision problem; body landmarks alone do not establish bar path or external load.
- Evaluate whether multi-view or depth-enabled capture justifies a true 3D estimate.
- Compare athlete progression only across comparable exercise and capture conditions.

### 12.3 Validation policy

A movement score must not claim “correct form” or “safe technique” without a defined and reviewed validation programme. Use language such as “movement consistency estimate” where appropriate. Track:
- Model/version and input device.
- Exercise and camera view.
- Capture-quality failures.
- Rep-count precision/recall against annotated clips.
- Joint-angle error against an appropriate reference where available.
- Agreement between model feedback and qualified human reviewers.
- False-positive correction rate and unsupported-feedback rate.
- Device, lighting, clothing, body-size and camera-placement coverage.

No pose output should diagnose an injury or predict injury risk. Do not coach through sharp or worsening pain.

### 12.4 Photo and voice modalities

Extend multimodal input in a staged way:
- Meal photo → candidate foods/portion estimate → athlete confirms before logging.
- Voice input → transcription with edit/confirmation → existing Coach intent pipeline.
- Optional voice playback → short coaching prompts during a session, controllable and disableable.
- Camera/video → consented, minimum-retention movement analysis.

Do not send raw media to the LLM if normalized features are sufficient. Keep source files on device or delete server-side temporary files after processing unless the athlete explicitly opts into a clearly described retention feature.

---

## 13. Offline-first workout and data integrity

### 13.1 Current limitation

The client has a durable AsyncStorage outbox for individual set writes with stable request IDs. The server still needs to create a workout session from an approved plan, and the client relies on server state to restore the active session. Completion is blocked until pending sets sync.

### 13.2 Target offline architecture

Use a local transactional database for the workout domain (evaluate Expo SQLite for the current Expo stack), not a single JSON blob in AsyncStorage.

Before a session:
- Cache the latest server-approved plan version and immutable workout prescription.
- Cache the minimum exercise metadata needed for the session.
- Establish a stable client session ID and plan-version reference.

During a session:
- Persist start, pause, resume, exercise selection, skipped/replaced exercise, set log, rest-timer timestamps, notes, feedback and completion intent locally first.
- Give every command a stable idempotency key.
- Keep a durable local operation journal in dependency order.
- Show local-only, pending, syncing, synced and blocked states accurately.

On reconnect:
- Authenticate and replay commands in order.
- Use server-side idempotency and transactional RPCs.
- Reconcile duplicate response-loss cases without duplicate sets or rewards.
- Resolve expired plan versions or invalid session transitions without deleting the local copy.
- Award PRs, points and official achievements only after server confirmation.
- Preserve a user-visible export/recovery path for blocked local sessions.

Offline AI plan creation is not required. An athlete must have a previously approved plan cached to begin offline.

### 13.3 Data consistency rules

- Workout session and set writes must be idempotent.
- Plan snapshots must be immutable and versioned.
- Rewards must be unique by source event key and awarded server-side.
- Multiple devices must not overwrite the same active workout silently.
- Client clocks must not be treated as authoritative for server ordering.
- Every sync conflict must be explainable and recoverable.

---

## 14. Community, accountability and rewards

### 14.1 Community capabilities

The existing private groups and opt-in consistency leaderboard form the foundation. Expand in this order:
1. Reliable groups: invite, join, leave, owner transfer, membership and visibility.
2. Challenge rules: time window, eligible activity, scoring, completion and anti-cheat validation.
3. Team challenges and accountability partners.
4. Group activity feed, posts, comments and reactions.
5. Events and shared commitments.
6. Moderation, report, block, mute, member removal and owner tools.

Do not ship social publishing before reporting, blocking and moderation controls exist.

### 14.2 Privacy and fair scoring

- Body weight, measurements, nutrition logs, injury data and raw workout logs remain private by default.
- Leaderboards show only data the athlete explicitly opts into sharing.
- A consistency leaderboard measures consistency, not athletic ability.
- Create strength, endurance or skill-based competitions only when scoring definitions are clear, comparable and fraud-resistant.
- Do not rank athletes using hidden medical or body-composition data.

### 14.3 Rewards policy

Keep the server-authoritative idempotent reward ledger. Reward sustainable habits, learning, recovery check-ins and approved participation—not excessive volume, unsafe max attempts, caloric restriction or ignoring pain. Make earning rules visible. Community and reward features must not pressure athletes to expose private data.

---

## 15. Data architecture and migration strategy

### 15.1 Keep current Supabase foundations

Retain PostgreSQL as the source of truth for users, profiles, workout plans, versioned programmes, sessions, exercise logs, nutrition, recovery, conversations, agent state, decisions, notifications, rewards, groups and form-analysis history.

Continue using row-level security and authenticated route ownership checks. Backend service-role access must always filter by the authenticated user ID; never trust a client-supplied user ID.

### 15.2 Proposed additive domain structures

Only create a new table when the existing schema cannot safely represent the need. Candidate structures for later migrations:

| Proposed structure | Purpose | Notes |
|---|---|---|
| Athlete memory records | Typed, user-controlled durable facts | Replace reserved-conversation storage gradually; preserve user controls |
| Decision runs/evidence | Versioned decision, evidence references, policy version and data coverage | Keep source measurements in their source tables |
| Decision outcomes/feedback | Accepted, rejected, modified, completed and observed result | Needed for outcome calibration |
| Schedule events/commitments | Athlete-local event timeline and reminders | Use UTC timestamps plus IANA timezone |
| Notification delivery attempts | Retry, provider acceptance, receipt and read state | Avoid duplicate sends with idempotency keys |
| Offline sync operation ledger | Server-side deduplication and conflict state for client commands | May be represented via existing RPC/idempotency records initially |
| Vision model evaluation metadata | Model version, capture quality, reviewer labels and validation set | Keep raw media retention separate and consent-driven |

Migrations must be additive, ordered and reversible where practical. Never drop/reset user tables to “clean up” the model. Before a schema-dependent UI is enabled, verify the migration in staging and against the actual target Supabase environment. Add an explicit schema-version/health check rather than relying only on a README instruction.

### 15.3 Database transaction boundaries

Use database functions/RPCs for multi-table invariants:
- Create a session from an approved plan version.
- Log a set idempotently and update session totals.
- Complete a session and emit authoritative completion events.
- Approve and activate a programme version.
- Award points exactly once.
- Create/join/leave a group and maintain ownership.
- Claim and mark notification jobs.

Use transaction-level tests for concurrency, retries, duplicate requests and partial failures.

### 15.4 Retrieval and knowledge

Keep safety guardrails distinct from general fitness knowledge. The current small guardrail set uses a deterministic hashed bag-of-words representation; the code itself documents that it is not general-purpose semantic embedding. That is acceptable as a simple secondary keyword signal for a small fixed rule set, but not for open-ended semantic retrieval.

Fitness knowledge already supports source-linked curated material with semantic retrieval when configured and lexical fallback otherwise. Extend it with:
- Trusted sources and source dates.
- Topic/version metadata.
- Retrieval tests for important safety and training questions.
- Source display in the Coach UI.
- A clear fallback when retrieval is unavailable.

Do not treat an embedding match as medical authority. Safety constraints should also be represented as explicit deterministic policy rules.

---

## 16. Reliability, security and observability

### 16.1 Reliability

- Keep the API process stateless; keep the scheduler in the dedicated worker.
- Ensure only one active scheduler instance until distributed job claiming/locking is implemented.
- Use idempotency keys for all retryable writes and deliveries.
- Add request timeouts, bounded concurrency, retries only for retryable failures and clear circuit-breaker/fallback behaviour.
- Do not perform expensive LLM/video work on every dashboard render if a recent valid result can be reused.
- Define freshness windows for every cached agent result.
- Do not let an optional feature failure make the entire app unusable.

### 16.2 Security and privacy

- No service-role key or LLM provider key in the mobile bundle.
- Validate JWT signing configuration at startup.
- Verify ownership for every resource ID and mutation.
- Rate-limit authentication, uploads, invite-code attempts, tool calls and notification actions.
- Validate media type, size, duration and content before inference.
- Scan dependencies and lock versions.
- Store only necessary audit metadata; redact prompt content and personal data from operational logs.
- Use explicit, revocable consent for camera, automatic memory, wearable and calendar integrations.
- Provide user deletion/export flows and retention schedules for conversations, derived facts and media.
- Treat community content as untrusted input; prevent instruction injection through posts or group messages.

### 16.3 Observability

Every Daily Mission and Coach graph run should have a trace/run ID and record:
- Graph and prompt version.
- Agent/node start/end, latency and status.
- Tool names, data-source availability and bounded result sizes.
- Decision policy version and evidence references.
- LLM provider/model, token use, cost and retry/fallback status.
- Proposed action, approval state and later outcome.
- Safety gate outcomes without logging unnecessary raw sensitive content.

Operational metrics:
- Home decision latency and failure rate.
- Athlete-context completeness and stale-source rate.
- LLM/tool failure rate and fallback rate.
- Plan proposal approval/rejection and post-approval completion.
- Workout set sync success, retry and conflict rate.
- Camera capture success, no-result rate and reviewer agreement.
- Notification queued/accepted/receipt/read counts.
- Crash-free sessions, API error rate and p95 latency.

---

## 17. Testing and evaluation strategy

Current main already has a meaningful pytest suite covering Coach, memory, mission decisions, recovery, workouts, nutrition, community, rewards, pose analysis, notifications and migration-related logic. Current CI also checks TypeScript, Expo compatibility/Doctor, Android/iOS exports, backend compilation and backend tests.

Expand this into a layered quality system.

### 17.1 Unit tests
- Recovery missing-data and pain-gating behaviour.
- Macro/portion calculation and source-confidence rules.
- Time-zone and local-day boundary calculations.
- Training progression comparisons and warm-up filtering.
- Decision status transitions and policy priority.
- Memory consent, edit/delete and duplicate detection.
- Pose angles, rep segmentation and capture-quality thresholds.
- Reward scoring and idempotency.

### 17.2 Contract and integration tests
- API request/response schemas and mobile compatibility.
- User ownership and RLS behaviour.
- Supabase RPC transaction invariants.
- Migration order and fresh-database bootstrap.
- LangGraph tool scoping, tool-round cap and malformed-output handling.
- Worker idempotency, quiet hours, retries and multi-time-zone scheduling.
- Offline replay, app restart, duplicate sync and server rejection.

### 17.3 AI evaluation
Maintain a versioned set of anonymized, consented or synthetic scenarios. Evaluate:
- Correct intent and required data retrieval.
- Faithfulness to retrieved facts.
- Numeric accuracy.
- Unsupported-claim rate.
- Safety policy recall and false reassurance rate.
- Appropriate “insufficient evidence” behaviour.
- Plan proposal quality and approval compliance.
- Retrieval source relevance.
- Regression across model/prompt changes.

Run deterministic policy tests independently of the LLM. LLM evaluations should be scored on the final user-visible response and action proposal, not on hidden internal reasoning.

### 17.4 Vision evaluation
Create a reviewed dataset by exercise, camera view, device, body visibility and capture quality. Separate calibration and held-out validation sets. Include low-light, occlusion, partial-body, invalid-angle, multiple-person and no-complete-rep cases. Never use the same clips to tune thresholds and claim validation.

### 17.5 Device and release testing
- Physical Android and iOS camera and media permission tests.
- Low-memory and low-connectivity workout sessions.
- App kill/restart during active workout.
- Dynamic type, screen reader and reduced-motion checks.
- Web build degradation for native-only functionality.
- Real Expo/EAS build validation, not only web preview.

---

## 18. Six-phase implementation roadmap

The phases are sequenced to reduce risk and make each phase useful on its own. They are not six parallel feature branches. Work remains on main as requested, with small, tested, reviewable commits and the branch kept buildable.

### Phase 1 — Baseline, reliability and architecture contracts

**Goal:** Establish the real production baseline and remove data/decision inconsistencies before adding more autonomy.

Scope:
- Reconfirm current main, CI and deployment configuration.
- Verify Supabase migration state through v20 against staging and production; record actual applied versions.
- Verify Render API and worker services, persistent Chroma storage and environment separation.
- Create typed Athlete Context and Evidence contracts.
- Inventory all date/time usage and migrate domain paths to the shared athlete-local clock.
- Audit default measurements and target confidence; do not present estimated defaults as individualized prescriptions.
- Consolidate shared response schemas and idempotency conventions.
- Add API contract tests, migration bootstrap tests and critical user-ownership tests.
- Review error handling, logging redaction and provider configuration.
- Establish baseline p50/p95 latency, LLM/tool cost and CI status.

Acceptance gates:
- A new test database can be migrated in documented order with no destructive reset.
- The same athlete-local date is used by mission, nutrition, recovery, review and notification decisions.
- Missing measurements or failed reads show unknown/estimated, never fabricated healthy values.
- One source record produces consistent values across Home, Coach and Progress.
- Every authenticated data query is user-scoped and tested.
- Main CI remains green.

### Phase 2 — Unified Agentic Athlete Intelligence

**Goal:** Make VYRN a proactive coach with one athlete context and one consistent decision pipeline.

Scope:
- Implement the Daily Mission Graph and migrate current mission/Coach Brain assembly into it.
- Reuse specialized deterministic domain services rather than duplicate calculations.
- Implement the Coach Conversation Graph with intent routing, bounded research tools and structured output validation.
- Introduce typed decision runs, evidence references, action proposals and approval state.
- Separate coverage, signal alignment, estimate uncertainty and calibrated outcome accuracy.
- Improve athlete memory into typed, consent-controlled, reviewable records.
- Create the dynamic daily timeline and schedule planner.
- Persist decision feedback and outcomes for later calibration.
- Make all plan/schedule mutations explicit proposals.

Acceptance gates:
- Home, Coach, Decision Center and notifications use the same decision/run ID or a traceable derived view.
- Repeated identical requests do not create duplicate decisions or actions.
- The LLM cannot bypass a safety gate or directly mutate an approved plan.
- Every consequential recommendation has evidence, missing-data notes and an approval policy.
- Athlete memory can be inspected, edited, deleted and disabled.

### Phase 3 — Intelligent Training and Vision Coach

**Goal:** Upgrade training from set tracking to measurable progression and useful visual feedback.

Scope:
- Canonical exercise metadata and like-for-like performance comparisons.
- Better volume/intensity and working-set analysis.
- Rep/load/RPE progression recommendations with confidence and history.
- Plateau hypotheses across sufficient time windows.
- Programme proposals with version diffs and explicit approval.
- Improve recorded-set analysis capture quality, model metadata and exercise-specific feedback.
- Establish reviewed video benchmark and human review workflow.
- Prototype on-device near-real-time camera overlay only after the recorded pipeline is validated.
- Upgrade 3D scenes to reflect actual analysis output when available, without presenting illustrative anatomy as measured athlete geometry.

Acceptance gates:
- Progress trends exclude warm-ups and compare compatible sets.
- No load increase or deload is applied silently.
- Pose analysis can return “unable to assess” and does not force a score.
- Rep counting and exercise-specific feedback pass held-out annotated tests.
- Model confidence and camera limitations are visible.
- Camera processing has explicit consent and working deletion controls.

### Phase 4 — Integrated Nutrition, Recovery and Daily Life

**Goal:** Make the coach useful between workouts, not only inside the gym.

Scope:
- Unified daily nutrition and recovery context.
- Verified food search, portion handling and photo-assisted estimates with confirmation.
- Practical local meal templates, budget/time/equipment context and grocery planning.
- Sleep, hydration and recovery check-ins with no false precision.
- Optional wearable integration after source mapping and consent.
- Calendar availability integration as an opt-in capability.
- Cross-device notification preferences, quiet hours, cadence, snooze and digest.
- Adaptive timeline that responds to missed tasks and changes in availability.

Acceptance gates:
- AI food estimates are never persisted without athlete confirmation.
- Nutrition target source and profile completeness are visible.
- Recovery reports separate self-report, logged training and wearable input.
- Schedule proposals respect local time, quiet hours and hard calendar conflicts.
- Push delivery states are not misrepresented.

### Phase 5 — Accountability, Community and Rewards

**Goal:** Make healthy consistency easier through social support without exposing private athlete data.

Scope:
- Complete group lifecycle and ownership transactions.
- Challenge rules, scoring and server-derived progress.
- Team challenges and accountability partners.
- Activity feed, comments/reactions and events.
- Moderation, reporting, blocking and abuse prevention.
- Clear privacy controls and alias-based sharing.
- Reward sustainable behaviours with visible earning rules.
- Coach-generated weekly/monthly performance narratives tied to real evidence.

Acceptance gates:
- Private metrics are not exposed by default.
- Every public/community action has a permission and moderation path.
- Challenge completion is server-verified.
- Rewards are idempotent and cannot be farmed through duplicate events.
- No reward incentivises unsafe volume, ignoring pain or caloric restriction.

### Phase 6 — Offline completeness, production excellence and scale

**Goal:** Make the product resilient, observable and trustworthy under real-world conditions.

Scope:
- Local transactional workout database and complete session operation journal.
- Offline start from cached approved plan, full-session restore and ordered sync.
- Conflict resolution, duplicate handling and local recovery/export path.
- Distributed job claiming/locking if worker scale requires it.
- Agent observability, model evaluation dashboards and cost controls.
- Load, soak, security and privacy tests.
- Physical-device QA across supported Android/iOS versions.
- Backup/restore, retention and deletion verification.
- Accessibility and performance audit.
- Production rollout with feature flags and gradual exposure.

Acceptance gates:
- An athlete can finish a cached approved workout without connectivity and sync it later exactly once.
- App termination does not lose logged sets or workout state.
- No duplicate rewards, notifications or plan activations under retries.
- SLOs and alert thresholds are documented and measured.
- Camera, push, offline and native builds pass physical-device tests.
- Rollback and user-data recovery procedures are verified.

---

## 19. Proposed engineering work areas

Implementation should follow the current repository layout and introduce new packages only when a domain boundary is clear.

| Work area | Likely location | First responsibilities |
|---|---|---|
| Athlete Context | Backend domain/service layer | Snapshot builder, evidence/source status, local clock |
| Orchestration | Existing agents package, organized into graph modules | Daily Mission Graph, Conversation Graph, typed graph state |
| Decision policy | Domain/services | Safety priority, confidence/coverage, action proposals |
| Memory | DB/service/API | Typed memory records, consent and lifecycle |
| Training | Agents/services/workout APIs | Canonical exercise data, progression and plan proposal |
| Recovery | Existing recovery agent/service | Evidence contract, source labels, calibration |
| Nutrition | Existing nutrition services/routes | Verified source precedence, photo estimates, local meals |
| Schedule | Existing calendar/scheduler/services | Timeline events, time-zone correctness, reminders |
| Vision | Existing pose service/form-analysis API and mobile screen | Capture QA, evaluation data, later on-device live path |
| Offline | Mobile local data/hooks and workout APIs | SQLite session state, operation journal, idempotent sync |
| Community/rewards | Existing routes/services | Transactions, social safety, fair scoring |
| Observability | Backend middleware/services/worker | Trace IDs, metrics, redacted logs, evaluations |

Do not create placeholder agent modules that only forward prompts to the same LLM. Every new module must have a typed input/output contract, clear owner, test coverage and observable failure mode.

---

## 20. Main-branch execution and change policy

The user-requested working branch is **main**. The stale feature branch is not the source of future work.

To keep main reliable:
1. Make small, logically isolated commits.
2. Run focused unit tests and the full relevant CI before proceeding.
3. Keep database migrations additive and deploy-compatible.
4. Add schema-dependent features behind safe capability checks until the database is verified.
5. Never overwrite production credentials or assume migration/deployment state.
6. Do not force-push, reset or rewrite main history.
7. If a phase fails CI, fix or revert the specific commit before layering more work.
8. Keep the app usable if optional AI, camera, wearable or community systems are unavailable.

A green bundle/test job is necessary, not sufficient. Native physical-device QA, migration verification and production smoke checks remain separate release gates.

---

## 21. Open verification items for Phase 1

These do not block approval of the architecture, but must be checked before code that depends on them is enabled:

- Exact Supabase migration versions applied in staging and production.
- Render API and dedicated worker service configuration and persistent disk settings.
- Whether current production environment variables match the repository's provider and security configuration.
- Whether the current Expo app is tested on supported physical Android and iOS devices.
- Camera upload behaviour under real device codecs, low light, upload interruption and backend memory limits.
- Whether the existing Chroma persistence directory survives deployment/restart.
- Actual push token/receipt delivery behaviour and notification preference enforcement.
- Whether any real calendar or wearable integration is already configured outside this repository.
- Existing user-data retention/export/deletion obligations and operational backup/restore process.

---

## 22. Definition of done for the transformation

VYRN is ready to describe itself as an adaptive, multimodal athlete coach only when all of the following are true:

- One athlete context powers mission, Coach, training, nutrition, recovery, schedule and progress.
- Decisions are evidence-linked, explainable, versioned and safe under missing data.
- The LLM cannot invent authoritative metrics or bypass safety/approval controls.
- Athlete memory is consent-controlled and user-manageable.
- Workouts are versioned, progression-aware and robust to network interruption.
- Nutrition and recovery are practical, source-labelled and integrated into the day.
- Camera feedback has published validation scope and honest limitations.
- Community and reward features protect privacy and discourage harmful incentives.
- Offline state, notifications, migrations, observability and recovery workflows are tested.
- CI, staging, production and physical-device checks all pass their separate release gates.

**Final product standard:** VYRN should be useful on an ordinary day, not only when everything goes perfectly. It should make the next healthy action clearer, reduce the athlete's planning burden, respect their real life, and earn trust by knowing when it does not have enough evidence.

