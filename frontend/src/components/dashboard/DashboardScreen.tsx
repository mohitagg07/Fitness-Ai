import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStore } from '../../store';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useMissionSummary, useRefreshDashboard } from '../../hooks/useDashboardQueries';
import { describeApiError, notificationsApi, recoveryApi } from '../../utils/api';
import { COLORS, alpha, recoveryColor } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import ProfileAvatar from '../shared/ProfileAvatar';
import Logo from '../shared/Logo';
import PressableScale from '../ui/PressableScale';
import RecoveryCheckInModal, { RecoveryCheckInValues } from './RecoveryCheckInModal';
import ProgramEvolutionCard from './ProgramEvolutionCard';
import { HOME_HERO_IMAGE } from '../../assets/homeHeroImage';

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
  };
  motivation_message?: string;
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
  wide = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  accent: string;
  onPress: () => void;
  wide?: boolean;
}) {
  return (
    <PressableScale
      style={[styles.quickAction, wide && styles.quickActionWide]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={[styles.quickIcon, { backgroundColor: alpha(accent, 0.13) }]}>
        <Ionicons name={icon} size={20} color={accent} />
      </View>
      <View style={[styles.quickCopy, wide && styles.quickCopyWide]}>
        <Text style={styles.quickTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.quickSubtitle} numberOfLines={2}>{subtitle}</Text>
      </View>
      <View style={[styles.quickArrow, wide && styles.quickArrowWide]}>
        <Ionicons name="arrow-forward" size={15} color={COLORS.textSecondary} />
      </View>
    </PressableScale>
  );
}

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const responsive = useResponsiveLayout();
  const reduceMotion = useReducedMotion();
  const heroMotion = useRef(new Animated.Value(0)).current;
  const user = useStore((state) => state.user);
  const profile = useStore((state) => state.profile);

  const { data: summary, isPending, error, isRefetching } = useMissionSummary() as {
    data?: DashboardSummary;
    isPending: boolean;
    error: unknown;
    isRefetching: boolean;
  };
  const refreshDashboard = useRefreshDashboard();
  const [recoveryCheckInVisible, setRecoveryCheckInVisible] = useState(false);
  const [savingRecoveryCheckIn, setSavingRecoveryCheckIn] = useState(false);
  const [existingRecoveryCheckIn, setExistingRecoveryCheckIn] = useState<RecoveryCheckInValues | null>(null);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);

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

  useEffect(() => {
    heroMotion.stopAnimation();
    if (reduceMotion) {
      heroMotion.setValue(0);
      return undefined;
    }
    const cinematicPan = Animated.loop(Animated.sequence([
      Animated.timing(heroMotion, { toValue: 1, duration: 18000, useNativeDriver: true }),
      Animated.timing(heroMotion, { toValue: 0, duration: 18000, useNativeDriver: true }),
    ]));
    cinematicPan.start();
    return () => cinematicPan.stop();
  }, [heroMotion, reduceMotion]);

  const openNotifications = () => {
    setNotificationsVisible(true);
    void loadNotifications();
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
    setNotificationsVisible(false);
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

  const saveRecoveryCheckIn = async (values: RecoveryCheckInValues) => {
    if (savingRecoveryCheckIn) return;
    setSavingRecoveryCheckIn(true);
    try {
      const response = await recoveryApi.saveTodayCheckIn(values);
      setExistingRecoveryCheckIn(response.data?.check_in || values);
      setRecoveryCheckInVisible(false);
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
        <PressableScale style={styles.retryButton} onPress={() => void refreshDashboard()}>
          <Ionicons name="refresh" size={16} color={COLORS.background} />
          <Text style={styles.retryText}>Try again</Text>
        </PressableScale>
      </View>
    );
  }

  const readinessHeadline = summary?.recovery?.action === 'check_in'
    ? 'Log recovery details'
    : score === null
      ? 'Building your baseline'
      : score >= 67
        ? 'Ready to train'
        : score >= 34
          ? 'Keep the intensity measured'
          : 'Recovery comes first';

  const readinessMessage = summary?.recovery?.message
    || summary?.recovery?.action
    || 'Log a few workouts and recovery check-ins to build your personal readiness picture.';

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
            maxWidth: responsive.pageMaxWidth,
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
            <ProfileAvatar size={38} onPress={() => router.push('/(tabs)/profile')} />
          </View>
        </View>

        <View style={styles.homeGreeting}>
          <Text style={styles.heroGreetingTitle}>{greeting},</Text>
          <Text style={styles.heroGreetingName}>{firstName}</Text>
          <View style={styles.heroGreetingMeta}>
            <Ionicons name="calendar-outline" size={13} color={COLORS.textMuted} />
            <Text style={styles.heroGreetingMetaText}>{dateLabel}</Text>
            <View style={styles.heroGreetingSeparator} />
            <Text style={styles.heroGreetingMetaText}>
              {summary?.recovery?.action === 'rest' ? 'Recovery day' : workoutTitle || 'Training day'}
            </Text>
          </View>
        </View>

        <View
          style={styles.heroCard}
          accessible
          accessibilityLabel="Today's training focus and recommended next action"
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <Animated.Image
              source={HOME_HERO_IMAGE}
              resizeMode="cover"
              style={[
                StyleSheet.absoluteFillObject,
                styles.heroImage,
                { transform: [
                  { scale: heroMotion.interpolate({ inputRange: [0, 1], outputRange: [1.015, 1.055] }) },
                  { translateX: heroMotion.interpolate({ inputRange: [0, 1], outputRange: [-1, 2] }) },
                ] },
              ]}
            />
          </View>
          <LinearGradient
            colors={['rgba(5,9,13,0.94)', 'rgba(5,9,13,0.78)', 'rgba(5,9,13,0.18)']}
            locations={[0, 0.62, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={styles.heroContent}>
            <View style={styles.heroTopline}>
              <View style={styles.heroEyebrow}>
                <View style={styles.heroLiveDot} />
                <Text style={styles.heroEyebrowText}>TODAY'S FOCUS</Text>
              </View>
              <Text style={styles.heroStatusText}>
                {summary?.recovery?.action === 'pain_review'
                  ? 'PAIN REVIEW'
                  : summary?.recovery?.action === 'check_in'
                    ? 'CHECK-IN'
                    : score === null ? 'BASELINE' : score >= 67 ? 'READY' : score >= 34 ? 'MEASURED' : 'RECOVER'}
              </Text>
            </View>

            <View style={styles.heroCopy}>
              <Text style={styles.heroKicker}>YOUR TRAINING, TODAY</Text>
              <Text style={styles.heroTitle} numberOfLines={2}>
                {summary?.recovery?.action === 'pain_review'
                  ? 'Review before you train.'
                  : summary?.recovery?.action === 'rest'
                    ? 'Rest & recover.'
                    : workoutTitle || 'Build your next session.'}
              </Text>
              <Text style={styles.heroDescription} numberOfLines={2}>
                {summary?.proactive_brief?.todays_focus
                  || summary?.proactive_brief?.recommendation
                  || summary?.workout_today?.message
                  || 'A clear session, built around your training history and the time you have today.'}
              </Text>
              {summary?.workout_today?.rescheduled ? (
                <View style={styles.heroScheduleNotice}>
                  <Ionicons name="calendar-outline" size={12} color={COLORS.recoveryMed} />
                  <Text style={styles.heroScheduleNoticeText} numberOfLines={1}>
                    Schedule change suggested · approval required
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.heroFooter}>
              <View style={styles.heroMetaRow}>
                <View style={styles.heroMeta}>
                  <Ionicons name="time-outline" size={15} color={COLORS.primaryGreen} />
                  <View style={styles.heroMetaCopy}>
                    <Text style={styles.heroMetaLabel}>TRAINING WINDOW</Text>
                    <Text style={styles.heroMetaValue} numberOfLines={1}>
                      {summary?.training_time?.display_label || 'Not set'}
                    </Text>
                  </View>
                </View>
                <View style={styles.heroMetaDivider} />
                <View style={styles.heroMeta}>
                  <Ionicons name="pulse-outline" size={15} color={scoreColor} />
                  <View style={styles.heroMetaCopy}>
                    <Text style={styles.heroMetaLabel}>READINESS</Text>
                    <Text style={styles.heroMetaValue} numberOfLines={1}>
                      {score === null ? 'Not enough data' : `${Math.round(score)} / 100`}
                    </Text>
                  </View>
                </View>
              </View>
              <PressableScale
                style={styles.heroButton}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
                  router.push(
                    summary?.recovery?.action === 'rest' || summary?.recovery?.action === 'pain_review'
                      ? '/(tabs)/coach'
                      : '/(tabs)/workout'
                  );
                }}
                accessibilityRole="button"
                accessibilityLabel="Review today's training"
              >
                <Text style={styles.heroButtonText}>
                  {summary?.recovery?.action === 'pain_review'
                    ? 'Review Coach guidance'
                    : summary?.recovery?.action === 'rest'
                      ? 'Open recovery guidance'
                      : workoutType ? 'Review session in Train' : 'Open Train'}
                </Text>
                <Ionicons name="arrow-forward" size={16} color={COLORS.background} />
              </PressableScale>
            </View>
          </View>
        </View>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>LIVE SNAPSHOT</Text>
            <Text style={styles.sectionTitle}>Your day at a glance</Text>
          </View>
          <View style={styles.snapshotCaption}>
            <View style={styles.snapshotLiveDot} />
            <Text style={styles.snapshotCaptionText}>TODAY</Text>
          </View>
        </View>

        <View style={styles.snapshotPanel}>
          <View style={styles.snapshotCell}>
            <View style={[styles.snapshotIcon, { backgroundColor: alpha(scoreColor, 0.12) }]}>
              <Ionicons name="pulse-outline" size={16} color={scoreColor} />
            </View>
            <Text style={styles.snapshotValue}>{score === null ? '—' : Math.round(score)}</Text>
            <Text style={styles.snapshotLabel}>READINESS</Text>
          </View>
          <View style={styles.snapshotDivider} />
          <View style={styles.snapshotCell}>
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
          <View style={styles.snapshotDivider} />
          <View style={styles.snapshotCell}>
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
        </View>

        {summary?.nutrition_target_source === 'estimated_defaults' ? (
          <PressableScale
            style={styles.estimatedTargetsNotice}
            onPress={() => router.push('/(tabs)/profile')}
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
              <View>
                <Text style={styles.sectionEyebrow}>TRAINING CONTINUITY</Text>
                <Text style={styles.sectionTitle}>Your last session</Text>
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
                onPress={() => router.push('/(tabs)/workout')}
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
          <View>
            <Text style={styles.sectionEyebrow}>QUICK ACTIONS</Text>
            <Text style={styles.sectionTitle}>The essentials, one tap away</Text>
          </View>
        </View>
        <View style={styles.quickActions}>
          <QuickAction
            icon={summary?.recovery?.action === 'rest' ? 'pulse-outline' : 'barbell-outline'}
            title={summary?.recovery?.action === 'rest' ? 'Recovery' : 'Train'}
            subtitle={summary?.recovery?.action === 'rest' ? 'View today’s guidance' : 'Open your session'}
            accent={COLORS.primaryGreen}
            onPress={() => router.push(
              summary?.recovery?.action === 'rest' || summary?.recovery?.action === 'pain_review'
                ? '/(tabs)/coach'
                : '/(tabs)/workout'
            )}
          />
          <QuickAction
            icon="nutrition-outline"
            title="Food"
            subtitle="Log a meal"
            accent={COLORS.carbs}
            onPress={() => router.push({ pathname: '/(tabs)/nutrition', params: { openLog: '1' } } as any)}
          />
          <QuickAction
            icon="heart-outline"
            title="Check-in"
            subtitle="Log recovery"
            accent={COLORS.recoveryHigh}
            wide
            onPress={() => setRecoveryCheckInVisible(true)}
          />
        </View>

        <PressableScale
          style={styles.coachPanel}
          onPress={() => router.push('/(tabs)/coach')}
          accessibilityRole="button"
          accessibilityLabel="Open Vern Coach"
        >
          <View style={styles.coachPanelTop}>
            <View style={styles.coachIcon}>
              <Ionicons name="sparkles" size={17} color={COLORS.primaryGreen} />
            </View>
            <Text style={styles.coachLabel}>Vern Coach</Text>
            <View style={styles.coachAction}>
              <Text style={styles.coachActionText}>OPEN</Text>
              <Ionicons name="arrow-forward" size={15} color={COLORS.primaryGreen} />
            </View>
          </View>
          <Text style={styles.coachMessage} numberOfLines={3}>
            {coachMessage || (score === null
              ? 'Your training baseline is taking shape. Log a session and a recovery check-in to make my guidance more personal.'
              : `${readinessHeadline}. Your current readiness is ${Math.round(score)} out of 100.`)}
          </Text>
          {summary?.proactive_brief?.why_summary ? (
            <Text style={styles.coachReason} numberOfLines={2}>{summary.proactive_brief.why_summary}</Text>
          ) : null}
        </PressableScale>

        <ProgramEvolutionCard />
      </ScrollView>
      <RecoveryCheckInModal
        visible={recoveryCheckInVisible}
        existing={existingRecoveryCheckIn}
        saving={savingRecoveryCheckIn}
        onSave={saveRecoveryCheckIn}
        onClose={() => setRecoveryCheckInVisible(false)}
      />
      <Modal
        visible={notificationsVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setNotificationsVisible(false)}
      >
        <View style={styles.notificationBackdrop}>
          <PressableScale
            style={StyleSheet.absoluteFillObject}
            onPress={() => setNotificationsVisible(false)}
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
                onPress={() => setNotificationsVisible(false)}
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
    minHeight: 40,
    marginBottom: 15,
  },
  homeBrand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  homeWordmark: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 17, letterSpacing: 1.6 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  notificationButton: {
    width: 38, height: 38, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1, borderColor: COLORS.border,
  },
  notificationUnreadDot: {
    position: 'absolute', top: 7, right: 7, width: 8, height: 8,
    borderRadius: 4, backgroundColor: COLORS.actionGradientStart,
    borderWidth: 1, borderColor: COLORS.background,
  },
  homeGreeting: { marginBottom: 15, gap: 0 },
  heroGreetingTitle: {
    color: COLORS.text, fontFamily: FONTS.numericSemibold,
    fontSize: 20, lineHeight: 25, letterSpacing: -0.4,
  },
  heroGreetingName: {
    color: COLORS.actionGradientStart, fontFamily: FONTS.numericBold,
    fontSize: 27, lineHeight: 32, letterSpacing: -0.55,
  },
  heroGreetingMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  heroGreetingMetaText: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10, lineHeight: 14 },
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
  heroCard: {
    minHeight: 270,
    borderRadius: 19,
    overflow: 'hidden',
    backgroundColor: '#101922',
    marginBottom: 21,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heroImage: { borderRadius: 19 },
  heroContent: { flex: 1, justifyContent: 'space-between', minHeight: 270, padding: 16 },
  heroTopline: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 18 },
  heroEyebrow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  heroLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  heroEyebrowText: { fontFamily: FONTS.bold, color: '#F6F7F1', fontSize: 9, letterSpacing: 1.05 },
  heroStatusText: { fontFamily: FONTS.bold, color: '#F6F7F1', fontSize: 8, letterSpacing: 0.75 },
  heroCopy: { marginTop: 7, padding: 0, backgroundColor: 'transparent', maxWidth: '84%' },
  heroKicker: { fontFamily: FONTS.bold, color: COLORS.primaryGreen, fontSize: 9, letterSpacing: 1.15, marginBottom: 5 },
  heroTitle: { fontFamily: FONTS.numericBold, color: '#FFFFFF', fontSize: 25, lineHeight: 29, letterSpacing: -0.55, marginBottom: 5, maxWidth: '100%' },
  heroDescription: { fontFamily: FONTS.medium, color: 'rgba(255,255,255,0.94)', fontSize: 11, lineHeight: 16, maxWidth: 270 },
  heroScheduleNotice: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  heroScheduleNoticeText: { flex: 1, color: COLORS.recoveryMed, fontFamily: FONTS.medium, fontSize: 8, lineHeight: 12 },
  heroFooter: { gap: 8, paddingTop: 6 },
  heroMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  heroMeta: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  heroMetaCopy: { flex: 1, minWidth: 0 },
  heroMetaLabel: { color: 'rgba(255,255,255,0.76)', fontFamily: FONTS.bold, fontSize: 8, letterSpacing: 0.55, marginBottom: 2 },
  heroMetaValue: { color: '#FFFFFF', fontFamily: FONTS.numericSemibold, fontSize: 11, lineHeight: 14 },
  heroMetaDivider: { width: 1, height: 25, backgroundColor: 'rgba(255,255,255,0.24)' },
  heroButton: {
    minHeight: 43, borderRadius: 12, paddingHorizontal: 13,
    backgroundColor: COLORS.primaryGreen, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  heroButtonText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.05 },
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
  notificationSheetSubtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, marginTop: 3 },
  markAllButton: { paddingHorizontal: 9, paddingVertical: 8, borderRadius: 10, backgroundColor: alpha(COLORS.actionGradientStart, 0.10) },
  markAllText: { color: COLORS.actionGradientStart, fontFamily: FONTS.semibold, fontSize: 10 },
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
  notificationItemBody: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15 },
  notificationItemTime: { color: COLORS.textDim, fontFamily: FONTS.medium, fontSize: 9, marginTop: 2 },
  snapshotCaption: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3 },
  snapshotLiveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  snapshotCaptionText: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 0.8 },
  snapshotPanel: { flexDirection: 'row', alignItems: 'center', minHeight: 108, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, paddingHorizontal: 7, paddingVertical: 12, marginBottom: 22 },
  estimatedTargetsNotice: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: -14, marginBottom: 20, padding: 11, borderRadius: 14, backgroundColor: alpha(COLORS.recoveryMed, 0.08), borderWidth: 1, borderColor: alpha(COLORS.recoveryMed, 0.22) },
  estimatedTargetsText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15 },
  estimatedTargetsAction: { color: COLORS.recoveryMed, fontFamily: FONTS.semibold, fontSize: 10, marginTop: 4 },
  snapshotCell: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  snapshotIcon: { width: 30, height: 30, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  snapshotValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 19, lineHeight: 22 },
  snapshotLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 0.65 },
  snapshotDivider: { width: 1, height: 48, backgroundColor: COLORS.border },
  coachReason: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15, marginTop: 9 },
  lastSessionCard: { marginBottom: 22, padding: 15, borderRadius: 18, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
  lastSessionTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lastSessionIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.primaryGreen, 0.12), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.2) },
  lastSessionEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 8, letterSpacing: 1 },
  lastSessionTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 15, marginTop: 2, textTransform: 'capitalize' },
  lastSessionDate: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 9, marginTop: 2 },
  lastSessionOpen: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: alpha(COLORS.text, 0.05) },
  lastSessionStats: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  lastSessionStat: { flex: 1, gap: 4 },
  lastSessionValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 15 },
  lastSessionLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 8, letterSpacing: 0.7 },
  lastSessionStatDivider: { width: 1, height: 29, backgroundColor: COLORS.border, marginHorizontal: 10 },
  lastSessionComparison: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 },
  lastSessionComparisonText: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15 },
  lastSessionPain: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, padding: 9, backgroundColor: alpha(COLORS.recoveryLow, 0.08), borderRadius: 11 },
  lastSessionPainText: { flex: 1, color: COLORS.recoveryLow, fontFamily: FONTS.medium, fontSize: 10, lineHeight: 15 },
  readinessPanel: {
    borderRadius: 28,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 19,
    marginBottom: 27,
    overflow: 'hidden',
  },
  readinessAura: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    top: -112,
    right: -74,
    backgroundColor: alpha(COLORS.primaryGreen, 0.075),
    borderWidth: 1,
    borderColor: alpha(COLORS.primaryGreen, 0.12),
  },
  readinessTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  readinessLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  eyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.45 },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveText: { fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.9 },
  readinessBody: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 19 },
  readinessCopy: { flex: 1, paddingRight: 2 },
  readinessHeadline: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 20, lineHeight: 25, letterSpacing: -0.35, marginBottom: 6 },
  readinessDescription: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 16 },
  readinessFootnote: { color: COLORS.textDim, fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 0.75, marginTop: 11 },
  recoveryCheckInButton: {
    minHeight: 44,
    marginTop: -16,
    marginBottom: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: alpha(COLORS.primaryGreen, 0.3),
    backgroundColor: alpha(COLORS.primaryGreen, 0.07),
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recoveryCheckInText: {
    color: COLORS.primaryGreen,
    fontFamily: FONTS.semibold,
    fontSize: 11,
    flex: 1,
  },
  dial: { width: 98, height: 98, alignItems: 'center', justifyContent: 'center' },
  dialCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  dialScore: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 27, lineHeight: 31, letterSpacing: -0.8 },
  dialOutOf: { color: COLORS.textMuted, fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 0.5, marginTop: -1 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 12 },
  sectionEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.35 },
  sectionTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.35, marginTop: 3 },
  rescheduledLabel: { color: COLORS.warning, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8, marginBottom: 5 },
  trainingPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 16,
    borderRadius: 23,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 10,
  },
  trainingIcon: {
    width: 48,
    height: 48,
    borderRadius: 17,
    backgroundColor: alpha(COLORS.primaryGreen, 0.12),
    borderWidth: 1,
    borderColor: alpha(COLORS.primaryGreen, 0.2),
    alignItems: 'center',
    justifyContent: 'center',
  },
  trainingCopy: { flex: 1, minWidth: 0 },
  trainingLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.15, marginBottom: 4 },
  trainingName: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 17, lineHeight: 22 },
  trainingDetail: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15, marginTop: 4 },
  primaryButton: {
    minHeight: 54,
    borderRadius: 18,
    backgroundColor: COLORS.primaryGreen,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginBottom: 25,
  },
  primaryButtonText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 13, letterSpacing: 0.15 },
  coachPanel: { borderRadius: 18, padding: 16, backgroundColor: '#102018', borderWidth: 1, borderColor: '#294634', borderLeftWidth: 3, borderLeftColor: COLORS.primaryGreen, marginBottom: 18 },
  coachPanelTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  coachIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#1B3325', alignItems: 'center', justifyContent: 'center' },
  coachLabel: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 15, flex: 1 },
  coachAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  coachActionText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 0.7 },
  coachMessage: { color: COLORS.text, fontFamily: FONTS.medium, fontSize: 13, lineHeight: 20 },
  quickActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginBottom: 22 },
  quickAction: { width: '48.5%', minHeight: 104, position: 'relative', borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, padding: 13, justifyContent: 'flex-start', gap: 9 },
  quickIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickCopy: { flex: 1, minWidth: 0, gap: 3, paddingTop: 1 },
  quickCopyWide: { paddingTop: 0 },
  quickTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 13 },
  quickSubtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
  quickArrow: { position: 'absolute', right: 12, top: 12, width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  quickActionWide: { width: '100%', minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', padding: 13, gap: 12 },
  quickArrowWide: { position: 'relative', right: 0, top: 0, marginLeft: 'auto' },
  errorScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.background, paddingHorizontal: 28 },
  errorIcon: { width: 58, height: 58, borderRadius: 19, backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  errorTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 22, textAlign: 'center', marginBottom: 8 },
  errorBody: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 19, textAlign: 'center', marginBottom: 22 },
  retryButton: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 19, paddingVertical: 13, borderRadius: 15, backgroundColor: COLORS.primaryGreen },
  retryText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 12 },
});
