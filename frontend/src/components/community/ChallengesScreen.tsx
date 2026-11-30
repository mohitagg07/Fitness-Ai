import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ImageBackground } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { COMMUNITY_HERO_IMAGE } from '../../assets/communityHeroImage';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import {
  CommunityChallenge,
  CommunityEvent,
  useCommunityFeed,
  useJoinCommunityItem,
  useLeaveCommunityItem,
} from '../../hooks/useCommunityQueries';
import PressableScale from '../ui/PressableScale';
import Reveal from '../shared/Reveal';
import CommunityGroupsCard from './CommunityGroupsCard';

const EVENT_PHOTOS = {
  strength: 'https://images.unsplash.com/photo-1661439193765-392d81462003?auto=format&fit=crop&w=700&q=82',
  mobility: 'https://images.unsplash.com/photo-1770026136858-6f12670dd131?auto=format&fit=crop&w=700&q=82',
  community: COMMUNITY_HERO_IMAGE,
};

function eventPhoto(item: CommunityEvent): string {
  const context = `${item.title} ${item.description} ${item.format}`.toLowerCase();
  if (/(mobility|stretch|yoga|recovery|flexibility)/.test(context)) return EVENT_PHOTOS.mobility;
  if (/(strength|weights|lifting|gym|resistance)/.test(context)) return EVENT_PHOTOS.strength;
  return EVENT_PHOTOS.community;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Starts when you join';
  const date = new Date(value + (value.length === 10 ? 'T12:00:00' : ''));
  if (Number.isNaN(date.getTime())) return 'Date to be confirmed';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function ChallengeCard({
  item,
  featured = false,
  busy,
  onJoin,
  onLeave,
}: {
  item: CommunityChallenge;
  featured?: boolean;
  busy: boolean;
  onJoin: () => void;
  onLeave: () => void;
}) {
  const completed = item.status === 'completed';
  const expired = item.status === 'ended';
  const active = item.status === 'active';
  return (
    <View style={[styles.challengeCard, featured && styles.featuredChallengeCard]}>
      <View style={styles.challengeTopline}>
        <View style={[styles.challengeIcon, featured && styles.featuredChallengeIcon]}>
          <Ionicons
            name={item.icon === 'barbell' ? 'barbell-outline' : item.icon === 'calendar' ? 'calendar-outline' : 'flame-outline'}
            size={19}
            color={featured ? COLORS.primaryGreen : COLORS.strain}
          />
        </View>
        <View style={styles.challengeTopCopy}>
          <Text style={styles.challengeEyebrow}>{item.eyebrow}</Text>
          <Text style={styles.challengeDifficulty}>{item.difficulty}</Text>
        </View>
        {completed ? (
          <View style={styles.statusPill}>
            <Ionicons name="checkmark-circle" size={13} color={COLORS.recoveryHigh} />
            <Text style={[styles.statusText, { color: COLORS.recoveryHigh }]}>COMPLETED</Text>
          </View>
        ) : active ? (
          <View style={styles.statusPill}>
            <View style={styles.activeDot} />
            <Text style={styles.statusText}>ACTIVE</Text>
          </View>
        ) : expired ? (
          <View style={styles.statusPill}>
            <Text style={styles.statusText}>ENDED</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.challengeTitle}>{item.title}</Text>
      <Text style={styles.challengeDescription}>{item.description}</Text>

      <View style={styles.challengeMetrics}>
        <View style={styles.challengeMetric}>
          <Text style={styles.metricValue}>{item.duration_days}</Text>
          <Text style={styles.metricLabel}>DAYS</Text>
        </View>
        <View style={styles.metricDivider} />
        <View style={styles.challengeMetric}>
          <Text style={styles.metricValue}>{item.target_workouts}</Text>
          <Text style={styles.metricLabel}>WORKOUTS</Text>
        </View>
        <View style={styles.metricDivider} />
        <View style={styles.challengeMetric}>
          <Text style={styles.metricValue}>{item.completed_workouts}</Text>
          <Text style={styles.metricLabel}>VERIFIED</Text>
        </View>
      </View>

      {active || completed || expired ? (
        <View style={styles.progressArea}>
          <View style={styles.progressHeading}>
            <Text style={styles.progressLabel}>VERIFIED WORKOUT PROGRESS</Text>
            <Text style={styles.progressPercent}>{item.progress_pct}%</Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: (item.progress_pct + '%') as any }]} />
          </View>
          <Text style={styles.progressMeta}>
            Joined {formatDate(item.joined_at)}{item.ends_on ? ' · Ends ' + formatDate(item.ends_on) : ''}
          </Text>
        </View>
      ) : (
        <View style={styles.rewardNote}>
          <Ionicons name="flag-outline" size={15} color={COLORS.primaryGreen} />
          <Text style={styles.rewardNoteText}>{item.reward_label}</Text>
        </View>
      )}

      {!completed && (
        <PressableScale
          style={[styles.challengeAction, (busy || expired) && styles.actionMuted]}
          disabled={busy || expired}
          onPress={active ? onLeave : onJoin}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator size="small" color={COLORS.background} />
          ) : (
            <>
              <Text style={styles.challengeActionText}>
                {active ? 'Leave challenge' : expired ? 'Challenge ended' : 'Join challenge'}
              </Text>
              <Ionicons name={active ? 'log-out-outline' : 'arrow-forward'} size={16} color={COLORS.background} />
            </>
          )}
        </PressableScale>
      )}
    </View>
  );
}

