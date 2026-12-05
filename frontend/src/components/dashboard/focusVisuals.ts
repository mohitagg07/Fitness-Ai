import { COLORS } from '../../theme/colors';
import type { ImageSourcePropType } from 'react-native';

export type FocusIcon =
  | 'barbell-outline'
  | 'walk-outline'
  | 'body-outline'
  | 'moon-outline'
  | 'alert-circle-outline'
  | 'pulse-outline'
  | 'fitness-outline';

export interface FocusVisual {
  imageSource: ImageSourcePropType | null;
  imageAlt: string;
  icon: FocusIcon;
  label: string;
  accent: string;
}

const PHOTOGRAPHY = {
  strength: {
    imageSource: require('../../assets/vyrn-welcome-hero.jpg'),
    imageAlt: 'Athlete performing a deadlift in a strength training gym',
    icon: 'barbell-outline',
    label: 'STRENGTH',
    accent: COLORS.primaryGreen,
  },
  cardio: {
    imageSource: null,
    imageAlt: '',
    icon: 'walk-outline',
    label: 'CONDITIONING',
    accent: COLORS.strain,
  },
  mobility: {
    imageSource: null,
    imageAlt: '',
    icon: 'body-outline',
    label: 'MOBILITY',
    accent: COLORS.water,
  },
} as const;

function fallback(label: string, icon: FocusIcon, accent: string): FocusVisual {
  return {
    imageSource: null,
    imageAlt: '',
    icon,
    label,
    accent,
  };
}

/**
 * Pick editorial photography only when the server has identified the actual
 * session category. No workout, rest day, safety review, check-in, or unknown
 * workout type receives a misleading generic gym photograph.
 */
export function resolveFocusVisual(
  workoutType?: string | null,
  recoveryAction?: string | null,
): FocusVisual {
  if (recoveryAction === 'pain_review') {
    return fallback('SAFETY REVIEW', 'alert-circle-outline', COLORS.recoveryLow);
  }
  if (recoveryAction === 'rest') {
    return fallback('RECOVERY DAY', 'moon-outline', COLORS.recoveryMed);
  }
  if (recoveryAction === 'check_in') {
    return fallback('CHECK IN', 'pulse-outline', COLORS.recoveryMed);
  }

  const type = String(workoutType || '').trim().toLowerCase();
  if (!type) return fallback('PLAN A SESSION', 'fitness-outline', COLORS.textMuted);

  if (/(run|cardio|endurance|conditioning|aerobic|sprint|track|cycling|cycle|bike|rowing|swim|hiit|metcon|circuit)/.test(type)) {
    return PHOTOGRAPHY.cardio;
  }
  if (/(mobility|stretch|yoga|flexibility|warm.?up|cool.?down)/.test(type)) {
    return PHOTOGRAPHY.mobility;
  }
  if (/(strength|hypertrophy|upper|lower|push|pull|legs?|weight|resistance|powerlift|full.?body)/.test(type)) {
    return PHOTOGRAPHY.strength;
  }

  return fallback('SESSION PLAN', 'fitness-outline', COLORS.textMuted);
}
