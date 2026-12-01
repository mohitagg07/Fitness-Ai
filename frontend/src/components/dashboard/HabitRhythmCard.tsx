import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useHabitProfile } from '../../hooks/useDashboardQueries';
import { COLORS } from '../../theme/colors';
import { RADIUS, SPACING } from '../../theme/spacing';
import PressableScale from '../ui/PressableScale';
import Text from '../ui/Text';

type HabitDay = {
  typical_hour?: number;
  sessions?: number;
};

type HabitProfile = {
  has_data?: boolean;
  reason?: string;
  summary?: string;
  avoided_days?: string[];
  late_days?: string[];
  weekend_nutrition_dip?: {
    drop_pct?: number;
    avg_weekday?: number;
    avg_weekend?: number;
  } | null;
  typical_schedule?: Record<string, HabitDay>;
  computed_from_sessions?: number;
  minimum_sessions_required?: number;
};

function formatHour(value: number): string {
  const hour = Math.max(0, Math.min(23, Math.round(value)));
  const period = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12} ${period}`;
}

function HabitRhythmCard() {
  const { data, isPending, isError, refetch } = useHabitProfile();
  const profile = data as HabitProfile | undefined;

  const scheduleEntries = useMemo(() => {
    const days = profile?.typical_schedule || {};
    const order = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    return Object.entries(days)
      .filter((entry): entry is [string, HabitDay] => (
        !!entry[1] && typeof entry[1].typical_hour === 'number'
      ))
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .slice(0, 4);
  }, [profile?.typical_schedule]);

  return (
    <View style={styles.card} accessibilityLabel="Your training and daily rhythm">
      <View style={styles.header}>
        <View style={styles.iconWrap}>
          <Ionicons name="time-outline" size={17} color={COLORS.primaryGreen} />
        </View>
        <View style={styles.headerCopy}>
          <Text variant="caption" weight="bold" color={COLORS.primaryGreen} style={styles.eyebrow}>
            DAILY LIFE INTELLIGENCE
          </Text>
          <Text variant="cardTitle" color={COLORS.text}>Your rhythm</Text>
        </View>
        <Text variant="caption" color={COLORS.textMuted} style={styles.windowLabel}>
          LAST 6 WEEKS
        </Text>
      </View>

      {isPending ? (
        <View style={styles.stateRow}>
          <ActivityIndicator size="small" color={COLORS.primaryGreen} />
          <Text variant="caption" color={COLORS.textSecondary}>Reading your recent routine…</Text>
        </View>
      ) : isError ? (
        <PressableScale
          style={styles.stateRow}
          onPress={() => { void refetch(); }}
          accessibilityRole="button"
          accessibilityLabel="Retry loading your routine patterns"
        >
          <Ionicons name="refresh-outline" size={16} color={COLORS.recoveryMed} />
          <Text variant="body" color={COLORS.textSecondary} style={styles.stateCopy}>
            Routine insights are unavailable. Tap to retry.
          </Text>
        </PressableScale>
      ) : !profile?.has_data ? (
        <View style={styles.emptyState}>
          <Ionicons name="sparkles-outline" size={18} color={COLORS.textMuted} />
          <View style={styles.emptyCopy}>
            <Text variant="body" color={COLORS.textSecondary}>
              {profile?.reason || 'Log a few training sessions and VYRN can start learning your routine.'}
            </Text>
            <Text variant="caption" color={COLORS.textMuted} style={styles.helper}>
              Patterns appear only when enough history exists. This is a guide, not a fixed schedule.
            </Text>
          </View>
        </View>
      ) : (
        <>
          <Text variant="body" color={COLORS.textSecondary} style={styles.summary}>
            {profile.summary || 'Your recent activity is building a clearer picture of your routine.'}
          </Text>

          <View style={styles.insightList}>
            {!!profile.avoided_days?.length && (
              <View style={styles.insightRow}>
                <Ionicons name="calendar-clear-outline" size={15} color={COLORS.recoveryMed} />
                <Text variant="caption" color={COLORS.textSecondary} style={styles.insightText}>
                  More unfinished sessions: {profile.avoided_days.join(', ')}
                </Text>
              </View>
            )}
            {!!profile.late_days?.length && (
              <View style={styles.insightRow}>
                <Ionicons name="moon-outline" size={15} color={COLORS.sleep} />
                <Text variant="caption" color={COLORS.textSecondary} style={styles.insightText}>
                  Your logged sessions often run late on {profile.late_days.join(', ')}
                </Text>
              </View>
            )}
            {typeof profile.weekend_nutrition_dip?.drop_pct === 'number' && (
              <View style={styles.insightRow}>
                <Ionicons name="nutrition-outline" size={15} color={COLORS.carbs} />
                <Text variant="caption" color={COLORS.textSecondary} style={styles.insightText}>
                  Weekend protein logging is {profile.weekend_nutrition_dip.drop_pct}% lower than weekdays
                </Text>
              </View>
            )}
          </View>

          {scheduleEntries.length > 0 && (
            <View style={styles.scheduleBlock}>
              <Text variant="caption" weight="bold" color={COLORS.textMuted} style={styles.scheduleLabel}>
                USUAL LOGGED SESSION TIMES
              </Text>
              <View style={styles.scheduleWrap}>
                {scheduleEntries.map(([day, entry]) => (
                  <View key={day} style={styles.scheduleChip}>
                    <Text variant="caption" weight="bold" color={COLORS.textSecondary}>
                      {day.slice(0, 3).toUpperCase()}
                    </Text>
                    <Text variant="caption" weight="bold" color={COLORS.text}>
                      {formatHour(entry.typical_hour as number)}
                    </Text>
                    <Text variant="caption" color={COLORS.textMuted}>
                      {entry.sessions || 0} logs
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <Text variant="caption" color={COLORS.textMuted} style={styles.footer}>
            Based on {profile.computed_from_sessions ?? 0} logged sessions. Times come from session timestamps, not calendar bookings.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    padding: SPACING.lg,
    borderRadius: RADIUS.card,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.md },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#18251D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1 },
  eyebrow: { fontSize: 9, letterSpacing: 1.1 },
  windowLabel: { fontSize: 9, letterSpacing: 0.7 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm },
  stateCopy: { flex: 1 },
  emptyState: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, paddingVertical: SPACING.xs },
  emptyCopy: { flex: 1, gap: 5 },
  helper: { lineHeight: 16 },
  summary: { lineHeight: 20, marginBottom: SPACING.sm },
  insightList: { gap: 8, marginBottom: SPACING.md },
  insightRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  insightText: { flex: 1, lineHeight: 17 },
  scheduleBlock: { paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: COLORS.cardBorder },
  scheduleLabel: { fontSize: 9, letterSpacing: 0.8, marginBottom: SPACING.sm },
  scheduleWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  scheduleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: RADIUS.badge,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  footer: { marginTop: SPACING.md, lineHeight: 15 },
});

export default React.memo(HabitRhythmCard);
