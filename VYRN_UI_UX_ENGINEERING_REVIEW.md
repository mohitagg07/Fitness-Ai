# VYRN UI/UX and Front-End Engineering Review

> **Historical review:** source-only review of the 30 November feature branch. Current main includes subsequent Sprint 2–5 changes; see the [5 December engineering audit](docs/ENGINEERING_AUDIT_2026-12-05.md) for the latest inspection and visual-validation limits.

**Branch:** `feature/vyrn-live-analysis-community-offline`  
**Scope:** visual hierarchy, typography, navigation, shared component sizing and high-traffic mobile surfaces  
**Review basis:** source-level inspection of the Expo React Native implementation; not a simulator screenshot review

## Design direction retained

Keep VYRN's graphite surfaces, acid-lime primary action, cyan data accent, Inter reading type and Space Grotesk display/numeric type. This is already a coherent product identity. Replacing it with a generic neon/glass fitness template would reduce differentiation and add visual noise.

## Changes made

### 1. Home — Today’s Focus hero redesign
- Replaced the narrow 96 × 120 side-image layout with a full-width, 184 px image-led hero.
- Added a dark lower gradient so the recommendation remains legible over photography.
- Moved the daily-focus label, contextual status and main recommendation into a consistent lower overlay.
- Kept the explanatory copy, training window, readiness value, reschedule notice and primary CTA in the existing flow beneath the hero.
- Preserved the current dynamic exercise visual and fallback state; no mocked training data was introduced.

### 2. Typography and readability
Applied a restrained readability uplift to existing local text styles in:
- Dashboard
- Train / workout HUD
- Coach
- Nutrition
- Progress
- Challenges
- Private community groups
- Notification preferences
- Settings
- Profile
- Form analysis

The pass raises legacy micro-label styles below 10 px to 10 px and 10 px styles to 11 px. Existing larger headings and body styles are retained. The canonical type scale remains available in `theme/typography.ts`; this is a pragmatic migration step, not a full conversion of every native Text instance to the shared Text primitive.

### 4. Compact-phone bottom navigation

The five equal-width native tab slots now adapt to the available logical screen width and system font scale:
- At widths below 430 dp, the visual labels become **Home / Train / Coach / Food / Stats**. On wider phone/tablet widths below 720 dp, larger system text (font scale above 1.15) also selects the compact labels. Accessibility labels retain the full destination names.
- At 430 dp and wider with standard font scaling, the full **Home / Train / Coach / Nutrition / Progress** labels remain.
- Labels are constrained to one line and use shrink-to-fit with a minimum scale, avoiding the previous unbounded label clipping.
- The tab bar now reserves 72 dp at standard text scale or 78 dp at larger text scale, plus the bottom safe-area inset; label line height is 16/20 dp respectively and Android font padding is disabled on the label.

Layout arithmetic for five equal slots (before the 1 dp side padding on each item): 320 dp = 64 dp per slot; 360 dp = 72 dp; 390 dp = 78 dp; 430 dp = 86 dp. These are breakpoint calculations from the layout code, not measurements from a physical-device render. The latest main-branch compact layout for the Progress sub-navigation and the shared Header text-shrink fix are preserved in this integration.

### 3. Shared controls and geometry
- Compact shared buttons now use a 44 px height and 13 px label (previously 42 px / 12 px).
- Shared card radius changed from 26 px to 22 px to better align with the app's more restrained surface geometry.
- Bottom tab labels increased from 9.5 px to 10.5 px.

## Engineering review observations

### Strengths worth preserving
- Five clear primary destinations: Home, Train, Coach, Nutrition and Progress.
- Expo Router and root-level query persistence already provide a sound app shell.
- The Dashboard uses actual mission, recovery, nutrition and training data; the redesign preserves that data path.
- Shared Button and Card primitives exist and should remain the preferred path for new UI.
- Reduced-motion handling and asynchronous loading/error states are already present in several major flows.

### Remaining design-system work
1. Migrate legacy native Text styles to the canonical type variants so typography is governed from one place, rather than tuned separately in each screen.
2. Standardise screen headers, section spacing, card padding, empty states, loading skeletons and error/retry patterns across every destination.
3. Review small-screen layouts, tablet/web breakpoints, long names, translated copy and accessibility font scaling.
4. Review data charts for readable axis labels, units, range selection and explicit empty/insufficient-data states.
5. Audit every tap target, disabled/busy state, keyboard interaction, modal dismissal, screen-reader label and deep link on physical devices.

### Feature-specific UX still needing a deeper pass
- **Train:** inspect the complete plan-preview → active session → rest → edit/replace exercise → finish flow on phone-sized screens. Do not reduce the active logging controls' prominence.
- **Coach:** validate structured response cards, streaming, keyboard avoidance, long responses, voice states and approval of draft plans.
- **Nutrition:** make meal logging and recent/favourite foods fast; validate empty diary and targets-not-set states.
- **Progress:** reduce chart/card competition and provide a clearer narrative hierarchy between weekly review, trends, recovery and body metrics.
- **Community:** distinguish challenges, events, private groups and leaderboards as separate information structures; preserve opt-in leaderboard privacy. Moderation and competition rules are product requirements, not decorative UI.
- **Form analysis:** distinguish educational movement reference from camera-derived analysis, communicate capture quality and limitations, and make consent, upload state, results and deletion understandable.
- **Settings:** group account, device-level push permission, account-wide notification preferences, quiet hours and training preferences without making them feel like one switch.

## Verification and release status

- Static source inspection completed for the edited screens.
- Checked the redesigned Dashboard and bottom navigation `styles.*` references against their local StyleSheet keys; no missing style references were found.
- Verified the compact navigation breakpoint, short labels, one-line fit settings, 16 dp label line-height and safe-area-based tab-bar height in source.
- Checked the targeted UI files: the font-size rules in those files are now at least 10 px.
- No TypeScript, Expo bundle, iOS simulator, Android emulator, device screenshot, accessibility or end-to-end test was run in this pass. The repository exposes a frontend `typecheck` script, but a passing result is not claimed here.
- GitHub reported no combined status checks and no workflow runs for the inspected branch head at the time of review.
- This branch remains separate from `main`; these changes have not been merged or deployed.

## Recommended next implementation pass

1. Run the app on at least one small Android device and one current iPhone size; inspect screenshots for clipped copy, scroll rhythm, keyboard overlap and safe-area issues.
2. Convert the shared type and screen-shell primitives into the enforced defaults, then migrate individual screens without a global find/replace.
3. Complete screen-specific UX redesigns for Train, Coach and Progress based on actual interaction recordings, not only static mockups.
4. Add component/screen tests for critical interaction states and run `npm run typecheck` plus native build validation before merge.
