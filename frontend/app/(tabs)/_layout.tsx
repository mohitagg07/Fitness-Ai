import { useEffect, useState, useRef } from 'react';
import { Tabs, router } from 'expo-router';
import Constants from 'expo-constants';
import { Platform, View, Text, ActivityIndicator, StyleSheet, Animated, InteractionManager, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { storage } from '../../src/utils/storage';
import { profileApi } from '../../src/utils/api';
import { actions, useStore } from '../../src/store';
import { queryClient, hydrated } from '../../src/lib/queryClient';
import { qk } from '../../src/lib/queryKeys';
import { clearAuthData } from '../../src/utils/auth';
import { usePrefetchDashboard } from '../../src/hooks/useDashboardQueries';
import { useReducedMotion } from '../../src/hooks/useReducedMotion';
import { COLORS } from '../../src/theme/colors';
import { FONTS } from '../../src/theme/typography';
import { blurWebFocus } from '../../src/utils/blurWebFocus';

type TabDef = {
  name: string;
  title: string;
  compactTitle?: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  activeIcon: React.ComponentProps<typeof Ionicons>['name'];
  emphasis?: boolean;
};

const TABS: TabDef[] = [
  { name: 'index', title: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { name: 'workout', title: 'Train', icon: 'barbell-outline', activeIcon: 'barbell' },
  { name: 'coach', title: 'VYRN Coach', icon: 'sparkles', activeIcon: 'sparkles', emphasis: true },
  { name: 'nutrition', title: 'Nutrition', compactTitle: 'Food', icon: 'nutrition-outline', activeIcon: 'nutrition' },
  { name: 'progress', title: 'Progress', compactTitle: 'Stats', icon: 'analytics-outline', activeIcon: 'analytics' },
];

// Profile remains accessible from the Home avatar. Events, Vision, Decisions and Rewards
// stay fully available as focused secondary destinations rather than crowding the primary tab bar.
const HIDDEN_TABS = ['profile', 'decisions', 'simulate', 'formanalysis', 'prs', 'challenges', 'rewards', 'settings'];

function TabBarIcon({
  tab,
  color,
  focused,
}: {
  tab: TabDef;
  color: string;
  focused: boolean;
}) {
  const scale = useRef(new Animated.Value(focused ? 1.03 : 1)).current;
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    scale.stopAnimation();
    if (reduceMotion) {
      scale.setValue(focused ? 1.03 : 1);
      return undefined;
    }
    const animation = Animated.spring(scale, {
      toValue: focused ? 1.03 : 1,
      useNativeDriver: Platform.OS !== 'web',
      speed: 24,
      bounciness: 3,
    });
    animation.start();
    return () => animation.stop();
  }, [focused, scale, reduceMotion]);

  const emphasisStyle = tab.emphasis
    ? focused ? styles.coachActiveIcon : styles.coachIcon
    : styles.icon;
  const iconColor = tab.emphasis
    ? focused ? COLORS.background : COLORS.primaryGreen
    : color;

  return (
    <View style={styles.tabContent}>
      <Animated.View style={[emphasisStyle, { transform: [{ scale }] }]}>
        <Ionicons
          name={focused ? tab.activeIcon : tab.icon}
          size={tab.emphasis ? 19 : 21}
          color={iconColor}
        />
      </Animated.View>
    </View>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const compactTabLabels = windowWidth < 430 || (windowWidth < 720 && fontScale > 1.15);
  const isAndroidExpoGo = Platform.OS === 'android' && Constants.appOwnership === 'expo';
  const [authChecked, setAuthChecked] = useState(false);
  const prefetchDashboard = usePrefetchDashboard();
  const authSession = useStore((state) => ({ token: state.token, user: state.user }));

  useEffect(() => {
    let cancelled = false;
    let notificationTask: ReturnType<typeof InteractionManager.runAfterInteractions> | null = null;

    const applyProfile = (payload: any) => {
      const profile = payload?.profile ?? payload ?? {};
      actions.setProfile(
        profile,
        Array.isArray(payload?.injuries) ? payload.injuries : [],
        Array.isArray(payload?.personal_records) ? payload.personal_records : []
      );
      return profile;
    };

    const redirectForOnboarding = (profile: any) => {
      // New accounts may not have a profiles row until their first draft save.
      if (profile?.onboarding_complete !== false && profile?.id) return false;
      router.replace('/onboarding');
      return true;
    };

    const refreshProfileInBackground = async () => {
      try {
        const response = await profileApi.getMe();
        if (cancelled) return;
        const payload = response.data;
        queryClient.setQueryData(qk.profile.me(), payload);
        const profile = applyProfile(payload);
        redirectForOnboarding(profile);
      } catch (error: any) {
        if (cancelled) return;
        // 401 is handled centrally by api.ts and redirects to Login.
        // 403 is handled here because it can represent a blocked profile.
        if (error?.response?.status === 403) {
          await clearAuthData();
          if (!cancelled) router.replace('/login');
        }
        // Network/timeout errors do not block the app shell. Cached data stays
        // visible and feature screens communicate their own offline state.
      }
    };

    const bootstrap = async () => {
      // app/index.tsx already restores this session into the in-memory store.
      // Reuse it rather than doing a second secure-storage round trip on every
      // cold launch. Direct tab entry still has the native-storage fallback.
      let token: string | null = authSession.token;
      try {
        if (!token) token = await storage.getItem('vyrn_token');
      } catch {
        router.replace('/login');
        return;
      }

      if (cancelled) return;
      if (!token) {
        router.replace('/login');
        return;
      }

      let savedUser: any = authSession.user ?? null;
      if (!savedUser) {
        try {
          const rawUser = await storage.getItem('vyrn_user');
          savedUser = rawUser ? JSON.parse(rawUser) : null;
        } catch {
          savedUser = null;
        }
      }
      if (cancelled) return;

      actions.hydrateAuth(
        savedUser && typeof savedUser === 'object' ? savedUser : { id: null },
        token
      );

      // Use a previously restored profile immediately when it exists. Cache
      // hydration can finish just after this navigator mounts, so subscribe to
      // the hydration promise as well instead of forcing a second screen wait.
      const cachedPayload = queryClient.getQueryData(qk.profile.me()) as any;
      if (cachedPayload) {
        const cachedProfile = applyProfile(cachedPayload);
        if (redirectForOnboarding(cachedProfile)) return;
      }

      setAuthChecked(true);

      // Do not race persisted-cache restoration with prefetch/profile writes.
      // The shell is already visible while this resolves, so cold-start UI is
      // not blocked by cache hydration or a sleeping API.
      void hydrated.then(() => {
        if (cancelled) return;
        const restored = queryClient.getQueryData(qk.profile.me()) as any;
        if (restored) {
          const profile = applyProfile(restored);
          if (redirectForOnboarding(profile)) return;
        }
        prefetchDashboard();
        void refreshProfileInBackground();
      });

      // Native notification imports and the permission prompt are not on the
      // first-paint path. Run them only after the opening interactions settle.
      // Android Expo Go SDK 53+ must not load expo-notifications at all:
      // importing the package itself triggers its unsupported remote-push
      // auto-registration side effect before an application-level guard runs.
      // Local scheduled reminders are also disabled in this runtime.
      if (!isAndroidExpoGo) {
        notificationTask = InteractionManager.runAfterInteractions(() => {
          if (cancelled) return;
          void import('../../src/utils/pushNotifications')
            .then(({ registerForPushNotificationsAsync }) => {
              if (!cancelled) return registerForPushNotificationsAsync();
              return undefined;
            })
            .catch((error) => {
              if (__DEV__) console.warn('[VYRN] Push registration could not start', error);
            });
        });
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
      notificationTask?.cancel();
    };
  }, [prefetchDashboard, authSession.token, authSession.user]);

  useEffect(() => {
    if (isAndroidExpoGo) return undefined;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    const task = InteractionManager.runAfterInteractions(() => {
      void import('../../src/utils/pushNotifications')
        .then(({ attachNotificationResponseHandler }) => {
          if (cancelled) return;
          cleanup = attachNotificationResponseHandler();
        })
        .catch((error) => {
          if (__DEV__) console.warn('[VYRN] Notification response listener could not start', error);
        });
    });
    return () => {
      cancelled = true;
      task.cancel();
      cleanup?.();
    };
  }, [isAndroidExpoGo]);

  // Warm the workout screen after the first interaction settles. It keeps
  // the heavy session editor off the first Home paint while avoiding a cold
  // module parse the first time Train is opened.
  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => {
      void import('../../src/components/workout/WorkoutHUD').catch((error) => {
        if (__DEV__) console.warn('[VYRN] Train screen prewarm skipped', error);
      });
    });
    return () => task.cancel();
  }, []);

  if (!authChecked) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={COLORS.primaryGreen} size="small" />
      </View>
    );
  }

  const bottomInset = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          // Native full-width navigation: one solid surface, no floating glass dock.
          marginHorizontal: 0,
          marginBottom: 0,
          backgroundColor: '#0A1113',
          borderTopWidth: 1,
          borderTopColor: COLORS.border,
          borderLeftWidth: 0,
          borderRightWidth: 0,
          borderBottomWidth: 0,
          borderRadius: 0,
          paddingBottom: bottomInset,
          paddingTop: 8,
          height: (fontScale > 1.15 ? 78 : 72) + bottomInset,
          minHeight: (fontScale > 1.15 ? 78 : 72) + bottomInset,
        },
        tabBarActiveTintColor: COLORS.tabActive,
        tabBarInactiveTintColor: COLORS.tabInactive,
        tabBarShowLabel: true,
        tabBarItemStyle: {
          flex: 1,
          flexBasis: 0,
          minWidth: 0,
          paddingHorizontal: 1,
          alignItems: 'center',
          justifyContent: 'center',
        },
        tabBarIconStyle: { marginTop: 0, marginBottom: 0 },
        tabBarHideOnKeyboard: true,
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          listeners={{
            tabPress: () => {
              // React Navigation hides the previous web screen from the
              // accessibility tree. Release any button focus before that
              // screen receives aria-hidden.
              blurWebFocus();
              Haptics.selectionAsync().catch(() => undefined);
            },
            blur: () => {
              blurWebFocus();
            },
          }}
          options={{
            title: tab.title,
            // Keep the five primary destinations clearly named.
            tabBarLabel: ({ color }) => (
              <Text
                style={[
                  styles.tabLabel,
                  { color, lineHeight: fontScale > 1.15 ? 20 : 16 },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                allowFontScaling
              >
                {compactTabLabels ? (tab.compactTitle || (tab.name === 'coach' ? 'Coach' : tab.title)) : (tab.name === 'coach' ? 'Coach' : tab.title)}
              </Text>
            ),
            tabBarAccessibilityLabel: tab.title,
            tabBarIcon: ({ color, focused }) => (
              <TabBarIcon tab={tab} color={color} focused={focused} />
            ),
          }}
        />
      ))}
      {HIDDEN_TABS.map((name) => (
        <Tabs.Screen key={name} name={name} options={{ href: null }} />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabContent: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  tabLabel: {
    width: '100%',
    paddingHorizontal: 1,
    textAlign: 'center',
    fontFamily: FONTS.semibold,
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: -0.15,
    marginTop: 2,
    includeFontPadding: false,
    flexShrink: 1,
  },
  icon: {
    width: 34,
    height: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachIcon: {
    width: 36,
    height: 28,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#17271E',
    borderWidth: 1,
    borderColor: '#2D4937',
  },
  coachActiveIcon: {
    width: 36,
    height: 28,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryGreen,
    borderWidth: 1,
    borderColor: COLORS.primaryGreen,
  },
});
