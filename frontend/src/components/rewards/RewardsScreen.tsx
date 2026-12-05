import React from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS, alpha } from '../../theme/colors';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useRewardsSummary, RewardAchievement, RewardActivity, RewardRule } from '../../hooks/useRewardsQueries';
import { describeApiError } from '../../utils/api';
import Logo from '../shared/Logo';
import ProfileAvatar from '../shared/ProfileAvatar';
import PressableScale from '../ui/PressableScale';
import { blurWebFocus } from '../../utils/blurWebFocus';

function formatEventDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(date);
}

function AchievementTile({ item }: { item: RewardAchievement }) {
  const unlocked = item.unlocked;
  return (
    <View style={[styles.achievementTile, unlocked && styles.achievementUnlocked]}>
      <View style={[styles.achievementIcon, unlocked && styles.achievementIconUnlocked]}>
        <Ionicons
          name={(item.icon || 'ribbon-outline') as keyof typeof Ionicons.glyphMap}
          size={20}
          color={unlocked ? COLORS.primaryGreen : COLORS.textMuted}
        />
      </View>
      <View style={styles.achievementCopy}>
        <View style={styles.achievementTitleRow}>
          <Text style={styles.achievementTitle}>{item.title}</Text>
          <Text style={[styles.achievementStatus, unlocked && styles.achievementStatusUnlocked]}>
            {unlocked ? 'UNLOCKED' : `${item.current}/${item.target}`}
          </Text>
        </View>
        <Text style={styles.achievementDescription}>{item.description}</Text>
        <View style={styles.achievementTrack}>
          <View style={[styles.achievementFill, { width: `${Math.max(0, Math.min(100, item.progress_pct || 0))}%`, backgroundColor: unlocked ? COLORS.primaryGreen : COLORS.borderLight }]} />
        </View>
      </View>
    </View>
  );
}

function ActivityRow({ item }: { item: RewardActivity }) {
  return (
    <View style={styles.activityRow}>
      <View style={styles.activityIcon}>
        <Ionicons name="checkmark-circle-outline" size={17} color={COLORS.primaryGreen} />
      </View>
      <View style={styles.activityCopy}>
        <Text style={styles.activityTitle}>{item.title}</Text>
        <Text style={styles.activityDetail}>{item.detail}</Text>
        <Text style={styles.activityDate}>{formatEventDate(item.created_at)}</Text>
      </View>
      <Text style={styles.activityPoints}>+{item.points}</Text>
    </View>
  );
}

function RuleRow({ item }: { item: RewardRule }) {
  return (
    <View style={styles.ruleRow}>
      <View style={styles.ruleCopy}>
        <Text style={styles.ruleTitle}>{item.title}</Text>
        <Text style={styles.ruleDetail}>{item.detail}</Text>
      </View>
      <Text style={styles.rulePoints}>+{item.points}</Text>
    </View>
  );
}

