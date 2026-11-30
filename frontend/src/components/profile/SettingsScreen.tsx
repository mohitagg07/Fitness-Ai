import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { qk, STALE } from '../../lib/queryKeys';
import { memoryApi } from '../../utils/api';
import { storage } from '../../utils/storage';
import { useStore } from '../../store';
import { useProfileMe } from '../../hooks/useProfileQueries';
import { registerForPushNotificationsAsync, unregisterPushNotificationsAsync } from '../../utils/pushNotifications';
import PressableScale from '../ui/PressableScale';
import Reveal from '../shared/Reveal';
import Logo from '../shared/Logo';
import NotificationPreferencesCard from './NotificationPreferencesCard';
import { blurWebFocus } from '../../utils/blurWebFocus';

function SettingsRow({
  icon,
  title,
  description,
  value,
  onPress,
  tint,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  value?: string;
  onPress?: () => void;
  tint?: string;
}) {
  const iconKey = String(icon);
  const accent = tint || (
    /nutrition|leaf|restaurant/.test(iconKey) ? COLORS.protein
      : /moon|sleep|water|calendar/.test(iconKey) ? COLORS.primaryBlue
        : /lock|key|shield/.test(iconKey) ? COLORS.sleep
          : /alert|warning/.test(iconKey) ? COLORS.recoveryMed
            : COLORS.primaryGreen
  );
  return (
    <PressableScale
      style={styles.row}
      onPress={onPress ? () => { blurWebFocus(); onPress(); } : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <View style={[styles.rowIcon, { backgroundColor: alpha(accent, 0.09), borderColor: alpha(accent, 0.2) }]}>
        <Ionicons name={icon} size={17} color={accent} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDescription}>{description}</Text>
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} /> : null}
    </PressableScale>
  );
}

