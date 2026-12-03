import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStore } from '../../store';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { HOME_HERO_IMAGE } from '../../assets/homeHeroImage';
import { useMissionSummary, useRefreshDashboard, useWeeklyStats } from '../../hooks/useDashboardQueries';
import { describeApiError, notificationsApi, progressApi, recoveryApi } from '../../utils/api';
import { useCommunityFeed } from '../../hooks/useCommunityQueries';
import { COLORS, alpha, recoveryColor } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import ProfileAvatar from '../shared/ProfileAvatar';
import Logo from '../shared/Logo';
import PressableScale from '../ui/PressableScale';
import Button from '../ui/Button';
import RecoveryCheckInModal, { RecoveryCheckInValues } from './RecoveryCheckInModal';
import ProgramEvolutionCard from './ProgramEvolutionCard';
import RewardsSummaryCard from '../rewards/RewardsSummaryCard';
import ConsistencyScoreCard from './ConsistencyScoreCard';
import MomentumCard from './MomentumCard';
import Reveal from '../shared/Reveal';
import { resolveFocusVisual } from './focusVisuals';
import SinceYesterdayCard from './SinceYesterdayCard';
import HabitRhythmCard from './HabitRhythmCard';
import QuickToolsCard from './QuickToolsCard';
import DailyMissionEvidenceCard from './DailyMissionEvidenceCard';
import { blurWebFocus } from '../../utils/blurWebFocus';

interface DashboardSummary {
  mission?: string;
  mission_text?: string;
  next_task?: string;
  intensity?: string;
  nutrition_target_source?: 'profile' | 'estimated_defaults';
  nutrition_target_confidence?: 'personalized' | 'estimated';
  missing_measurements?: string[];
  training_time?: {
    period?: string | null;
    label?: string;
    display_label?: string | null;
    source?: string;
    is_exact?: boolean;
    note?: string;
  };
  workout_today?: {
    type?: string | null;
    rescheduled?: boolean;
    message?: string;
  };
  last_completed_session?: {
    id?: string;
    session_date?: string | null;
    workout_type?: string | null;
    day_label?: string | null;
    total_volume_kg?: number | null;
    duration_minutes?: number | null;
    session_effort?: number | null;
    energy_level?: number | null;
    pain_status?: 'none' | 'mild' | 'sharp' | 'worsening' | null;
    planned_vs_actual?: {
      completed_working_sets?: number;
      planned_working_sets?: number;
      skipped_exercises?: number;
      replaced_exercises?: number;
    } | null;
    previous_comparable_session?: {
      volume_delta_kg?: number | null;
      volume_delta_pct?: number | null;
    } | null;
    coach_message?: string | null;
  } | null;
  recovery?: {
    score?: number | null;
    score_pct?: number | null;
    action?: string;
    message?: string;
    data_completeness_pct?: number;
    missing_signals?: string[];
    pain_signal?: { status?: string; notes?: string; session_date?: string; source?: string } | null;
  };
  nutrition_status?: {
    calories_remaining?: number;
    protein_remaining_g?: number;
    water_remaining_ml?: number;
    water_pct?: number;
  };
  workout_streak?: number;
  protein_streak?: number;
  motivation_message?: string;
  decision_context?: import('./DailyMissionEvidenceCard').DailyMissionEvidenceContext | null;
  proactive_brief?: {
    coach_message?: string;
    todays_focus?: string;
    recommendation?: string;
    why_summary?: string;
    suggested_top_set?: string | null;
  };

}

function describeSessionVolumeChange(comparison: { volume_delta_kg?: number | null; volume_delta_pct?: number | null } | null | undefined): string | null {
  if (!comparison) return null;
  const delta = comparison.volume_delta_kg;
  if (typeof delta !== 'number' || !Number.isFinite(delta)) return null;
  if (delta === 0) return 'Working-set volume matched your previous comparable session.';
  const magnitude = Math.abs(delta).toLocaleString('en-IN');
  const percent = typeof comparison.volume_delta_pct === 'number'
    ? ` (${Math.abs(comparison.volume_delta_pct)}%)`
    : '';
  return delta > 0
    ? `Working-set volume was up ${magnitude}kg${percent} vs your previous comparable session.`
    : `Working-set volume was down ${magnitude}kg${percent} vs your previous comparable session.`;
}

