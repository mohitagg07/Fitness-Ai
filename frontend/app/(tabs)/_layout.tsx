import { useEffect, useState, useRef } from 'react';
import { Tabs, router } from 'expo-router';
import Constants from 'expo-constants';
import { Platform, View, ActivityIndicator, StyleSheet, Animated, InteractionManager } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { storage } from '../../src/utils/storage';
import { profileApi } from '../../src/utils/api';
import { actions, useStore } from '../../src/store';
import { queryClient, hydrated } from '../../src/lib/queryClient';
import { qk } from '../../src/lib/queryKeys';
import { clearAuthData } from '../../src/utils/auth';
import { usePrefetchDashboard } from '../../src/hooks/useDashboardQueries';
import { useReducedMotion } from '../../src/hooks/useReducedMotion';
import { COLORS, alpha } from '../../src/theme/colors';
import { FONTS } from '../../src/theme/typography';

type TabDef = {
  name: string;
  title: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  activeIcon: React.ComponentProps<typeof Ionicons>['name'];
};

const TABS: TabDef[] = [
  { name: 'index', title: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { name: 'coach', title: 'Coach', icon: 'chatbubble-ellipses-outline', activeIcon: 'chatbubble-ellipses' },
  { name: 'workout', title: 'Train', icon: 'barbell-outline', activeIcon: 'barbell' },
  { name: 'progress', title: 'Progress', icon: 'stats-chart-outline', activeIcon: 'stats-chart' },
  { name: 'nutrition', title: 'Nutrition', icon: 'nutrition-outline', activeIcon: 'nutrition' },
  { name: 'profile', title: 'Profile', icon: 'person-outline', activeIcon: 'person' },
];

const HIDDEN_TABS = ['decisions', 'simulate', 'formanalysis', 'prs'];

function TabBarIcon({
  tab,
  color,
  focused,
}: {
  tab: TabDef;
  color: string;
  focused: boolean;
}) {
  const scale = useRef(new Animated.Value(focused ? 1.04 : 1)).current;
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    scale.stopAnimation();
    if (reduceMotion) {
      scale.setValue(focused ? 1.04 : 1);
      return undefined;
    }
    const animation = Animated.spring(scale, {
      toValue: focused ? 1.05 : 1,
      useNativeDriver: true,
      speed: 22,
      bounciness: 5,
    });
    animation.start();
    return () => animation.stop();
  }, [focused, scale, reduceMotion]);

  return (
    <Animated.View
      style={[
        focused ? styles.activeIcon : styles.icon,
        { transform: [{ scale }] },
      ]}
    >
      {focused ? (
        <LinearGradient colors={[COLORS.actionGradientStart, COLORS.actionGradientEnd]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject} />
      ) : null}
      <Ionicons
        name={focused ? tab.activeIcon : tab.icon}
        size={19}
        color={focused ? COLORS.background : color}
      />
    </Animated.View>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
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
      if (profile?.onboarding_complete !== false) return false;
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
          // Floating dock: keep all destinations clear of the device safe area.
          marginHorizontal: 10,
          marginBottom: 6,
          backgroundColor: COLORS.tabBg,
          borderColor: COLORS.tabBorder,
          borderWidth: 1,
          borderRadius: 24,
          paddingBottom: bottomInset,
          paddingTop: 6,
          height: 70 + bottomInset,
          elevation: 16,
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 7 },
          shadowOpacity: 0.28,
          shadowRadius: 16,
        },
        tabBarActiveTintColor: COLORS.tabActive,
        tabBarInactiveTintColor: COLORS.tabInactive,
        tabBarShowLabel: true,
        tabBarLabelStyle: {
          fontFamily: FONTS.semibold,
          fontSize: 9,
          fontWeight: '700',
          letterSpacing: 0.1,
          marginTop: 3,
          lineHeight: 12,
        },
        tabBarItemStyle: {
          flex: 1,
          minWidth: 0,
          paddingHorizontal: 0,
        },
        tabBarIconStyle: { marginTop: 0 },
        tabBarHideOnKeyboard: true,
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          listeners={{
            tabPress: () => {
              Haptics.selectionAsync().catch(() => undefined);
            },
          }}
          options={{
            title: tab.title,
            // Keep every destination named so the six-section navigation
            // is discoverable without relying on icon recognition.
            tabBarLabel: tab.title,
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
  icon: {
    width: 34, height: 29, alignItems: 'center', justifyContent: 'center', borderRadius: 11,
  },
  activeIcon: {
    width: 34, height: 29, alignItems: 'center', justifyContent: 'center',
    borderRadius: 11, overflow: 'hidden', borderWidth: 1,
    borderColor: alpha(COLORS.actionGradientEnd, 0.75),
  },
});
