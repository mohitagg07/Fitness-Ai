/**
 * VYRN — Typography
 *
 * VYRN's type system pairs Inter for readable language with Space
 * Grotesk for instrumented numeric data. The selection is an original
 * product decision: use a clear editorial sans for language and a distinct,
 * tabular geometric face for scores, weights and workout metrics. It does
 * not reproduce another fitness brand's licensed typography or assets.
 *
 * Both families are loaded through @expo-google-fonts and embedded by the
 * Expo font config plugin (see app.json).
 *
 * IMPORTANT: these fontFamily strings only resolve correctly once
 * useFonts() in app/_layout.tsx has finished loading (see ensureFontsLoaded
 * below). Until then, RN silently falls back to the platform default,
 * which is fine — it's a graceful degradation, not a crash.
 */
import { Platform } from 'react-native';

export const FONTS = {
  // Words — headlines, labels, body text
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extrabold: 'Inter_800ExtraBold',
  black: 'Inter_900Black',

  // Numbers — scores, weights, reps. Space Grotesk's digits are
  // genuinely distinctive (the zero, in particular) and stay visually
  // aligned in a column, which matters for stacked stats (e.g. PR list).
  numericRegular: 'SpaceGrotesk_400Regular',
  numericMedium: 'SpaceGrotesk_500Medium',
  numericSemibold: 'SpaceGrotesk_600SemiBold',
  numericBold: 'SpaceGrotesk_700Bold',

  // Logo wordmark only. Ethnocentric (the look in the brand reference) is
  // a commercial font we can't bundle — this is a deliberate, restrained
  // system fallback used in exactly one place (the <Logo> component), not
  // a silent substitution pretending to be something else.
  logo: Platform.select({ ios: 'System', android: 'sans-serif-black', default: 'System' }),

  // Legacy aliases — kept so any code still importing FONTS.body /
  // FONTS.numeric (the old shape of this file) doesn't break.
  body: 'Inter_400Regular',
  numeric: 'SpaceGrotesk_500Medium',
};

/**
 * Pass directly to useFonts() in the root layout. Must be loaded before
 * any screen renders text using the FONTS family names above.
 */
export const FONT_ASSETS = {
  Inter_400Regular: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
  Inter_500Medium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
  Inter_600SemiBold: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'),
  Inter_700Bold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
  Inter_800ExtraBold: require('@expo-google-fonts/inter/800ExtraBold/Inter_800ExtraBold.ttf'),
  Inter_900Black: require('@expo-google-fonts/inter/900Black/Inter_900Black.ttf'),
  SpaceGrotesk_400Regular: require('@expo-google-fonts/space-grotesk/400Regular/SpaceGrotesk_400Regular.ttf'),
  SpaceGrotesk_500Medium: require('@expo-google-fonts/space-grotesk/500Medium/SpaceGrotesk_500Medium.ttf'),
  SpaceGrotesk_600SemiBold: require('@expo-google-fonts/space-grotesk/600SemiBold/SpaceGrotesk_600SemiBold.ttf'),
  SpaceGrotesk_700Bold: require('@expo-google-fonts/space-grotesk/700Bold/SpaceGrotesk_700Bold.ttf'),
};

// VYRN display eyebrow: compact, high-contrast section label.
export const HEADLINE = {
  fontFamily: FONTS.bold,
  fontWeight: '700' as const,
  textTransform: 'uppercase' as const,
  letterSpacing: 1.2, // ~10% of a ~12-13px label
};

// Big numeric score style (e.g. Recovery %, Strain, CNS Fatigue).
export const SCORE_DISPLAY = {
  fontFamily: FONTS.numericBold,
  fontWeight: '800' as const,
  fontVariant: ['tabular-nums'] as ('tabular-nums')[],
};

// Body copy — the default for ordinary sentences and descriptions.
export const BODY = {
  fontFamily: FONTS.regular,
};

// Section/card labels — small, muted, letter-spaced eyebrow text.
export const EYEBROW = {
  fontFamily: FONTS.bold,
  fontSize: 11,
  fontWeight: '700' as const,
  letterSpacing: 2,
  textTransform: 'uppercase' as const,
};

/**
 * VYRN — canonical type scale.
 *
 * These are the canonical nine typography variants used throughout the
 * app. The seven core reading levels plus display and small are defined here. Screens should use <Text variant="..."/> (see
 * components/ui/Text.tsx) instead of inventing a new fontSize/fontWeight
 * combination. If something doesn't fit one of these seven, it should be
 * reconsidered as one of these seven — not given an eighth.
 *
 *   Display   — a rare, oversized hero value or brand moment.
 *   Hero      — the one big greeting/headline per screen ("Ready to
 *               train, Mohit?", workout-complete title).
 *   H1        — screen-level heading (rare; most screens use Header +
 *               Hero instead).
 *   H2        — section heading ("Recent Workouts", "This Week").
 *   CardTitle — the title inside a card ("Light / Active Recovery").
 *   Body      — default paragraph/label/value text.
 *   Small     — helper and sub-line copy between body and caption.
 *   Caption   — secondary/muted small text (helper copy, timestamps).
 *   Eyebrow   — small uppercase label above a card/section (alias of
 *               EYEBROW above, included here so the whole scale lives
 *               in one lookup table).
 */
export const TEXT_STYLES = {
  // Inter carries the reading hierarchy; Space Grotesk stays reserved for
  // measured values and instrument-like numeric displays.
  display: {
    fontFamily: FONTS.bold,
    fontWeight: '700' as const,
    fontSize: 44,
    lineHeight: 50,
    letterSpacing: -1.0,
  },
  hero: {
    fontFamily: FONTS.bold,
    fontWeight: '700' as const,
    fontSize: 33,
    lineHeight: 39,
    letterSpacing: -0.75,
  },
  h1: {
    fontFamily: FONTS.bold,
    fontWeight: '700' as const,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.35,
  },
  h2: {
    fontFamily: FONTS.semibold,
    fontWeight: '600' as const,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.15,
  },
  cardTitle: {
    fontFamily: FONTS.semibold,
    fontWeight: '600' as const,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.15,
  },
  body: {
    fontFamily: FONTS.regular,
    fontWeight: '400' as const,
    fontSize: 15,
    lineHeight: 21,
  },
  small: {
    fontFamily: FONTS.regular,
    fontWeight: '400' as const,
    fontSize: 13,
    lineHeight: 18,
  },
  caption: {
    fontFamily: FONTS.medium,
    fontWeight: '500' as const,
    fontSize: 11,
    lineHeight: 15,
  },
  eyebrow: {
    fontFamily: FONTS.semibold,
    fontSize: 12,
    fontWeight: '600' as const,
    letterSpacing: 0.2,
  }
} as const;

export type TextVariant = keyof typeof TEXT_STYLES;