function EventCard({
  item,
  busy,
  onJoin,
  onLeave,
}: {
  item: CommunityEvent;
  busy: boolean;
  onJoin: () => void;
  onLeave: () => void;
}) {
  return (
    <View style={styles.eventCard}>
      <ImageBackground
        source={{ uri: eventPhoto(item) }}
        imageStyle={styles.eventPhotoImage}
        style={styles.eventPhoto}
        resizeMode="cover"
      >
        <LinearGradient
          colors={['rgba(4,11,13,0.04)', 'rgba(4,11,13,0.72)']}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.eventDateOverlay}>
          <Text style={styles.eventMonth}>{new Date(item.starts_on + 'T12:00:00').toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</Text>
          <Text style={styles.eventDay}>{new Date(item.starts_on + 'T12:00:00').getDate()}</Text>
        </View>
      </ImageBackground>
      <View style={styles.eventCopy}>
        <View style={styles.eventTagRow}>
          <Text style={styles.eventTag} numberOfLines={1}>{item.format}</Text>
          <Text style={styles.eventDuration} numberOfLines={1}>{item.duration_minutes} MIN</Text>
        </View>
        <Text style={styles.eventTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.eventDescription} numberOfLines={2}>{item.description}</Text>
        <Text style={styles.eventTime} numberOfLines={1}>{item.time_label} · {formatDate(item.starts_on)}</Text>
      </View>
      <PressableScale
        style={[styles.eventAction, item.rsvped && styles.eventActionJoined]}
        disabled={busy}
        onPress={item.rsvped ? onLeave : onJoin}
        accessibilityRole="button"
        accessibilityLabel={item.rsvped ? 'Cancel event RSVP' : 'RSVP to event'}
      >
        {busy ? (
          <ActivityIndicator size="small" color={COLORS.primaryGreen} />
        ) : (
          <Ionicons name={item.rsvped ? 'checkmark' : 'add'} size={18} color={COLORS.primaryGreen} />
        )}
      </PressableScale>
    </View>
  );
}

