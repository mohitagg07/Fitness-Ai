// VYRN — verified achievement summary
//
// Achievement progress is sourced from /api/rewards/summary. The optional
// workoutStreak prop is retained for older call sites, but never used to
// invent unlocks, points or levels on the client.

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { COLORS, alpha } from '../../theme/colors';
import { SPACING, RADIUS } from '../../theme/spacing';
import Text from '../ui/Text';
import SectionLabel from '../ui/SectionLabel';
import ProgressBar from '../ui/ProgressBar';
import PressableScale from '../ui/PressableScale';
import { useRewardsSummary } from '../../hooks/useRewardsQueries';

export default function AchievementCard({ workoutStreak: _workoutStreak }: { workoutStreak?: number }) {
  const { data } = useRewardsSummary();
  void _workoutStreak;
  if (!data) return null;

  const unlocked = data.achievements.filter((item) => item.unlocked).length;
  const next = data.achievements.find((item) => !item.unlocked);
  const featured = data.achievements.filter((item) => item.unlocked).slice(-3);

  return (
    <PressableScale
      style={styles.card}
      onPress={() => router.push('/(tabs)/rewards' as any)}
      accessibilityRole="button"
      accessibilityLabel={`Achievements. ${unlocked} of ${data.achievements.length} unlocked. Open rewards.`}
    >
      <View style={styles.heading}>
        <SectionLabel label="ACHIEVEMENTS" icon="trophy" color={COLORS.gold} />
        <Text variant="caption" color={COLORS.textMuted}>{unlocked}/{data.achievements.length} unlocked</Text>
      </View>

      {next ? (
        <View style={styles.nextBlock}>
          <View style={styles.nextTop}>
            <View style={styles.iconWrap}>
              <Ionicons name={next.icon as keyof typeof Ionicons.glyphMap} size={18} color={COLORS.primaryGreen} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="cardTitle" color={COLORS.text}>{next.title}</Text>
              <Text variant="caption" color={COLORS.textSecondary}>{next.description}</Text>
            </View>
          </View>
          <View style={styles.progressRow}>
            <Text variant="caption" color={COLORS.textMuted}>VERIFIED PROGRESS</Text>
            <Text variant="caption" weight="bold" numeric color={COLORS.text}>{next.current}/{next.target}</Text>
          </View>
          <ProgressBar progress={next.progress_pct} color={COLORS.primaryGreen} />
        </View>
      ) : (
        <Text variant="body" color={COLORS.textSecondary}>Every published achievement is unlocked. Keep building healthy habits.</Text>
      )}

      {featured.length > 0 ? (
        <View style={styles.badgeRow}>
          {featured.map((item) => (
            <View key={item.id} style={styles.miniBadge}>
              <Ionicons name={item.icon as keyof typeof Ionicons.glyphMap} size={14} color={COLORS.gold} />
            </View>
          ))}
          <Text variant="caption" color={COLORS.textMuted} style={{ marginLeft: 'auto' }}>
            View all milestones
          </Text>
          <Ionicons name="arrow-forward" size={13} color={COLORS.textMuted} />
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: alpha(COLORS.gold, 0.22),
    padding: SPACING.xl,
  },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  nextBlock: { marginTop: SPACING.md, gap: SPACING.sm },
  nextTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  iconWrap: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: alpha(COLORS.primaryGreen, 0.10),
    alignItems: 'center', justifyContent: 'center',
  },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.md },
  miniBadge: {
    width: 27, height: 27, borderRadius: 9,
    backgroundColor: alpha(COLORS.gold, 0.10),
    borderWidth: 1, borderColor: alpha(COLORS.gold, 0.25),
    alignItems: 'center', justifyContent: 'center',
  },
});

