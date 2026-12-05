import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { COLORS, alpha } from '../../theme/colors';
import PressableScale from '../ui/PressableScale';
import { useRewardsSummary } from '../../hooks/useRewardsQueries';
import { blurWebFocus } from '../../utils/blurWebFocus';

export default function RewardsSummaryCard() {
  const { data } = useRewardsSummary();
  if (!data) return null;

  const progress = Math.max(0, Math.min(100, data.level_progress_pct || 0));
  const nextLevelText = data.next_level_title
    ? `${data.points_to_next_level.toLocaleString()} points to ${data.next_level_title}`
    : 'Highest published level reached';

  return (
    <PressableScale
      style={styles.card}
      onPress={() => { blurWebFocus(); router.push('/(tabs)/rewards' as any); }}
      accessibilityRole="button"
      accessibilityLabel={`Rewards. ${data.total_points} points. Level ${data.level}, ${data.level_title}. Open rewards and achievements.`}
    >
      <View style={styles.topRow}>
        <View style={styles.iconWrap}>
          <Ionicons name="ribbon-outline" size={19} color={COLORS.primaryGreen} />
        </View>
        <View style={styles.titleWrap}>
          <Text style={styles.eyebrow}>HABIT MOMENTUM</Text>
          <Text style={styles.title}>Your progress, recognised</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </View>

      <View style={styles.statsRow}>
        <View>
          <Text style={styles.points}>{data.total_points.toLocaleString()}</Text>
          <Text style={styles.label}>VYRN POINTS</Text>
        </View>
        <View style={styles.levelPill}>
          <Text style={styles.levelText}>LEVEL {data.level} · {data.level_title}</Text>
        </View>
      </View>

      <View style={styles.track}>
        <View style={[styles.fill, { width: `${progress}%` }]} />
      </View>
      <Text style={styles.nextLevel}>{nextLevelText}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 0,
    marginBottom: 16,
    padding: 16,
    borderRadius: 19,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minWidth: 0 },
  iconWrap: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: alpha(COLORS.primaryGreen, 0.10),
    alignItems: 'center', justifyContent: 'center',
  },
  titleWrap: { flex: 1, gap: 2 },
  eyebrow: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  title: { color: COLORS.text, fontSize: 14, lineHeight: 18, fontWeight: '700' },
  statsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 9, marginTop: 15, marginBottom: 10 },
  points: { color: COLORS.primaryGreen, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  label: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginTop: 1 },
  levelPill: { borderRadius: 999, borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.32), paddingHorizontal: 10, paddingVertical: 7 },
  levelText: { color: COLORS.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.35, textAlign: 'center' },
  track: { height: 6, borderRadius: 99, overflow: 'hidden', backgroundColor: COLORS.cardElevated },
  fill: { height: 6, borderRadius: 99, backgroundColor: COLORS.primaryGreen },
  nextLevel: { color: COLORS.textMuted, fontSize: 10, marginTop: 7 },
});