export default function ChallengesScreen() {
  const insets = useSafeAreaInsets();
  const responsive = useResponsiveLayout();
  const { data, isPending, error, refetch, isRefetching } = useCommunityFeed();
  const join = useJoinCommunityItem();
  const leave = useLeaveCommunityItem();

  const activeChallenge = useMemo(
    () => data?.challenges.find((item) => item.status === 'active') || null,
    [data?.challenges],
  );
  const featured = data?.challenges.find((item) => item.key === '30-day-consistency') || data?.challenges[0];
  const otherChallenges = data?.challenges.filter((item) => item.key !== featured?.key) || [];
  const pendingKey = join.variables?.itemKey || leave.variables?.itemKey || null;
  const pendingType = join.variables?.itemType || leave.variables?.itemType || null;
  const isBusy = (itemType: 'challenge' | 'event', itemKey: string) =>
    join.isPending && pendingType === itemType && pendingKey === itemKey
    || leave.isPending && pendingType === itemType && pendingKey === itemKey;

  const handleJoin = (itemType: 'challenge' | 'event', itemKey: string) => {
    join.mutate({ itemType, itemKey });
  };
  const handleLeave = (itemType: 'challenge' | 'event', itemKey: string) => {
    leave.mutate({ itemType, itemKey });
  };

  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 10,
            paddingBottom: Math.max(insets.bottom, 14) + 36,
            paddingHorizontal: responsive.gutter,
            maxWidth: responsive.pageMaxWidth,
          },
        ]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={COLORS.primaryGreen} />}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>VYRN COMMUNITY</Text>
          <Text style={styles.title}>Challenges & events</Text>
          <Text style={styles.subtitle}>A little structure. A shared goal. Progress you can verify.</Text>
        </View>

        <Reveal distance={10}>
          <ImageBackground source={{ uri: COMMUNITY_HERO_IMAGE }} imageStyle={styles.heroImage} style={styles.hero}>
            <LinearGradient
              colors={['rgba(4,11,13,0.12)', 'rgba(4,11,13,0.70)', 'rgba(4,11,13,0.96)']}
              locations={[0, 0.45, 1]}
              style={StyleSheet.absoluteFillObject}
            />
            <View style={styles.heroContent}>
              <View style={styles.heroPill}>
                <View style={styles.heroDot} />
                <Text style={styles.heroPillText}>SHOW UP CONSISTENTLY</Text>
              </View>
              <Text style={styles.heroTitle}>30 days. One stronger habit.</Text>
              <Text style={styles.heroBody}>Your first challenge is built around completed training sessions, not daily perfection.</Text>
              {featured ? (
                <PressableScale
                  style={styles.heroAction}
                  disabled={isBusy('challenge', featured.key) || featured.joined}
                  onPress={() => handleJoin('challenge', featured.key)}
                >
                  {isBusy('challenge', featured.key) ? (
                    <ActivityIndicator size="small" color={COLORS.background} />
                  ) : (
                    <>
                      <Text style={styles.heroActionText}>
                        {featured.joined ? 'You’re in · progress below' : 'Join the 30-day challenge'}
                      </Text>
                      <Ionicons name="arrow-forward" size={16} color={COLORS.background} />
                    </>
                  )}
                </PressableScale>
              ) : null}
            </View>
          </ImageBackground>
        </Reveal>

        {error ? (
          <View style={styles.errorCard}>
            <Ionicons name="cloud-offline-outline" size={19} color={COLORS.recoveryMed} />
            <Text style={styles.errorText}>Challenges could not be loaded. Check the connection and community migration, then retry.</Text>
            <PressableScale onPress={() => void refetch()}><Text style={styles.retryText}>Retry</Text></PressableScale>
          </View>
        ) : null}

        {isPending ? (
          <View style={styles.loading}>
            <ActivityIndicator color={COLORS.primaryGreen} />
            <Text style={styles.loadingText}>Loading your challenge board…</Text>
          </View>
        ) : data ? (
          <>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionEyebrow}>YOUR COMMITMENT</Text>
                <Text style={styles.sectionTitle}>Challenge board</Text>
              </View>
              <Text style={styles.sectionCount}>{data.challenges.length} OPEN PATHS</Text>
            </View>

            {activeChallenge ? (
              <View style={styles.activeStrip}>
                <Ionicons name="pulse-outline" size={16} color={COLORS.primaryGreen} />
                <Text style={styles.activeStripText}>
                  You’re in {activeChallenge.title}. {activeChallenge.completed_workouts} of {activeChallenge.target_workouts} verified workouts complete.
                </Text>
              </View>
            ) : null}

            {featured ? (
              <ChallengeCard
                item={featured}
                featured
                busy={isBusy('challenge', featured.key)}
                onJoin={() => handleJoin('challenge', featured.key)}
                onLeave={() => handleLeave('challenge', featured.key)}
              />
            ) : null}

            <View style={styles.otherGrid}>
              {otherChallenges.map((item) => (
                <ChallengeCard
                  key={item.key}
                  item={item}
                  busy={isBusy('challenge', item.key)}
                  onJoin={() => handleJoin('challenge', item.key)}
                  onLeave={() => handleLeave('challenge', item.key)}
                />
              ))}
            </View>

            <CommunityGroupsCard />

            <View style={[styles.sectionHeading, { marginTop: 25 }]}>
              <View>
                <Text style={styles.sectionEyebrow}>THE NEXT CHECKPOINT</Text>
                <Text style={styles.sectionTitle}>Upcoming events</Text>
              </View>
              <Text style={styles.sectionCount}>{data.events.length} SESSIONS</Text>
            </View>
            <Text style={styles.eventDisclaimer}>
              VYRN events are self-guided app sessions. They are not live-hosted classes or public meetups.
            </Text>
            {data.events.map((item) => (
              <EventCard
                key={item.key}
                item={item}
                busy={isBusy('event', item.key)}
                onJoin={() => handleJoin('event', item.key)}
                onLeave={() => handleLeave('event', item.key)}
              />
            ))}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { width: '100%', alignSelf: 'center', gap: 0 },
  header: { gap: 5, marginBottom: 17 },
  eyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 1.5 },
  title: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 27, lineHeight: 33, letterSpacing: -0.6 },
  subtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 18, maxWidth: 380 },
  hero: { minHeight: 222, justifyContent: 'flex-end', overflow: 'hidden', borderRadius: 22, marginBottom: 25, backgroundColor: COLORS.card },
  heroImage: { borderRadius: 22 },
  heroContent: { padding: 18, gap: 8 },
  heroPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(6,11,13,0.58)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
  heroDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  heroPillText: { color: COLORS.text, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 1.1 },
  heroTitle: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 24, lineHeight: 29, maxWidth: 300 },
  heroBody: { color: 'rgba(255,255,255,0.82)', fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17, maxWidth: 330 },
  heroAction: { minHeight: 43, paddingHorizontal: 13, borderRadius: 12, backgroundColor: COLORS.primaryGreen, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, alignSelf: 'flex-start', marginTop: 4 },
  heroActionText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 12 },
  sectionEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 1.2 },
  sectionTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 19, lineHeight: 25, marginTop: 3 },
  sectionCount: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.9, paddingBottom: 3 },
  activeStrip: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 12, padding: 12, borderRadius: 13, backgroundColor: alpha(COLORS.primaryGreen, 0.07), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.22) },
  activeStripText: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 11, lineHeight: 16 },
  challengeCard: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 19, padding: 15, marginBottom: 11, gap: 9 },
  featuredChallengeCard: { borderColor: alpha(COLORS.primaryGreen, 0.34), backgroundColor: COLORS.backgroundTop },
  challengeTopline: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  challengeIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: alpha(COLORS.strain, 0.08), borderWidth: 1, borderColor: alpha(COLORS.strain, 0.18), alignItems: 'center', justifyContent: 'center' },
  featuredChallengeIcon: { backgroundColor: alpha(COLORS.primaryGreen, 0.09), borderColor: alpha(COLORS.primaryGreen, 0.24) },
  challengeTopCopy: { flex: 1, gap: 2 },
  challengeEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 1 },
  challengeDifficulty: { color: COLORS.strain, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.8 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 999, backgroundColor: COLORS.cardElevated },
  statusText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.7 },
  activeDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  challengeTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 18, lineHeight: 23 },
  challengeDescription: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17 },
  challengeMetrics: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border },
  challengeMetric: { flex: 1, alignItems: 'center', gap: 3 },
  metricValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 17 },
  metricLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.9 },
  metricDivider: { width: 1, height: 28, backgroundColor: COLORS.border },
  progressArea: { gap: 7 },
  progressHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.8 },
  progressPercent: { color: COLORS.primaryGreen, fontFamily: FONTS.numericSemibold, fontSize: 12 },
  progressTrack: { height: 6, borderRadius: 999, backgroundColor: COLORS.cardElevated, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999, backgroundColor: COLORS.primaryGreen },
  progressMeta: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 11 },
  rewardNote: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 4 },
  rewardNoteText: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 11 },
  challengeAction: { minHeight: 44, backgroundColor: COLORS.primaryGreen, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actionMuted: { opacity: 0.6 },
  challengeActionText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11 },
  otherGrid: { gap: 2 },
  eventDisclaimer: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15, marginTop: -4, marginBottom: 10 },
  eventCard: { flexDirection: 'row', alignItems: 'stretch', gap: 11, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, padding: 10, marginBottom: 10, minHeight: 116 },
  eventPhoto: { width: 82, minHeight: 96, borderRadius: 13, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: COLORS.backgroundTop },
  eventPhotoImage: { borderRadius: 13 },
  eventDateOverlay: { alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  eventMonth: { color: '#D6F4F7', fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.1, includeFontPadding: false },
  eventDay: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 25, lineHeight: 29, includeFontPadding: false },
  eventCopy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 4 },
  eventTagRow: { flexDirection: 'row', alignItems: 'center', gap: 7, minWidth: 0 },
  eventTag: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.55, flexShrink: 1 },
  eventDuration: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 0.35, flexShrink: 0 },
  eventTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 13, lineHeight: 17, includeFontPadding: false },
  eventDescription: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15, includeFontPadding: false },
  eventTime: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10, marginTop: 1, includeFontPadding: false },
  eventAction: { width: 38, minHeight: 38, alignSelf: 'center', flexShrink: 0, borderRadius: 12, borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.42), backgroundColor: alpha(COLORS.primaryGreen, 0.09), alignItems: 'center', justifyContent: 'center' },
  eventActionJoined: { borderColor: alpha(COLORS.primaryGreen, 0.7), backgroundColor: alpha(COLORS.primaryGreen, 0.18) },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: COLORS.card, borderRadius: 13, padding: 12, borderWidth: 1, borderColor: COLORS.border, marginBottom: 14 },
  errorText: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15 },
  retryText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 11 },
  loading: { paddingVertical: 30, alignItems: 'center', gap: 8 },
  loadingText: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 11 },
});
