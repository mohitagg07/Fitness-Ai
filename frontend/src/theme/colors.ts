/**
 * VYRN — Quiet Performance visual system.
 *
 * A mineral graphite canvas, clearly separated surface elevations and one
 * controlled acid-lime action accent create depth without making every card
 * glow. Cyan, violet and warm recovery colors remain semantic signals.
 */
export const COLORS = {
  // Layered graphite surfaces.
  background:     '#080B11',
  backgroundTop:  '#111A25',
  backgroundBot:  '#080D14',
  card:           '#111A25',
  cardElevated:   '#192634',
  cardBorder:     '#2B3B4B',
  inputBg:        '#0D151F',

  // High-contrast neutral type.
  text:           '#F4F6F2',
  textSecondary:  '#B8C3CD',
  textMuted:      '#8795A3',
  textDim:        '#718191',

  // Surface edges.
  border:         '#293847',
  borderLight:    '#3A4B5C',

  // Recovery semantics: never use these for decorative UI.
  recoveryHigh:   '#C6EC72',
  recoveryMed:    '#FFD087',
  recoveryLow:    '#FF7E8D',

  // Performance and recovery data families.
  strain:         '#69D5F5',
  strainGlow:     '#D7FF55',
  sleep:          '#B5A2FF',
  recoveryBlue:   '#70BFFF',

  // VYRN action accent.
  primaryGreen:   '#B7F34A',
  primaryBlue:    '#23BFEA',
  // Primary action gradient sampled from the original emblem palette.
  actionGradientStart: '#B7F34A',
  actionGradientEnd:   '#23BFEA',

  // Coach intelligence.
  // Coach UI uses the same lime-to-cyan identity as the VYRN emblem.
  coachPurple:    '#0C829D',
  coachLavender:  '#A5E8F2',
  coachCyan:      '#23BFEA',
  coachCoral:     '#B7F34A',
  coachMint:      '#75DDBB',
  coachDeep:      '#0B222B',

  // Semantic aliases.
  success: '#C6EC72',
  warning: '#FFD087',
  danger:  '#FF7E8D',
  info:    '#69D5F5',

  // Persistent bottom navigation.
  tabActive:   '#B7F34A',
  tabInactive: '#8795A3',
  tabBg:       '#0A111A',
  tabBorder:   '#293847',

  // Chat.
  userBubble: '#1C2A3A',

  // Achievements.
  gold: '#EBC977',

  // Nutrition data families.
  calories: '#FF9C78',
  protein:  '#F08CB6',
  carbs:    '#B7F34A',
  fat:      '#72C9F4',
  water:    '#62D0F4',

  // Movement visual wells.
  movementTileEnd: '#09131C',
};

/** Returns the semantic recovery color for a 0–100 score. */
export function recoveryColor(score: number): string {
  if (score >= 67) return COLORS.recoveryHigh;
  if (score >= 34) return COLORS.recoveryMed;
  return COLORS.recoveryLow;
}

export function recoveryLabel(score: number): string {
  if (score >= 67) return 'HIGH RECOVERY';
  if (score >= 34) return 'MODERATE RECOVERY';
  return 'LOW RECOVERY';
}

export const alpha = (hex: string, opacity: number): string => {
  const a = Math.round(opacity * 255).toString(16).padStart(2, '0');
  return `${hex}${a}`;
};