function QuickAction({
  icon,
  title,
  subtitle,
  accent,
  onPress,
  divider = false,
  compact = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  accent: string;
  onPress: () => void;
  divider?: boolean;
  compact?: boolean;
}) {
  return (
    <PressableScale
      style={[styles.quickAction, compact && styles.quickActionCompact, divider && styles.quickActionDivider]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
    >
      <View style={styles.quickIcon}>
        <Ionicons name={icon} size={20} color={accent} />
      </View>
      <Text style={styles.quickTitle} numberOfLines={2}>{title}</Text>
      <Text style={styles.quickSubtitle} numberOfLines={2}>{subtitle}</Text>
    </PressableScale>
  );
}

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const responsive = useResponsiveLayout();
  const activeSession = useStore((state) => state.activeSession);
  const user = useStore((state) => state.user);
  const profile = useStore((state) => state.profile);

  const { data: summary, isPending, error, isRefetching } = useMissionSummary() as {
    data?: DashboardSummary;
    isPending: boolean;
    error: unknown;
    isRefetching: boolean;
  };
  const refreshDashboard = useRefreshDashboard();
  const { data: weeklyStats } = useWeeklyStats() as {
    data?: { sessions_completed?: number };
  };
  const { data: communityFeed } = useCommunityFeed();
  const [loggingWater, setLoggingWater] = useState(false);
  const [recoveryCheckInVisible, setRecoveryCheckInVisible] = useState(false);
  const [savingRecoveryCheckIn, setSavingRecoveryCheckIn] = useState(false);
  const [existingRecoveryCheckIn, setExistingRecoveryCheckIn] = useState<RecoveryCheckInValues | null>(null);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const [coachReasonVisible, setCoachReasonVisible] = useState(false);
  const [focusImageFailed, setFocusImageFailed] = useState(false);

  const loadNotifications = useCallback(async () => {
    setNotificationsLoading(true);
    setNotificationsError(null);
    try {
      const response = await notificationsApi.list(30);
      const rows = Array.isArray(response.data?.notifications) ? response.data.notifications : [];
      setNotifications(rows);
      setUnreadNotifications(Number(response.data?.unread_count) || 0);
    } catch (loadError) {
      setNotificationsError(describeApiError(loadError).message);
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const openNotifications = () => {
    blurWebFocus();
    setNotificationsVisible(true);
    void loadNotifications();
  };

  const closeNotifications = () => {
    blurWebFocus();
    setNotificationsVisible(false);
  };

  const openRecoveryCheckIn = () => {
    blurWebFocus();
    setRecoveryCheckInVisible(true);
  };

  const closeRecoveryCheckIn = () => {
    blurWebFocus();
    setRecoveryCheckInVisible(false);
  };

  const navigateTo = (route: any) => {
    blurWebFocus();
    router.push(route);
  };

  const markAllNotificationsRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifications((current) => current.map((item) => ({ ...item, read: true })));
      setUnreadNotifications(0);
      setNotificationsError(null);
    } catch (readError) {
      setNotificationsError(describeApiError(readError).message);
    }
  };

  const openNotification = async (item: any) => {
    if (!item?.read && item?.id) {
      try {
        await notificationsApi.markRead(String(item.id));
        setNotifications((current) => current.map((row) => (
          row.id === item.id ? { ...row, read: true } : row
        )));
        setUnreadNotifications((count) => Math.max(0, count - 1));
      } catch (readError) {
        setNotificationsError(describeApiError(readError).message);
      }
    }
    closeNotifications();
    const cta = item?.cta || item?.data?.cta;
    const internalRoutes = [
      '/(tabs)/coach',
      '/(tabs)/workout',
      '/(tabs)/nutrition',
      '/(tabs)/progress',
      '/(tabs)/profile',
    ];
    if (typeof cta === 'string' && internalRoutes.includes(cta)) {
      router.push(cta as any);
    }
  };

  useEffect(() => {
    let alive = true;
    recoveryApi.getTodayCheckIn()
      .then((response) => {
        if (alive) setExistingRecoveryCheckIn(response.data?.check_in || null);
      })
      .catch(() => {
        // Unavailable storage remains unavailable; profile defaults are not substituted.
      });
    return () => { alive = false; };
  }, []);

  const logWater = async () => {
    if (loggingWater) return;
    setLoggingWater(true);
    try {
      await progressApi.logNutrition({ meal_name: 'Water', water_ml: 250 });
      await refreshDashboard();
    } catch (error) {
      Alert.alert('Water not logged', describeApiError(error).message);
    } finally {
      setLoggingWater(false);
    }
  };

  const saveRecoveryCheckIn = async (values: RecoveryCheckInValues) => {
    if (savingRecoveryCheckIn) return;
    setSavingRecoveryCheckIn(true);
    try {
      const response = await recoveryApi.saveTodayCheckIn(values);
      setExistingRecoveryCheckIn(response.data?.check_in || values);
      closeRecoveryCheckIn();
      await refreshDashboard();
    } catch (saveError) {
      Alert.alert(
        'Recovery check-in not saved',
        describeApiError(saveError).message,
      );
    } finally {
      setSavingRecoveryCheckIn(false);
    }
  };

  const firstName = user?.full_name?.split(' ')[0] || profile?.full_name?.split(' ')[0] || 'Athlete';
  const rawScore = typeof summary?.recovery?.score_pct === 'number'
    ? summary.recovery.score_pct
    : typeof summary?.recovery?.score === 'number'
      ? summary.recovery.score * 10
      : null;
  const score = rawScore === null ? null : Math.max(0, Math.min(100, rawScore));
  const scoreColor = score === null ? COLORS.textMuted : recoveryColor(score);

  const now = new Date();
  const dateLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(now);
  const greeting = now.getHours() < 12
    ? 'Good morning'
    : now.getHours() < 17
      ? 'Good afternoon'
      : 'Good evening';

  const workoutType = summary?.workout_today?.type?.trim() || null;
  const coachMessage = summary?.proactive_brief?.coach_message
    || summary?.motivation_message
    || summary?.mission_text
    || null;
  const errorMessage = error ? describeApiError(error).message : null;
  const workoutTitle = workoutType
    ? workoutType.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
    : null;
  const recoveryAction = summary?.recovery?.action;
  const focusVisual = resolveFocusVisual(workoutType, recoveryAction);
  const focusStatus = recoveryAction === 'pain_review'
    ? 'REVIEW'
    : recoveryAction === 'rest'
      ? 'RECOVER'
      : recoveryAction === 'check_in'
        ? 'CHECK-IN'
        : recoveryAction === 'replace_with_light'
          ? 'LIGHT SESSION'
          : recoveryAction === 'deload'
            ? 'DELOAD REVIEW'
            : workoutTitle
              ? 'TRAIN'
              : activeSession
                ? 'IN SESSION'
                : 'PLAN';
  const focusTitle = recoveryAction === 'pain_review'
    ? 'Review before training.'
    : recoveryAction === 'rest'
      ? 'Rest & recover.'
      : recoveryAction === 'check_in'
        ? 'Check in first.'
        : recoveryAction === 'replace_with_light'
          ? 'Review a lighter session.'
          : recoveryAction === 'deload'
            ? 'Review the deload suggestion.'
            : workoutTitle || (activeSession ? 'Continue your session.' : 'Plan your next session.');

  useEffect(() => {
    setFocusImageFailed(false);
  }, [focusVisual.imageUri]);

  const onRefresh = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    await refreshDashboard();
  }, [refreshDashboard]);

  if (errorMessage && !summary) {
    return (
      <View style={[styles.errorScreen, { paddingTop: insets.top + 24 }]}>
        <View style={styles.errorIcon}>
          <Ionicons name="cloud-offline-outline" size={23} color={COLORS.textSecondary} />
        </View>
        <Text style={styles.errorTitle}>Your day is waiting.</Text>
        <Text style={styles.errorBody}>{errorMessage}</Text>
        <Button
          label="TRY AGAIN"
          icon="refresh"
          onPress={() => void refreshDashboard()}
          size="md"
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 12,
            paddingBottom: Math.max(insets.bottom, 12) + 46,
            paddingHorizontal: responsive.gutter,
            maxWidth: Math.min(responsive.pageMaxWidth, 1080),
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={onRefresh}
            tintColor={COLORS.primaryGreen}
            progressBackgroundColor={COLORS.card}
          />
        }
      >
        <View style={styles.homeHeader}>
          <View style={styles.homeBrand}>
            <Logo size="sm" />
            <Text style={styles.homeWordmark}>VYRN</Text>
          </View>
          <View style={styles.headerActions}>
            <PressableScale
              style={styles.notificationButton}
              onPress={openNotifications}
              accessibilityRole="button"
              accessibilityLabel={unreadNotifications > 0 ? `Notifications, ${unreadNotifications} unread` : 'Notifications'}
            >
              <Ionicons name="notifications-outline" size={19} color={COLORS.text} />
              {unreadNotifications > 0 ? <View style={styles.notificationUnreadDot} /> : null}
            </PressableScale>
            <ProfileAvatar size={38} onPress={() => navigateTo('/(tabs)/profile')} />
          </View>
        </View>

        <Reveal distance={8} duration={420}>
          <View style={styles.homeGreeting}>
            <Text style={styles.heroGreetingTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.92}>{greeting},</Text>
            <Text style={styles.heroGreetingName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.9}>{firstName}</Text>
            <View style={styles.heroGreetingMeta}>
              <Ionicons name="calendar-outline" size={13} color={COLORS.textMuted} />
              <Text style={styles.heroGreetingMetaText}>{dateLabel}</Text>
              <View style={styles.heroGreetingSeparator} />
              <Text style={styles.heroGreetingMetaText}>
                {isPending && !summary
                  ? 'Checking your schedule'
                  : recoveryAction === 'pain_review'
                    ? 'Pain review'
                    : recoveryAction === 'check_in'
                      ? 'Recovery check-in'
                      : recoveryAction === 'rest'
                        ? 'Recovery day'
                        : recoveryAction === 'replace_with_light'
                          ? 'Light session review'
                          : recoveryAction === 'deload'
                            ? 'Deload review'
                            : workoutTitle || (activeSession ? 'Session in progress' : 'Plan your next session')}
              </Text>
            </View>
          </View>
        </Reveal>

        <Reveal delay={55} distance={12} duration={460}>
          <View style={styles.todayPlanCard}>
            {isPending && !summary ? (
              <View style={styles.todayPlanLoading} accessibilityRole="progressbar" accessibilityLabel="Loading today's training focus">
                <ActivityIndicator size="small" color={COLORS.primaryGreen} />
                <Text style={styles.todayPlanLoadingText}>Preparing your daily focus…</Text>
              </View>
            ) : (
              <>
            <View style={styles.todayPlanHero}>
              {focusVisual.imageUri && !focusImageFailed ? (
                <Image
                  key={focusVisual.imageUri}
                  source={{ uri: focusVisual.imageUri }}
                  style={styles.todayPlanHeroImage}
                  contentFit="cover"
                  transition={220}
                  cachePolicy="memory-disk"
                  accessibilityLabel={focusVisual.imageAlt}
                  onError={() => setFocusImageFailed(true)}
                />
              ) : (
                <View style={[
                  styles.todayPlanHeroFallback,
                  {
                    borderColor: alpha(focusVisual.accent, 0.3),
                    backgroundColor: alpha(focusVisual.accent, 0.075),
                  },
                ]}>
                  <Image
                    source={HOME_HERO_IMAGE}
                    style={StyleSheet.absoluteFillObject}
                    contentFit="cover"
                    transition={320}
                    cachePolicy="memory-disk"
                    accessibilityLabel="VYRN training and recovery background"
                  />
                  <LinearGradient
                    colors={['rgba(4,11,13,0.12)', 'rgba(4,11,13,0.68)']}
                    style={[StyleSheet.absoluteFillObject, { pointerEvents: 'none' }]}
                  />
                  <View style={[styles.signalOrbit, { borderColor: alpha(focusVisual.accent, 0.25) }]}>
                    <View style={[styles.signalOrbitInner, { borderColor: alpha(focusVisual.accent, 0.34) }]} />
                    <View style={[styles.signalOrbitCore, { backgroundColor: alpha(focusVisual.accent, 0.13), borderColor: alpha(focusVisual.accent, 0.45) }]}>
                      <Ionicons name={focusVisual.icon} size={22} color={focusVisual.accent} />
                    </View>
                    <View style={[styles.signalNode, styles.signalNodeTop, { backgroundColor: focusVisual.accent }]} />
                    <View style={[styles.signalNode, styles.signalNodeRight, { backgroundColor: COLORS.actionGradientStart }]} />
                    <View style={[styles.signalNode, styles.signalNodeBottom, { backgroundColor: COLORS.actionGradientEnd }]} />
                  </View>
                </View>
              )}
              <LinearGradient
                colors={['rgba(6,11,13,0.04)', 'rgba(6,11,13,0.92)']}
                locations={[0.12, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={[StyleSheet.absoluteFillObject, { pointerEvents: 'none' }]}
              />
              <View style={styles.todayPlanHeroContent}>
                <View style={styles.todayPlanTopline}>
                  <View style={styles.todayPlanEyebrowRow}>
                    <View style={styles.todayPlanDot} />
                    <Text style={styles.todayPlanEyebrow}>TODAY'S FOCUS</Text>
                  </View>
                  <Text style={[
                    styles.todayPlanStatus,
                    {
                      color: recoveryAction === 'pain_review'
                        ? COLORS.recoveryLow
                        : ['rest', 'check_in', 'replace_with_light', 'deload'].includes(recoveryAction || '')
                          ? COLORS.recoveryMed
                          : workoutTitle ? COLORS.primaryGreen : COLORS.text,
                    },
                  ]}>
                    {focusStatus}
                  </Text>
                </View>
                <Text style={styles.todayPlanTitle} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.9}>{focusTitle}</Text>
              </View>
            </View>
            <Text style={styles.todayPlanDescription} numberOfLines={3}>
              {summary?.proactive_brief?.todays_focus
                || summary?.proactive_brief?.recommendation
                || summary?.workout_today?.message
                || summary?.recovery?.message
                || (workoutTitle
                  ? 'Open Train to review the session details before you begin.'
                  : 'No session is scheduled for today. Open Train to review your plan or choose your next workout.')}
            </Text>
  
            <View style={styles.todayPlanMetaRow}>
              <View style={styles.todayPlanMeta}>
                <Text style={styles.todayPlanMetaLabel}>TRAINING WINDOW</Text>
                <Text style={styles.todayPlanMetaValue} numberOfLines={1}>
                  {summary?.training_time?.display_label || 'Not set'}
                </Text>
              </View>
              <View style={styles.todayPlanMetaDivider} />
              <View style={styles.todayPlanMeta}>
                <Text style={styles.todayPlanMetaLabel}>READINESS</Text>
                <Text style={[styles.todayPlanMetaValue, { color: scoreColor }]} numberOfLines={1}>
                  {score === null ? 'Not enough data' : `${Math.round(score)} / 100`}
                </Text>
              </View>
            </View>
  
            {summary?.workout_today?.rescheduled ? (
              <View style={styles.todayPlanNotice}>
                <Ionicons name="calendar-outline" size={13} color={COLORS.recoveryMed} />
                <Text style={styles.todayPlanNoticeText}>
                  A schedule change is suggested. Review it before approving.
                </Text>
              </View>
            ) : null}
  
            <Button
              label={
                summary?.recovery?.action === 'pain_review'
                  ? 'Review safety guidance'
                  : summary?.recovery?.action === 'rest'
                    ? 'View recovery guidance'
                    : summary?.recovery?.action === 'check_in'
                      ? 'Complete recovery check-in'
                      : summary?.recovery?.action === 'replace_with_light'
                        ? 'Review lighter-session guidance'
                        : summary?.recovery?.action === 'deload'
                          ? 'Review deload suggestion'
                          : activeSession ? 'Continue your session' : workoutType ? 'Review today’s session' : 'Open Train'
              }
              icon="arrow-forward"
              iconPosition="right"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
                navigateTo(
                  summary?.recovery?.action === 'rest'
                  || summary?.recovery?.action === 'pain_review'
                  || summary?.recovery?.action === 'check_in'
                  || summary?.recovery?.action === 'replace_with_light'
                  || summary?.recovery?.action === 'deload'
                    ? '/(tabs)/coach'
                    : '/(tabs)/workout'
                );
              }}
              size="md"
              fullWidth
              style={styles.todayPlanButton}
            />
              </>
            )}
          </View>
        </Reveal>

        <DailyMissionEvidenceCard context={summary?.decision_context} />

        <View style={styles.sectionHeading}>
          <View style={styles.sectionHeadingCopy}>
            <Text style={styles.sectionEyebrow}>LIVE SNAPSHOT</Text>
            <Text style={styles.sectionTitle} numberOfLines={2}>Your day at a glance</Text>
          </View>
          <View style={styles.snapshotCaption}>
            <View style={styles.snapshotLiveDot} />
            <Text style={styles.snapshotCaptionText} numberOfLines={1}>TODAY</Text>
          </View>
        </View>

        <Reveal delay={110} distance={9} duration={420}>
          <View style={[styles.snapshotPanel, responsive.width < 520 && styles.snapshotPanelCompact]}>
            <View style={[styles.snapshotCell, responsive.width < 520 && styles.snapshotCellCompact]}>
              <View style={[styles.snapshotIcon, { backgroundColor: alpha(scoreColor, 0.12) }]}>
                <Ionicons name="pulse-outline" size={16} color={scoreColor} />
              </View>
              <Text style={styles.snapshotValue}>{score === null ? '—' : Math.round(score)}</Text>
              <Text style={styles.snapshotLabel}>READINESS</Text>
            </View>
            {!responsive.isCompact ? <View style={styles.snapshotDivider} /> : null}
            <View style={[styles.snapshotCell, responsive.isCompact && styles.snapshotCellCompact]}>
              <View style={[styles.snapshotIcon, { backgroundColor: alpha(COLORS.calories, 0.12) }]}>
                <Ionicons name="flame-outline" size={16} color={COLORS.calories} />
              </View>
              <Text style={styles.snapshotValue}>
                {summary?.nutrition_status?.calories_remaining == null
                  ? '—'
                  : Math.round(summary.nutrition_status.calories_remaining).toLocaleString('en-IN')}
              </Text>
              <Text style={styles.snapshotLabel}>KCAL LEFT</Text>
            </View>
            {!responsive.isCompact ? <View style={styles.snapshotDivider} /> : null}
            <View style={[styles.snapshotCell, responsive.isCompact && styles.snapshotCellCompact]}>
              <View style={[styles.snapshotIcon, { backgroundColor: alpha(COLORS.protein, 0.12) }]}>
                <Ionicons name="nutrition-outline" size={16} color={COLORS.protein} />
              </View>
              <Text style={styles.snapshotValue}>
                {summary?.nutrition_status?.protein_remaining_g == null
                  ? '—'
                  : `${Math.round(summary.nutrition_status.protein_remaining_g)}g`}
              </Text>
              <Text style={styles.snapshotLabel}>PROTEIN LEFT</Text>
            </View>
            {!responsive.isCompact ? <View style={styles.snapshotDivider} /> : null}
            <PressableScale
              style={[styles.snapshotCell, responsive.isCompact && styles.snapshotCellCompact]}
              onPress={() => void logWater()}
              disabled={loggingWater}
              accessibilityRole="button"
              accessibilityLabel="Log 250 millilitres of water"
            >
              <View style={[styles.snapshotIcon, { backgroundColor: alpha(COLORS.water, 0.12) }]}>
                {loggingWater
                  ? <ActivityIndicator size="small" color={COLORS.water} />
                  : <Ionicons name="water-outline" size={16} color={COLORS.water} />}
              </View>
              <Text style={styles.snapshotValue}>
                {summary?.nutrition_status?.water_remaining_ml == null
                  ? '—'
                  : String(Math.max(0, Math.round(summary.nutrition_status.water_remaining_ml))) + ' ml'}
              </Text>
              <Text style={styles.snapshotLabel}>WATER LEFT</Text>
              <Text style={styles.snapshotActionLabel}>+250 ML</Text>
            </PressableScale>
          </View>
        </Reveal>

        <SinceYesterdayCard
          workoutStreak={Number(summary?.workout_streak) || 0}
          proteinStreak={Number(summary?.protein_streak) || 0}
        />

        {summary?.nutrition_target_source === 'estimated_defaults' ? (
          <PressableScale
            style={styles.estimatedTargetsNotice}
            onPress={() => navigateTo('/(tabs)/profile')}
            accessibilityRole="button"
            accessibilityLabel="Complete profile measurements to personalise nutrition targets"
          >
            <Ionicons name="information-circle-outline" size={15} color={COLORS.recoveryMed} />
            <View style={{ flex: 1 }}>
              <Text style={styles.estimatedTargetsText}>
                Nutrition targets are estimates until your profile measurements are complete
                {summary.missing_measurements?.length
                  ? ` · missing ${summary.missing_measurements.join(', ').replace(/_/g, ' ')}`
                  : ''}
                .
              </Text>
              <Text style={styles.estimatedTargetsAction}>Complete profile measurements</Text>
            </View>
            <Ionicons name="arrow-forward" size={14} color={COLORS.recoveryMed} />
          </PressableScale>
        ) : null}

        {summary?.last_completed_session ? (
          <>
            <View style={styles.sectionHeading}>
              <View style={styles.sectionHeadingCopy}>
                <Text style={styles.sectionEyebrow}>TRAINING CONTINUITY</Text>
                <Text style={styles.sectionTitle} numberOfLines={2}>Your last session</Text>
              </View>
            </View>
            <View style={styles.lastSessionCard}>
            <View style={styles.lastSessionTop}>
              <View style={styles.lastSessionIcon}>
                <Ionicons name="barbell-outline" size={17} color={COLORS.primaryGreen} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lastSessionEyebrow}>LAST COMPLETED SESSION</Text>
                <Text style={styles.lastSessionTitle}>
                  {(summary.last_completed_session.day_label
                    || summary.last_completed_session.workout_type
                    || 'Training session').replace(/_/g, ' ')}
                </Text>
                <Text style={styles.lastSessionDate}>
                  {summary.last_completed_session.session_date || 'Date unavailable'}
                </Text>
              </View>
              <PressableScale
                onPress={() => navigateTo('/(tabs)/workout')}
                style={styles.lastSessionOpen}
                accessibilityRole="button"
                accessibilityLabel="Open Train"
              >
                <Ionicons name="arrow-forward" size={16} color={COLORS.textSecondary} />
              </PressableScale>
            </View>
            <View style={styles.lastSessionStats}>
              <View style={styles.lastSessionStat}>
                <Text style={styles.lastSessionValue}>
                  {summary.last_completed_session.total_volume_kg == null
                    ? '—'
                    : `${Math.round(summary.last_completed_session.total_volume_kg).toLocaleString('en-IN')} kg`}
                </Text>
                <Text style={styles.lastSessionLabel}>WORKING VOLUME</Text>
              </View>
              <View style={styles.lastSessionStatDivider} />
              <View style={styles.lastSessionStat}>
                <Text style={styles.lastSessionValue}>
                  {summary.last_completed_session.duration_minutes == null
                    ? '—'
                    : `${summary.last_completed_session.duration_minutes} min`}
                </Text>
                <Text style={styles.lastSessionLabel}>DURATION</Text>
              </View>
              {summary.last_completed_session.planned_vs_actual ? (
                <>
                  <View style={styles.lastSessionStatDivider} />
                  <View style={styles.lastSessionStat}>
                    <Text style={styles.lastSessionValue}>
                      {summary.last_completed_session.planned_vs_actual.completed_working_sets ?? '—'}
                      /
                      {summary.last_completed_session.planned_vs_actual.planned_working_sets ?? '—'}
                    </Text>
                    <Text style={styles.lastSessionLabel}>SETS DONE</Text>
                  </View>
                </>
              ) : null}
            </View>
            {describeSessionVolumeChange(summary.last_completed_session.previous_comparable_session) ? (
              <View style={styles.lastSessionComparison}>
                <Ionicons name="git-compare-outline" size={13} color={COLORS.strain} />
                <Text style={styles.lastSessionComparisonText}>
                  {describeSessionVolumeChange(summary.last_completed_session.previous_comparable_session)}
                </Text>
              </View>
            ) : null}
            {summary.last_completed_session.pain_status === 'sharp'
              || summary.last_completed_session.pain_status === 'worsening' ? (
              <View style={styles.lastSessionPain}>
                <Ionicons name="alert-circle-outline" size={14} color={COLORS.recoveryLow} />
                <Text style={styles.lastSessionPainText}>
                  Your last check-in reported {summary.last_completed_session.pain_status} pain. Coach has carried this into today's guidance.
                </Text>
              </View>
            ) : null}
            </View>
          </>
        ) : null}

        <View style={styles.sectionHeading}>
          <View style={styles.sectionHeadingCopy}>
            <Text style={styles.sectionEyebrow}>QUICK ACTIONS</Text>
            <Text style={styles.sectionTitle} numberOfLines={2}>The essentials, one tap away</Text>
          </View>
        </View>
        <View style={[styles.quickActions, responsive.width < 520 && styles.quickActionsCompact]}>
          <QuickAction
            compact={responsive.isCompact}
            icon="barbell-outline"
            title={activeSession ? 'Continue' : 'Train'}
            subtitle={activeSession ? 'Resume session' : 'Today’s plan'}
            accent={COLORS.primaryGreen}
            divider
            onPress={() => navigateTo('/(tabs)/workout')}
          />
          <QuickAction
            compact={responsive.isCompact}
            icon="nutrition-outline"
            title="Log food"
            subtitle="Add a meal"
            accent={COLORS.carbs}
            divider
            onPress={() => navigateTo({ pathname: '/(tabs)/nutrition', params: { openLog: '1' } } as any)}
          />
          <QuickAction
            compact={responsive.isCompact}
            icon="heart-outline"
            title="Check-in"
            subtitle="Recovery"
            accent={COLORS.recoveryHigh}
            divider
            onPress={openRecoveryCheckIn}
          />
          <QuickAction
            compact={responsive.isCompact}
            icon="moon-outline"
            title="Recovery"
            subtitle="Readiness & trends"
            accent={COLORS.sleep}
            onPress={() => navigateTo({ pathname: '/(tabs)/progress', params: { tab: 'recovery' } } as any)}
          />
        </View>

        <RewardsSummaryCard />
        <PressableScale
          style={styles.challengePreview}
          onPress={() => navigateTo('/(tabs)/challenges' as any)}
          accessibilityRole="button"
          accessibilityLabel="Open challenges and events"
        >
          <View style={styles.challengePreviewIcon}>
            <Ionicons name="flag-outline" size={17} color={COLORS.primaryGreen} />
          </View>
          <View style={styles.challengePreviewCopy}>
            <Text style={styles.challengePreviewEyebrow}>CHALLENGES & EVENTS</Text>
            <Text style={styles.challengePreviewTitle}>
              {communityFeed?.challenges.find((item) => item.status === 'active')?.title
                || communityFeed?.events?.[0]?.title
                || 'Find your next challenge.'}
            </Text>
            <Text style={styles.challengePreviewMeta}>
              {(() => {
                const active = communityFeed?.challenges.find((item) => item.status === 'active');
                const nextEvent = communityFeed?.events?.[0];
                if (active) {
                  return String(active.completed_workouts) + ' / ' + String(active.target_workouts) + ' verified workouts · ' + String(active.progress_pct) + '% complete';
                }
                if (nextEvent) {
                  return String(nextEvent.format) + ' · ' + String(nextEvent.duration_minutes) + ' min · ' + String(nextEvent.time_label);
                }
                return 'Explore guided challenges and self-paced events';
              })()}
            </Text>
          </View>
          <Ionicons name="arrow-forward" size={16} color={COLORS.primaryGreen} />
        </PressableScale>
        <ConsistencyScoreCard />
        {summary ? (
          <MomentumCard
            workoutStreak={Number(summary.workout_streak) || 0}
            proteinStreak={Number(summary.protein_streak) || 0}
            weeklySessions={typeof weeklyStats?.sessions_completed === 'number'
              ? weeklyStats.sessions_completed
              : null}
          />
        ) : null}

        <HabitRhythmCard />

        <QuickToolsCard />

        <View style={styles.coachNote}>
          <View style={styles.coachNoteHeader}>
            <View style={styles.coachNoteHeading}>
              <Text style={styles.coachNoteEyebrow}>COACH NOTE</Text>
              <Text style={styles.coachNoteTitle}>A note from VYRN</Text>
            </View>
            <PressableScale
              style={styles.coachNoteOpen}
              onPress={() => navigateTo('/(tabs)/coach')}
              accessibilityRole="button"
              accessibilityLabel="Open VYRN Coach"
            >
              <Text style={styles.coachNoteOpenText}>Ask VYRN</Text>
              <Ionicons name="arrow-forward" size={14} color={COLORS.primaryGreen} />
            </PressableScale>
          </View>

          <Text style={styles.coachNoteMessage}>
            {coachMessage
              || 'After your next logged session or recovery check-in, VYRN can give you a more specific recommendation.'}
          </Text>

          {summary?.proactive_brief?.why_summary ? (
            <>
              <PressableScale
                style={styles.coachReasonToggle}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => undefined);
                  setCoachReasonVisible((current) => !current);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: coachReasonVisible }}
              >
                <Text style={styles.coachReasonToggleText}>
                  {coachReasonVisible ? 'Hide reasoning' : 'Why this recommendation?'}
                </Text>
                <Ionicons
                  name={coachReasonVisible ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={COLORS.textSecondary}
                />
              </PressableScale>
              {coachReasonVisible ? (
                <View style={styles.coachReasonPanel}>
                  <Text style={styles.coachReasonText}>{summary.proactive_brief.why_summary}</Text>
                </View>
              ) : null}
            </>
          ) : null}
        </View>

        <ProgramEvolutionCard />
      </ScrollView>
      <RecoveryCheckInModal
        visible={recoveryCheckInVisible}
        existing={existingRecoveryCheckIn}
        saving={savingRecoveryCheckIn}
        onSave={saveRecoveryCheckIn}
        onClose={closeRecoveryCheckIn}
      />
      <Modal
        visible={notificationsVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={closeNotifications}
      >
        <View style={styles.notificationBackdrop}>
          <PressableScale
            style={StyleSheet.absoluteFillObject}
            onPress={closeNotifications}
            accessibilityRole="button"
            accessibilityLabel="Close notifications"
          />
          <View style={styles.notificationSheet}>
            <View style={styles.notificationSheetHandle} />
            <View style={styles.notificationSheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.notificationSheetTitle}>Notifications</Text>
                <Text style={styles.notificationSheetSubtitle}>
                  {unreadNotifications > 0 ? `${unreadNotifications} unread updates` : 'You’re all caught up'}
                </Text>
              </View>
              {unreadNotifications > 0 ? (
                <PressableScale onPress={() => void markAllNotificationsRead()} style={styles.markAllButton}>
                  <Text style={styles.markAllText}>Mark all read</Text>
                </PressableScale>
              ) : null}
              <PressableScale
                onPress={closeNotifications}
                style={styles.notificationClose}
                accessibilityRole="button"
                accessibilityLabel="Close notifications"
              >
                <Ionicons name="close" size={19} color={COLORS.textSecondary} />
              </PressableScale>
            </View>
            {notificationsLoading ? (
              <View style={styles.notificationState}>
                <ActivityIndicator color={COLORS.actionGradientStart} />
                <Text style={styles.notificationStateText}>Checking your updates…</Text>
              </View>
            ) : notificationsError ? (
              <View style={styles.notificationState}>
                <Ionicons name="cloud-offline-outline" size={23} color={COLORS.textMuted} />
                <Text style={styles.notificationStateText}>{notificationsError}</Text>
                <PressableScale onPress={() => void loadNotifications()} style={styles.notificationRetry}>
                  <Text style={styles.notificationRetryText}>Try again</Text>
                </PressableScale>
              </View>
            ) : notifications.length === 0 ? (
              <View style={styles.notificationState}>
                <View style={styles.notificationEmptyIcon}>
                  <Ionicons name="checkmark-done-outline" size={24} color={COLORS.actionGradientEnd} />
                </View>
                <Text style={styles.notificationEmptyTitle}>Nothing needs your attention.</Text>
                <Text style={styles.notificationStateText}>Coach updates will appear here when there’s something useful to tell you.</Text>
              </View>
            ) : (
              <ScrollView
                style={styles.notificationList}
                contentContainerStyle={{ paddingBottom: 18 }}
                showsVerticalScrollIndicator={false}
              >
                {notifications.map((item, index) => (
                  <PressableScale
                    key={String(item.id || index)}
                    style={[styles.notificationItem, !item.read && styles.notificationItemUnread]}
                    onPress={() => void openNotification(item)}
                    accessibilityRole="button"
                  >
                    <View style={[styles.notificationItemDot, item.read && styles.notificationItemDotRead]} />
                    <View style={styles.notificationItemCopy}>
                      <Text style={styles.notificationItemTitle}>{item.title || 'Coach update'}</Text>
                      <Text style={styles.notificationItemBody}>{item.body || ''}</Text>
                      <Text style={styles.notificationItemTime}>
                        {item.created_at
                          ? new Date(item.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
                          : 'Recent update'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={15} color={COLORS.textMuted} />
                  </PressableScale>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  scroll: { flex: 1 },
  content: { width: '100%', alignSelf: 'center', gap: 0 },
  homeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    marginBottom: 19,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  homeBrand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  homeWordmark: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 17, letterSpacing: 1.6 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  notificationButton: {
    width: 40, height: 40,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
  },
  notificationUnreadDot: {
    position: 'absolute', top: 7, right: 7, width: 8, height: 8,
    borderRadius: 4, backgroundColor: COLORS.actionGradientStart,
    borderWidth: 1, borderColor: COLORS.background,
  },
  homeGreeting: { marginBottom: 19, gap: 1 },
  heroGreetingTitle: {
    color: COLORS.text, fontFamily: FONTS.semibold,
    fontSize: 18, lineHeight: 24, letterSpacing: -0.2, includeFontPadding: false,
  },
  heroGreetingName: {
    color: COLORS.actionGradientStart, fontFamily: FONTS.bold,
    fontSize: 30, lineHeight: 36, letterSpacing: -0.45, includeFontPadding: false,
  },
  heroGreetingMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  heroGreetingMetaText: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 11, lineHeight: 14 },
  heroGreetingSeparator: { width: 3, height: 3, borderRadius: 2, backgroundColor: COLORS.actionGradientEnd, marginHorizontal: 2 },
  pageHeading: { marginBottom: 17, gap: 5 },
  brandName: {
    color: COLORS.text,
    fontFamily: FONTS.numericSemibold,
    fontSize: 27,
    lineHeight: 33,
    letterSpacing: -0.75,
  },
  dateLabel: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.medium,
    fontSize: 12,
    lineHeight: 17,
    letterSpacing: 0.15,
  },
  greeting: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 19, lineHeight: 25, letterSpacing: -0.2 },
  greetingSub: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 18 },
  todayPlanLoading: { minHeight: 132, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 11, paddingVertical: 26 },
  todayPlanLoadingText: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 11 },
  todayPlanCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 13,
    paddingTop: 14,
    paddingBottom: 14,
    marginBottom: 18,
    gap: 12,
  },
  todayPlanHero: {
    position: 'relative',
    height: 180,
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: COLORS.backgroundTop,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  todayPlanHeroImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  todayPlanHeroFallback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 5,
    borderWidth: 1,
  },
  signalOrbit: {
    width: 102,
    height: 102,
    borderRadius: 51,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5,14,17,0.16)',
  },
  signalOrbitInner: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
  },
  signalOrbitCore: {
    width: 42,
    height: 42,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signalNode: { position: 'absolute', width: 6, height: 6, borderRadius: 3 },
  signalNodeTop: { top: 8, left: 48 },
  signalNodeRight: { right: 7, top: 49 },
  signalNodeBottom: { bottom: 8, left: 48 },
  todayPlanHeroContent: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'flex-end',
    paddingHorizontal: 17,
    paddingVertical: 16,
    gap: 9,
  },
  todayPlanTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  todayPlanEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  todayPlanDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  todayPlanEyebrow: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 0.8, includeFontPadding: false },
  todayPlanStatus: { fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.55, includeFontPadding: false, flexShrink: 1, textAlign: 'right' },
  todayPlanTitle: { color: COLORS.text, fontFamily: FONTS.extrabold, fontSize: 23, lineHeight: 29, letterSpacing: -0.4, includeFontPadding: false, flexShrink: 1, maxWidth: '100%' },
  todayPlanDescription: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 13, lineHeight: 20, includeFontPadding: false },
  todayPlanMetaRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 12, borderRadius: 14, backgroundColor: COLORS.backgroundTop, marginTop: 3, gap: 10 },
  todayPlanMeta: { flex: 1, minWidth: 0, gap: 4 },
  todayPlanMetaDivider: { width: 1, height: 28, backgroundColor: COLORS.border, marginHorizontal: 0 },
  todayPlanMetaLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.75 },
  todayPlanMetaValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 12, lineHeight: 16 },
  todayPlanNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, paddingTop: 1 },
  todayPlanNoticeText: { flex: 1, color: COLORS.recoveryMed, fontFamily: FONTS.medium, fontSize: 11, lineHeight: 15 },
  todayPlanButton: { minHeight: 48, marginTop: 2 },
  notificationBackdrop: {
    flex: 1, justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  notificationSheet: {
    maxHeight: '78%', minHeight: 250,
    backgroundColor: COLORS.backgroundTop,
    borderTopLeftRadius: 26, borderTopRightRadius: 26,
    borderWidth: 1, borderColor: COLORS.borderLight,
    paddingHorizontal: 18, paddingTop: 10, paddingBottom: 24,
  },
  notificationSheetHandle: {
    alignSelf: 'center', width: 38, height: 4, borderRadius: 3,
    backgroundColor: COLORS.borderLight, marginBottom: 17,
  },
  notificationSheetHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  notificationSheetTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 20 },
  notificationSheetSubtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, marginTop: 3 },
  markAllButton: { paddingHorizontal: 9, paddingVertical: 8, borderRadius: 10, backgroundColor: alpha(COLORS.actionGradientStart, 0.10) },
  markAllText: { color: COLORS.actionGradientStart, fontFamily: FONTS.semibold, fontSize: 11 },
  notificationClose: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: COLORS.cardElevated },
  notificationState: { flex: 1, minHeight: 190, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20 },
  notificationStateText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  notificationRetry: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 11, backgroundColor: alpha(COLORS.actionGradientStart, 0.12) },
  notificationRetryText: { color: COLORS.actionGradientStart, fontFamily: FONTS.bold, fontSize: 11 },
  notificationEmptyIcon: { width: 48, height: 48, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.actionGradientEnd, 0.11), marginBottom: 2 },
  notificationEmptyTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 13, textAlign: 'center' },
  notificationList: { flexGrow: 0, marginTop: 2 },
  notificationItem: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 11,
    paddingVertical: 14, paddingHorizontal: 10,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
    borderRadius: 12,
  },
  notificationItemUnread: { backgroundColor: alpha(COLORS.actionGradientStart, 0.055) },
  notificationItemDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.actionGradientStart, marginTop: 5 },
  notificationItemDotRead: { backgroundColor: COLORS.borderLight },
  notificationItemCopy: { flex: 1, gap: 4 },
  notificationItemTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12 },
  notificationItemBody: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15 },
  notificationItemTime: { color: COLORS.textDim, fontFamily: FONTS.medium, fontSize: 10, marginTop: 2 },
  snapshotCaption: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3, flexShrink: 0 },
  snapshotLiveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  snapshotCaptionText: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 10.5, letterSpacing: 0.45, includeFontPadding: false },
  snapshotPanel: { flexDirection: 'row', alignItems: 'stretch', minHeight: 0, backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: 0, marginBottom: 22, gap: 8 },
  snapshotPanelCompact: { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 },
  snapshotCellCompact: { flexBasis: '48%', minHeight: 98, paddingHorizontal: 7 },
  estimatedTargetsNotice: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: -7, marginBottom: 20, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 14, backgroundColor: alpha(COLORS.recoveryMed, 0.07), borderWidth: 1, borderColor: alpha(COLORS.recoveryMed, 0.18) },
  estimatedTargetsText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15 },
  estimatedTargetsAction: { color: COLORS.recoveryMed, fontFamily: FONTS.semibold, fontSize: 11, marginTop: 4 },
  snapshotCell: { flex: 1, minWidth: 0, minHeight: 94, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 11, paddingHorizontal: 3, borderRadius: 15, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card },
  snapshotIcon: { width: 29, height: 27, borderRadius: 9, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', marginBottom: 1 },
  snapshotValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 17, lineHeight: 21, textAlign: 'center' },
  snapshotActionLabel: { color: COLORS.water, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8, marginTop: 1 },
  challengePreview: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 76, padding: 13, borderRadius: 16, marginBottom: 19, backgroundColor: COLORS.card, borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.22) },
  challengePreviewIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: alpha(COLORS.primaryGreen, 0.09), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.18), alignItems: 'center', justifyContent: 'center' },
  challengePreviewCopy: { flex: 1, minWidth: 0, gap: 3 },
  challengePreviewEyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  challengePreviewTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 13, lineHeight: 17 },
  challengePreviewMeta: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 13 },
  snapshotLabel: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 10, lineHeight: 13, letterSpacing: 0.25, textAlign: 'center', includeFontPadding: false },
  snapshotDivider: { width: 0, height: 0 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8, flexWrap: 'wrap' },
  sectionHeadingCopy: { flex: 1, minWidth: 0 },
  sectionEyebrow: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 0.8, includeFontPadding: false },
  sectionTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 19, lineHeight: 25, letterSpacing: -0.2, marginTop: 3, includeFontPadding: false, flexShrink: 1 },
  lastSessionCard: { marginBottom: 22, paddingHorizontal: 15, paddingVertical: 15, borderRadius: 18, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
  lastSessionTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lastSessionIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.backgroundTop, borderWidth: 1, borderColor: COLORS.border },
  lastSessionEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  lastSessionTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 15, marginTop: 2, textTransform: 'capitalize' },
  lastSessionDate: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, marginTop: 2 },
  lastSessionOpen: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: COLORS.backgroundTop, borderWidth: 1, borderColor: COLORS.border },
  lastSessionStats: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  lastSessionStat: { flex: 1, gap: 4 },
  lastSessionValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 15 },
  lastSessionLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  lastSessionStatDivider: { width: 1, height: 29, backgroundColor: COLORS.border, marginHorizontal: 10 },
  lastSessionComparison: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 },
  lastSessionComparisonText: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15 },
  lastSessionPain: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, padding: 9, backgroundColor: alpha(COLORS.recoveryLow, 0.08), borderRadius: 11 },
  lastSessionPainText: { flex: 1, color: COLORS.recoveryLow, fontFamily: FONTS.medium, fontSize: 11, lineHeight: 15 },
  coachNote: {
    marginBottom: 22, padding: 15, borderWidth: 1, borderRadius: 18,
    borderColor: COLORS.border, backgroundColor: COLORS.card, gap: 9,
  },
  coachNoteHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  coachNoteHeading: { flex: 1, gap: 3 },
  coachNoteEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.1 },
  coachNoteTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 17, lineHeight: 22 },
  coachNoteOpen: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 10, backgroundColor: COLORS.cardElevated },
  coachNoteOpenText: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold, fontSize: 11 },
  coachNoteMessage: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 19 },
  coachReasonToggle: { minHeight: 38, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingVertical: 7 },
  coachReasonToggleText: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 11 },
  coachReasonPanel: { borderLeftWidth: 2, borderLeftColor: COLORS.borderLight, paddingLeft: 11, paddingVertical: 2 },
  coachReasonText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17 },
  quickActions: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 22, paddingVertical: 0, gap: 8 },
  quickActionsCompact: { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 },
  quickAction: { flex: 1, minWidth: 0, minHeight: 102, paddingHorizontal: 7, paddingVertical: 11, gap: 6, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 15 },
  quickActionCompact: { flexBasis: '48%', minHeight: 88 },
  quickActionDivider: { borderRightWidth: 0 },
  quickIcon: { width: 29, height: 28, borderRadius: 9, backgroundColor: COLORS.backgroundTop, alignItems: 'center', justifyContent: 'center' },
  quickTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12, lineHeight: 15, flexShrink: 1, textAlign: 'center', includeFontPadding: false },
  quickSubtitle: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 14, flexShrink: 1, textAlign: 'center', includeFontPadding: false },
  errorScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.background, paddingHorizontal: 28 },
  errorIcon: { width: 58, height: 58, borderRadius: 19, backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  errorTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 22, textAlign: 'center', marginBottom: 8 },
  errorBody: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 19, textAlign: 'center', marginBottom: 22 },
});