function SettingsGroup({ title, icon, children }: { title: string; icon: keyof typeof Ionicons.glyphMap; children: React.ReactNode }) {
  const accent = title.includes('NOTIFICATIONS') ? COLORS.primaryBlue
    : title.includes('NUTRITION') ? COLORS.protein
      : title.includes('TRAINING') ? COLORS.primaryGreen
        : title.includes('DATA & PRIVACY') ? COLORS.sleep
          : title.includes('HELP') ? COLORS.coachMint
            : COLORS.actionGradientEnd;
  return (
    <View style={styles.group}>
      <View style={styles.groupHeader}>
        <View style={[styles.groupIcon, { backgroundColor: alpha(accent, 0.10), borderColor: alpha(accent, 0.22) }]}>
          <Ionicons name={icon} size={14} color={accent} />
        </View>
        <Text style={styles.groupTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { user, logout } = useStore((state) => ({ user: state.user, logout: state.logout }));
  const { data: profileData } = useProfileMe();
  const profile = profileData?.profile || {};

  const [pushRegistered, setPushRegistered] = useState(false);
  const [pushSupported, setPushSupported] = useState(
    Platform.OS !== 'web' && !(Platform.OS === 'android' && Constants.appOwnership === 'expo')
  );
  const [pushLoading, setPushLoading] = useState(true);
  const [pushBusy, setPushBusy] = useState(false);

  const memoryQuery = useQuery({
    queryKey: qk.coach.memorySettings(),
    queryFn: async () => (await memoryApi.getSettings()).data,
    staleTime: STALE.medium,
    retry: 1,
  });
  const memoryMutation = useMutation({
    mutationFn: (enabled: boolean) => memoryApi.updateSettings(enabled),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.coach.memorySettings() });
      await queryClient.invalidateQueries({ queryKey: qk.coach.memory() });
    },
    onError: (error: any) => {
      Alert.alert('Privacy setting not saved', error?.response?.data?.detail || 'Your Coach memory preference could not be updated.');
    },
  });

  useEffect(() => {
    let alive = true;
    const loadPushState = async () => {
      const [token, supported] = await Promise.all([
        storage.getItem('vyrn_push_token').catch(() => null),
        Promise.resolve(
          Platform.OS !== 'web'
          && !(Platform.OS === 'android' && Constants.appOwnership === 'expo')
        ),
      ]);
      if (!alive) return;
      setPushSupported(supported);
      setPushRegistered(Boolean(token));
      setPushLoading(false);
    };
    void loadPushState();
    return () => { alive = false; };
  }, []);

  const togglePush = async () => {
    // Expo push tokens and permission prompts are native-only. Keep this
    // guard at the action boundary as well as in the rendered Switch so a
    // stale web bundle/state can never call requestPermissionsAsync().
    if (Platform.OS === 'web') {
      setPushSupported(false);
      return;
    }
    if (!pushSupported || pushBusy) return;
    setPushBusy(true);
    try {
      if (pushRegistered) {
        await unregisterPushNotificationsAsync();
        const remainingToken = await storage.getItem('vyrn_push_token');
        setPushRegistered(Boolean(remainingToken));
        if (remainingToken) {
          Alert.alert('Notifications still registered', 'VYRN could not disconnect this device from push delivery. Try again when the network is available.');
        }
        return;
      }

      await registerForPushNotificationsAsync();
      const token = await storage.getItem('vyrn_push_token');
      setPushRegistered(Boolean(token));
      if (!token) {
        Alert.alert('Push not available', 'This device did not provide a push token. Use an installed VYRN development or production build on a physical device.');
      }
    } catch (error: any) {
      Alert.alert('Notification setting unavailable', error?.message || 'Could not update notification registration.');
    } finally {
      setPushBusy(false);
    }
  };

  const confirmLogout = () => {
    Alert.alert('Sign out of VYRN?', 'Your saved workouts and profile stay in your account.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/welcome');
        },
      },
    ]);
  };

  const memoryEnabled = memoryQuery.data?.auto_memory_enabled === true;
  const memorySettingKnown = typeof memoryQuery.data?.auto_memory_enabled === 'boolean';

  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) + 36 }]}
      >
        <View style={styles.topBar}>
          <PressableScale style={styles.backButton} onPress={() => { blurWebFocus(); router.back(); }} accessibilityRole="button">
            <Ionicons name="chevron-back" size={18} color={COLORS.textSecondary} />
          </PressableScale>
          <View style={styles.brand}><Logo size="sm" /><Text style={styles.wordmark}>VYRN</Text></View>
          <View style={{ width: 38 }} />
        </View>

        <Reveal>
          <View style={styles.heading}>
            <Text style={styles.eyebrow}>PREFERENCES & ACCOUNT</Text>
            <Text style={styles.title}>Make VYRN yours.</Text>
            <Text style={styles.subtitle}>Your account, connected devices and coaching preferences.</Text>
          </View>
        </Reveal>

        <PressableScale
          style={styles.accountHero}
          onPress={() => { blurWebFocus(); router.push('/(tabs)/profile' as any); }}
          accessibilityRole="button"
          accessibilityLabel="Open your athlete profile"
        >
          <LinearGradient
            colors={['#0A3A3A', '#12342E', '#17291C']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={styles.accountHeroOrb} />
          <View style={styles.accountHeroAvatar}>
            <Ionicons name="person-outline" size={25} color={COLORS.actionGradientStart} />
          </View>
          <View style={styles.accountHeroCopy}>
            <Text style={styles.accountHeroEyebrow}>YOUR VYRN ID</Text>
            <Text style={styles.accountHeroName}>{user?.name || user?.full_name || 'Your athlete profile'}</Text>
            <Text style={styles.accountHeroEmail}>{user?.email || 'Personalise your training identity'}</Text>
          </View>
          <View style={styles.accountHeroAction}>
            <Ionicons name="arrow-up-right-box" size={18} color={COLORS.background} />
          </View>
        </PressableScale>

        <SettingsGroup title="ACCOUNT & SECURITY" icon="shield-checkmark-outline">
          <SettingsRow
            icon="person-circle-outline"
            title="Account details"
            description={user?.email || 'Manage your personal athlete profile'}
            value="PROFILE"
            onPress={() => router.push('/(tabs)/profile' as any)}
          />
          <SettingsRow
            icon="key-outline"
            title="Reset password"
            description="Request a secure password reset link"
            onPress={() => router.push('/reset-password')}
          />
          <SettingsRow
            icon="log-out-outline"
            title="Sign out"
            description="Sign out on this device without deleting your account"
            tint={COLORS.recoveryLow}
            onPress={confirmLogout}
          />
        </SettingsGroup>

        <SettingsGroup title="NOTIFICATIONS" icon="notifications-outline">
          <View style={styles.notificationRow}>
            <View style={[styles.rowIcon, { backgroundColor: alpha(COLORS.primaryBlue, 0.09), borderColor: alpha(COLORS.primaryBlue, 0.2) }]}>
              <Ionicons name="phone-portrait-outline" size={17} color={COLORS.primaryBlue} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Push notifications</Text>
              <Text style={styles.rowDescription}>
                {pushLoading ? 'Checking this device…'
                  : !pushSupported ? 'Use an installed build on a physical device to register push delivery'
                  : pushRegistered ? 'This device is registered for VYRN Coach updates'
                  : 'This device is not registered for push delivery'}
              </Text>
            </View>
            {pushLoading || pushBusy ? (
              <ActivityIndicator size="small" color={COLORS.primaryGreen} />
            ) : (
              <Switch
                value={pushRegistered}
                onValueChange={() => void togglePush()}
                disabled={!pushSupported}
                trackColor={{ false: COLORS.borderLight, true: alpha(COLORS.primaryGreen, 0.45) }}
                thumbColor={pushRegistered ? COLORS.primaryGreen : COLORS.textMuted}
              />
            )}
          </View>
          <Text style={styles.groupFootnote}>
            {Platform.OS === 'web'
              ? 'Push delivery is available in an installed VYRN app. Notification categories and quiet hours still sync to your account here.'
              : 'The device registration switch above connects this device to push delivery. Categories and quiet hours below sync to your account across devices.'}
          </Text>
          {Platform.OS !== 'web' ? (
            <PressableScale style={styles.systemSettingsLink} onPress={() => void Linking.openSettings()}>
              <Text style={styles.systemSettingsText}>Open device notification settings</Text>
              <Ionicons name="open-outline" size={13} color={COLORS.primaryGreen} />
            </PressableScale>
          ) : null}
          <NotificationPreferencesCard />
        </SettingsGroup>

        <SettingsGroup title="TRAINING PREFERENCES" icon="barbell-outline">
          <SettingsRow
            icon="calendar-outline"
            title="Training schedule & equipment"
            description={
              [profile.gym_or_home, profile.workout_days_per_week ? profile.workout_days_per_week + ' days / week' : null, profile.workout_time_preference]
                .filter(Boolean).join(' · ') || 'Set your training environment and weekly rhythm'
            }
            onPress={() => router.push({ pathname: '/(tabs)/profile', params: { edit: 'training' } } as any)}
          />
          <SettingsRow
            icon="sparkles-outline"
            title="Coach style"
            description={profile.coach_style ? 'Current style: ' + String(profile.coach_style).replace(/_/g, ' ') : 'Choose how VYRN communicates with you'}
            onPress={() => router.push({ pathname: '/(tabs)/profile', params: { edit: 'training' } } as any)}
          />
        </SettingsGroup>

        <SettingsGroup title="NUTRITION PREFERENCES" icon="nutrition-outline">
          <SettingsRow
            icon="leaf-outline"
            title="Diet & food preferences"
            description={profile.food_preference ? String(profile.food_preference).replace(/_/g, ' ') : 'Set diet style, allergies and restrictions'}
            onPress={() => router.push({ pathname: '/(tabs)/profile', params: { edit: 'nutrition' } } as any)}
          />
          <SettingsRow
            icon="alert-circle-outline"
            title="Allergies & restrictions"
            description={
              [...(profile.allergies || []), ...(profile.food_restrictions || [])].length
                ? [...(profile.allergies || []), ...(profile.food_restrictions || [])].join(', ')
                : 'No dietary restrictions recorded'
            }
            onPress={() => router.push({ pathname: '/(tabs)/profile', params: { edit: 'nutrition' } } as any)}
          />
        </SettingsGroup>

        <SettingsGroup title="APP APPEARANCE" icon="contrast-outline">
          <View style={styles.appearanceRow}>
            <View style={[styles.rowIcon, { backgroundColor: alpha(COLORS.primaryGreen, 0.09), borderColor: alpha(COLORS.primaryGreen, 0.2) }]}>
              <Ionicons name="moon" size={17} color={COLORS.primaryGreen} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Dark performance theme</Text>
              <Text style={styles.rowDescription}>VYRN graphite · high-contrast ivory · mineral lime</Text>
            </View>
            <View style={styles.currentPill}><Text style={styles.currentPillText}>CURRENT</Text></View>
          </View>
          <Text style={styles.groupFootnote}>The current app build uses one dark theme. Light and system themes are not exposed until every screen supports them consistently.</Text>
        </SettingsGroup>

        <SettingsGroup title="DATA & PRIVACY" icon="lock-closed-outline">
          <View style={styles.notificationRow}>
            <View style={[styles.rowIcon, { backgroundColor: alpha(COLORS.sleep, 0.1), borderColor: alpha(COLORS.sleep, 0.2) }]}>
              <Ionicons name="chatbubble-ellipses-outline" size={17} color={COLORS.sleep} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Remember useful Coach context</Text>
              <Text style={styles.rowDescription}>
                {memorySettingKnown
                  ? memoryEnabled ? 'Automatic memory is enabled. You can review or remove saved facts in Coach.'
                    : 'Automatic memory is off. VYRN will not add new memories from chats.'
                  : memoryQuery.isPending ? 'Checking your saved consent preference…'
                    : 'Privacy preference could not be loaded.'}
              </Text>
            </View>
            {memoryMutation.isPending || memoryQuery.isFetching ? (
              <ActivityIndicator size="small" color={COLORS.primaryGreen} />
            ) : memorySettingKnown ? (
              <Switch
                value={memoryEnabled}
                onValueChange={(value) => memoryMutation.mutate(value)}
                trackColor={{ false: COLORS.borderLight, true: alpha(COLORS.primaryGreen, 0.45) }}
                thumbColor={memoryEnabled ? COLORS.primaryGreen : COLORS.textMuted}
              />
            ) : (
              <PressableScale onPress={() => void memoryQuery.refetch()}>
                <Text style={styles.systemSettingsText}>Retry</Text>
              </PressableScale>
            )}
          </View>
          <PressableScale style={styles.systemSettingsLink} onPress={() => { blurWebFocus(); router.push('/(tabs)/coach' as any); }}>
            <Text style={styles.systemSettingsText}>Review Coach memory in Coach</Text>
            <Ionicons name="arrow-forward" size={13} color={COLORS.primaryGreen} />
          </PressableScale>
        </SettingsGroup>

        <SettingsGroup title="HELP & SUPPORT" icon="help-circle-outline">
          <SettingsRow
            icon="chatbubble-ellipses-outline"
            title="Ask VYRN Coach"
            description="Get help with your plan, training, food or recovery"
            onPress={() => router.push({ pathname: '/(tabs)/coach', params: { prompt: 'Help me understand how to use VYRN and where to find the features I need.' } } as any)}
          />
          <SettingsRow
            icon="scan-outline"
            title="3D movement guide"
            description="Review exercise technique and movement checkpoints"
            onPress={() => router.push('/(tabs)/formanalysis' as any)}
          />
        </SettingsGroup>

        <Text style={styles.version}>VYRN · PERFORMANCE SYSTEM · {Constants.expoConfig?.version || '1.0.0'}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 18, gap: 17 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 },
  backButton: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  wordmark: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 15, letterSpacing: 2 },
  heading: { gap: 5, marginBottom: 1 },
  eyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.4 },
  title: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 28, lineHeight: 34 },
  subtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 18 },
  group: { backgroundColor: COLORS.card, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 15, paddingTop: 14, paddingBottom: 11 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingBottom: 10 },
  groupIcon: { width: 29, height: 29, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  accountHero: { minHeight: 98, borderRadius: 21, overflow: 'hidden', borderWidth: 1, borderColor: alpha(COLORS.actionGradientStart, 0.28), padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12 },
  accountHeroOrb: { position: 'absolute', width: 150, height: 150, borderRadius: 75, right: -46, top: -75, borderWidth: 1, borderColor: alpha(COLORS.actionGradientEnd, 0.22), backgroundColor: alpha(COLORS.actionGradientStart, 0.08) },
  accountHeroAvatar: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.actionGradientStart, 0.13), borderWidth: 1, borderColor: alpha(COLORS.actionGradientStart, 0.34) },
  accountHeroCopy: { flex: 1, minWidth: 0, gap: 3 },
  accountHeroEyebrow: { color: COLORS.actionGradientStart, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 1.25 },
  accountHeroName: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 17 },
  accountHeroEmail: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 10 },
  accountHeroAction: { width: 31, height: 31, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.actionGradientEnd },
  groupTitle: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.15 },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 10 },
  rowIcon: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12, lineHeight: 16 },
  rowDescription: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 16 },
  rowValue: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  notificationRow: { minHeight: 67, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8 },
  appearanceRow: { minHeight: 59, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8 },
  groupFootnote: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14, paddingHorizontal: 1, paddingTop: 4, paddingBottom: 5 },
  systemSettingsLink: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  systemSettingsText: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold, fontSize: 10 },
  currentPill: { borderRadius: 999, backgroundColor: alpha(COLORS.primaryGreen, 0.1), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.2), paddingHorizontal: 8, paddingVertical: 5 },
  currentPillText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  version: { color: COLORS.textDim, fontFamily: FONTS.medium, fontSize: 10, letterSpacing: 1, textAlign: 'center', paddingVertical: 8 },
});
