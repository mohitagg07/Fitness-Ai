// VYRN — Momentum
//
// Streaks and heatmap values come from saved backend history. The level and
// point balance come only from the service-authoritative rewards endpoint;
// this component never derives XP from a streak or guesses a balance.

import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { analyticsApi } from '../../utils/api';
import { useRewardsSummary } from '../../hooks/useRewardsQueries';
import { COLORS, alpha } from '../../theme/colors';
import { SPACING, RADIUS } from '../../theme/spacing';
import Text from '../ui/Text';
import SectionLabel from '../ui/SectionLabel';
import ProgressBar from '../ui/ProgressBar';
import Divider from '../ui/Divider';
import CountUpNumber from '../shared/CountUpNumber';
import { ELEVATION } from '../../theme/layout';
import { TEXT_STYLES } from '../../theme/typography';

interface HeatCell { date: string; sets: number; has_session: boolean; future: boolean; }

interface Props {
  workoutStreak: number;
  proteinStreak: number;
  weeklySessions: number | null;
}

function heatColor(cell: HeatCell) {
  if (cell.future) return 'transparent';
  if (!cell.has_session) return COLORS.cardElevated;
  if (cell.sets >= 15) return COLORS.primaryGreen;
  if (cell.sets >= 8) return alpha(COLORS.primaryGreen, 0.65);
  return alpha(COLORS.primaryGreen, 0.35);
}

function MomentumCard({ workoutStreak, proteinStreak, weeklySessions }: Props) {
  const [heatmap, setHeatmap] = useState<HeatCell[][] | null>(null);
  const { data: rewards } = useRewardsSummary();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await analyticsApi.getHeatmap(4);
        if (!cancelled && res.data?.has_data) setHeatmap(res.data.weeks);
      } catch {
        // The streak counters remain useful when the history endpoint is unavailable.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const milestone = [7, 14, 30, 60, 100].find((day) => day > workoutStreak) ?? null;
  const weeklyPct = weeklySessions !== null ? Math.min(100, (weeklySessions / 7) * 100) : 0;

  return (
    <View style={styles.card}>
      <SectionLabel label="YOUR MOMENTUM" icon="trending-up" color={COLORS.primaryGreen} />

      <View style={styles.statsRow}>
        <StreakStat icon="flame" color={COLORS.gold} label="Workout" value={workoutStreak} />
        <Divider direction="vertical" style={{ height: 40 }} />
        <StreakStat icon="nutrition" color={COLORS.protein} label="Protein" value={proteinStreak} />
      </View>

      <View style={styles.milestoneBlock}>
        <View style={styles.milestoneRow}>
          <Text variant="caption" color={COLORS.textMuted}>NEXT WORKOUT STREAK MARK</Text>
          <Text variant="caption" weight="bold" numeric color={COLORS.text}>{milestone ? `${workoutStreak}/${milestone} days` : `${workoutStreak} days · 100-day mark reached`}</Text>
        </View>
        <ProgressBar progress={milestone ? Math.min(100, (workoutStreak / milestone) * 100) : 100} color={COLORS.gold} />
      </View>

      {weeklySessions !== null && (
        <View style={styles.milestoneBlock}>
          <View style={styles.milestoneRow}>
            <Text variant="caption" color={COLORS.textMuted}>COMPLETED THIS WEEK</Text>
            <Text variant="caption" weight="bold" numeric color={COLORS.text}>{weeklySessions}</Text>
          </View>
          <ProgressBar progress={weeklyPct} color={COLORS.primaryGreen} />
        </View>
      )}

      {rewards ? (
        <View style={styles.rewardBlock}>
          <View style={styles.rewardHeader}>
            <View style={styles.rewardIcon}>
              <Ionicons name="ribbon-outline" size={16} color={COLORS.primaryGreen} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="caption" color={COLORS.textMuted}>VERIFIED VYRN REWARDS</Text>
              <Text variant="body" weight="semibold" color={COLORS.text}>
                Level {rewards.level} · {rewards.level_title}
              </Text>
            </View>
            <Text variant="body" weight="bold" numeric color={COLORS.primaryGreen}>
              {rewards.total_points.toLocaleString()} pts
            </Text>
          </View>
          <ProgressBar progress={rewards.level_progress_pct} color={COLORS.primaryGreen} />
          <Text variant="caption" color={COLORS.textMuted}>
            {rewards.next_level_title
              ? `${rewards.points_to_next_level.toLocaleString()} points to ${rewards.next_level_title}`
              : 'Highest published level reached'}
          </Text>
        </View>
      ) : null}

      {heatmap && (
        <View style={styles.heatmapBlock}>
          <Text variant="caption" color={COLORS.textMuted} style={{ marginBottom: SPACING.sm }}>LAST 4 WEEKS · WORKING-SET ACTIVITY</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.heatmapGrid}>
              {heatmap.map((week, wi) => (
                <View key={wi} style={styles.heatmapCol}>
                  {week.map((cell, di) => (
                    <View key={di} style={[styles.heatCell, { backgroundColor: heatColor(cell) }]} />
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
}

function StreakStat({ icon, color, label, value }: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; value: number }) {
  return (
    <View style={styles.streakStat}>
      <View style={styles.streakTopRow}>
        <Ionicons name={icon} size={18} color={color} />
        <CountUpNumber value={value} style={[TEXT_STYLES.h1, { color: COLORS.text }] as any} />
      </View>
      <Text variant="caption" color={COLORS.textSecondary}>{label} Streak</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: SPACING.lg, marginBottom: SPACING.md,
    backgroundColor: COLORS.card, borderRadius: RADIUS.card,
    borderWidth: 1, borderColor: COLORS.cardBorder, padding: SPACING.xl,
    ...ELEVATION.low,
  },
  statsRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    marginBottom: SPACING.lg, paddingBottom: SPACING.lg,
    borderBottomWidth: 1, borderBottomColor: COLORS.cardBorder,
  },
  streakStat: { alignItems: 'center', gap: 4 },
  streakTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  milestoneBlock: { marginBottom: SPACING.md },
  milestoneRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  rewardBlock: {
    marginTop: SPACING.sm, marginBottom: SPACING.md,
    padding: SPACING.md, borderRadius: RADIUS.button,
    backgroundColor: alpha(COLORS.primaryGreen, 0.055),
    borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.18),
    gap: SPACING.sm,
  },
  rewardHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  rewardIcon: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: alpha(COLORS.primaryGreen, 0.10),
    alignItems: 'center', justifyContent: 'center',
  },
  heatmapBlock: { marginTop: SPACING.sm },
  heatmapGrid: { flexDirection: 'row', gap: 3 },
  heatmapCol: { gap: 3 },
  heatCell: { width: 12, height: 12, borderRadius: 3 },
});

export default React.memo(MomentumCard);
