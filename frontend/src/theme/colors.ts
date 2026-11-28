/**
 * VYRN — Quiet Performance visual system.
 *
 * A mineral graphite canvas, clearly separated surface elevations and one
 * controlled acid-lime action accent create depth without making every card
 * glow. Cyan, violet and warm recovery colors remain semantic signals.
 */
export const COLORS = {
  // Layered graphite surfaces.
  background:     '#060B0D',
  backgroundTop:  '#0D191D',
  backgroundBot:  '#060D10',
  card:           '#0D191D',
  cardElevated:   '#142329',
  cardBorder:     '#254145',
  inputBg:        '#0B171B',

  // High-contrast neutral type.
  text:           '#F4F6F2',
  textSecondary:  '#B8C3CD',
  textMuted:      '#8795A3',
  textDim:        '#718191',

  // Surface edges.
  border:         '#20383C',
  borderLight:    '#365458',

  // Recovery semantics: never use these for decorative UI.
  recoveryHigh:   '#C6EC72',
  recoveryMed:    '#FFD087',
  recoveryLow:    '#FF7E8D',

  // Performance and recovery data families.
  strain:         '#00CDEB',
  strainGlow:     '#A8FF00',
  sleep:          '#B5A2FF',
  recoveryBlue:   '#70BFFF',

  // VYRN action accent.
  primaryGreen:   '#A8FF00',
  primaryBlue:    '#00CFF0',
  // Primary action gradient sampled from the original emblem palette.
  actionGradientStart: '#A8FF00',
  actionGradientEnd:   '#00CFF0',

  // Coach intelligence.
  // Coach UI uses the same lime-to-cyan identity as the VYRN emblem.
  coachPurple:    '#00BFD9',
  coachLavender:  '#8AEAF2',
  coachCyan:      '#00CFF0',
  coachCoral:     '#A8FF00',
  coachMint:      '#45D7B7',
  coachDeep:      '#082B29',

  // Semantic aliases.
  success: '#C6EC72',
  warning: '#FFD087',
  danger:  '#FF7E8D',
  info:    '#69D5F5',

  // Persistent bottom navigation.
  tabActive:   '#A8FF00',
  tabInactive: '#8795A3',
  tabBg:       '#0B171B',
  tabBorder:   '#254145',

  // Chat.
  userBubble: '#1C2A3A',

  // Achievements.
  gold: '#EBC977',

  // Nutrition data families.
  calories: '#FF9C78',
  protein:  '#F08CB6',
  carbs:    '#A8FF00',
  fat:      '#54D6EE',
  water:    '#00CFF0',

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
