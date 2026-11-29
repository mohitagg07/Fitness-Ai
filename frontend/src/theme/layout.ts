/**
 * VYRN — Shared layout, elevation and icon tokens.
 */
import { Platform } from 'react-native';
import { SPACING, RADIUS } from './spacing';

export const LAYOUT = {
  screenMargin: 20,
  headerPaddingTop: Platform.select({ ios: 54, android: 40, default: 44 }),
  headerPaddingBottom: SPACING.md,
  headerHeight: 52,
  sectionGap: 28,
  cardGap: 14,
  scrollBottomPad: 120,
};

export const ELEVATION = {
  // VYRN uses borders and surface contrast instead of drop shadows.
  // Keeping these tokens intentionally flat also avoids legacy shadow props
  // on React Native Web and keeps native cards visually consistent.
  none: {},
  low: { elevation: 0 },
  glow: (_color: string) => ({}),
};

export const ICON_SIZE = {
  xs: 13,
  sm: 16,
  md: 21,
  lg: 28,
};

export { RADIUS };