export default function RewardsScreen() {
  const insets = useSafeAreaInsets();
  const responsive = useResponsiveLayout();
  const { data, isPending, error, isRefetching, refetch } = useRewardsSummary();
  const errorMessage = error
    ? String((error as any)?.response?.data?.detail || describeApiError(error).message)
    : null;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 12,
            paddingBottom: Math.max(insets.bottom, 14) + 32,
            paddingHorizontal: responsive.gutter,
            maxWidth: responsive.pageMaxWidth,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => { void refetch(); }}
            tintColor={COLORS.primaryGreen}
            progressBackgroundColor={COLORS.card}
          />
        }
      >
        <View style={styles.header}>
          <PressableScale
            style={styles.backButton}
            onPress={() => { blurWebFocus(); router.back(); }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={21} color={COLORS.text} />
          </PressableScale>
          <View style={styles.brand}>
            <Logo size="sm" />
            <Text style={styles.brandName}>VYRN</Text>
          </View>
          <View style={{ flex: 1 }} />
          <ProfileAvatar size={36} onPress={() => { blurWebFocus(); router.push('/(tabs)/profile' as any); }} />
        </View>

        <View style={styles.pageHeading}>
          <Text style={styles.eyebrow}>RECOGNISING THE WORK</Text>
          <Text style={styles.pageTitle}>Rewards & milestones</Text>
          <Text style={styles.pageDescription}>Small, verified habits add up. Points recognise consistency; they never measure your worth or your health.</Text>
        </View>

        {isPending && !data ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={COLORS.primaryGreen} />
            <Text style={styles.muted}>Loading your reward history…</Text>
          </View>
        ) : errorMessage && !data ? (
          <View style={styles.errorCard}>
            <Ionicons name="cloud-offline-outline" size={22} color={COLORS.recoveryMed} />
            <Text style={styles.errorTitle}>Rewards aren't connected yet</Text>
            <Text style={styles.errorText}>{errorMessage}</Text>
            <Text style={styles.errorText}>Your workouts, meals and check-ins are not affected. This feature needs the VYRN rewards database migration and matching backend deployment.</Text>
            <PressableScale style={styles.retryButton} onPress={() => void refetch()}>
              <Text style={styles.retryText}>Try again</Text>
            </PressableScale>
          </View>
        ) : data ? (
          <>
            <View style={styles.balanceCard}>
              <LinearGradient
                colors={[alpha(COLORS.gold, 0.16), alpha(COLORS.primaryBlue, 0.10), alpha(COLORS.card, 0.05)]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFillObject}
              />
              <Ionicons name="trophy" size={108} color={alpha(COLORS.gold, 0.10)} style={styles.balanceTrophyWatermark} />
              <View style={styles.balanceTop}>
                <View>
                  <Text style={styles.cardEyebrow}>YOUR POINT BALANCE</Text>
                  <Text style={styles.balanceValue}>{data.total_points.toLocaleString()}</Text>
                  <Text style={styles.balanceCaption}>VYRN points · earned from recorded activity</Text>
                </View>
                <View style={styles.levelMedallion}>
                  <Ionicons name="shield-checkmark-outline" size={27} color={COLORS.primaryGreen} />
                  <Text style={styles.levelNumber}>LVL {data.level}</Text>
                </View>
              </View>
              <View style={styles.levelMeta}>
                <Text style={styles.levelName}>{data.level_title}</Text>
                <Text style={styles.levelNext}>
                  {data.next_level_title
                    ? `${data.points_to_next_level.toLocaleString()} points to ${data.next_level_title}`
                    : 'Top published level'}
                </Text>
              </View>
              <View
                style={styles.levelTrack}
                accessibilityRole="progressbar"
                accessibilityLabel="Progress to next VYRN level"
                accessibilityValue={{ min: 0, max: 100, now: data.level_progress_pct }}
              >
                <View style={[styles.levelFill, { width: `${Math.max(0, Math.min(100, data.level_progress_pct))}%` }]} />
              </View>
              <Text style={styles.levelFootnote}>
                {data.next_level_min === null
                  ? `${data.total_points.toLocaleString()} points earned`
                  : `${data.points_into_level.toLocaleString()} / ${(data.next_level_min - data.current_level_min).toLocaleString()} points in this level`}
              </Text>
            </View>

            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionEyebrow}>HOW POINTS ARE EARNED</Text>
                <Text style={styles.sectionTitle}>Real actions. Clear rules.</Text>
              </View>
            </View>
            <View style={styles.sectionCard}>
              {(data.earning_rules || []).map((rule) => <RuleRow key={rule.event_type} item={rule} />)}
            </View>

            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionEyebrow}>YOUR MILESTONES</Text>
                <Text style={styles.sectionTitle}>Progress worth keeping</Text>
              </View>
              <Text style={styles.sectionCount}>{data.achievements.filter((a) => a.unlocked).length}/{data.achievements.length}</Text>
            </View>
            <View style={styles.achievementList}>
              {data.achievements.map((item) => <AchievementTile key={item.id} item={item} />)}
            </View>

            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionEyebrow}>VERIFIED ACTIVITY</Text>
                <Text style={styles.sectionTitle}>Recent points</Text>
              </View>
            </View>
            <View style={styles.sectionCard}>
              {data.recent_activity.length ? (
                data.recent_activity.map((item) => <ActivityRow key={item.id} item={item} />)
              ) : (
                <View style={styles.emptyActivity}>
                  <Ionicons name="sparkles-outline" size={22} color={COLORS.textMuted} />
                  <Text style={styles.emptyTitle}>Your first points start with a real action</Text>
                  <Text style={styles.emptyCopy}>Complete a planned training day or save a recovery check-in. Your activity will appear here after the backend verifies it.</Text>
                </View>
              )}
            </View>

            <Text style={styles.disclaimer}>{data.disclaimer}</Text>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { width: '100%', alignSelf: 'center', gap: 15 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: 8 },
  backButton: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, marginRight: 9 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  brandName: { color: COLORS.text, fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  pageHeading: { gap: 5, marginBottom: 1 },
  eyebrow: { color: COLORS.primaryGreen, fontSize: 10, fontWeight: '800', letterSpacing: 1.7 },
  pageTitle: { color: COLORS.text, fontSize: 27, fontWeight: '800', letterSpacing: -0.7 },
  pageDescription: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19, maxWidth: 520 },
  loadingCard: { minHeight: 180, borderRadius: 18, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.cardBorder, alignItems: 'center', justifyContent: 'center', gap: 12 },
  muted: { color: COLORS.textMuted, fontSize: 12 },
  errorCard: { padding: 18, borderRadius: 18, backgroundColor: COLORS.card, borderWidth: 1, borderColor: alpha(COLORS.recoveryMed, 0.3), gap: 10 },
  errorTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800' },
  errorText: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 18 },
  retryButton: { alignSelf: 'flex-start', backgroundColor: COLORS.primaryGreen, borderRadius: 11, paddingHorizontal: 15, paddingVertical: 10, marginTop: 3 },
  retryText: { color: COLORS.background, fontSize: 12, fontWeight: '800' },
  balanceCard: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: alpha(COLORS.gold, 0.32), borderRadius: 22, padding: 19, gap: 13, overflow: 'hidden' },
  balanceTrophyWatermark: { position: 'absolute', right: 14, top: 36 },
  balanceTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardEyebrow: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  balanceValue: { color: COLORS.primaryGreen, fontSize: 42, lineHeight: 48, fontWeight: '900', fontVariant: ['tabular-nums'] },
  balanceCaption: { color: COLORS.textMuted, fontSize: 10 },
  levelMedallion: { width: 70, height: 70, borderRadius: 22, borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.3), backgroundColor: alpha(COLORS.primaryGreen, 0.08), alignItems: 'center', justifyContent: 'center', gap: 3 },
  levelNumber: { color: COLORS.primaryGreen, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  levelMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  levelName: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  levelNext: { color: COLORS.textSecondary, fontSize: 10, textAlign: 'right', flexShrink: 1 },
  levelTrack: { height: 8, borderRadius: 99, backgroundColor: COLORS.cardElevated, overflow: 'hidden' },
  levelFill: { height: 8, borderRadius: 99, backgroundColor: COLORS.primaryGreen },
  levelFootnote: { color: COLORS.textMuted, fontSize: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 5 },
  sectionEyebrow: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1.45 },
  sectionTitle: { color: COLORS.text, fontSize: 17, fontWeight: '800', marginTop: 3 },
  sectionCount: { color: COLORS.primaryGreen, fontSize: 11, fontWeight: '800' },
  sectionCard: { borderRadius: 18, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.cardBorder, paddingHorizontal: 14 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  ruleCopy: { flex: 1, gap: 3 },
  ruleTitle: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  ruleDetail: { color: COLORS.textMuted, fontSize: 10, lineHeight: 15 },
  rulePoints: { color: COLORS.primaryGreen, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  achievementList: { gap: 9 },
  achievementTile: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: 16, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.cardBorder },
  achievementUnlocked: { borderColor: alpha(COLORS.primaryGreen, 0.33) },
  achievementIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.cardElevated },
  achievementIconUnlocked: { backgroundColor: alpha(COLORS.primaryGreen, 0.1) },
  achievementCopy: { flex: 1, gap: 5 },
  achievementTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  achievementTitle: { color: COLORS.text, fontSize: 12, fontWeight: '800', flex: 1 },
  achievementStatus: { color: COLORS.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  achievementStatusUnlocked: { color: COLORS.primaryGreen },
  achievementDescription: { color: COLORS.textMuted, fontSize: 10, lineHeight: 14 },
  achievementTrack: { height: 4, borderRadius: 99, overflow: 'hidden', backgroundColor: COLORS.cardElevated },
  achievementFill: { height: 4, borderRadius: 99 },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  activityIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: alpha(COLORS.primaryGreen, 0.09), alignItems: 'center', justifyContent: 'center' },
  activityCopy: { flex: 1, gap: 3 },
  activityTitle: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  activityDetail: { color: COLORS.textMuted, fontSize: 10 },
  activityDate: { color: COLORS.textDim, fontSize: 10, marginTop: 2 },
  activityPoints: { color: COLORS.primaryGreen, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  emptyActivity: { alignItems: 'center', paddingVertical: 23, paddingHorizontal: 10, gap: 8 },
  emptyTitle: { color: COLORS.text, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  emptyCopy: { color: COLORS.textMuted, fontSize: 11, lineHeight: 16, textAlign: 'center', maxWidth: 320 },
  disclaimer: { color: COLORS.textMuted, fontSize: 10, lineHeight: 15, textAlign: 'center', paddingHorizontal: 8, marginTop: 1 },
});
