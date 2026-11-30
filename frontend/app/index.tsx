import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, ImageBackground, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { storage } from '../src/utils/storage';
import { actions } from '../src/store';
import { COLORS } from '../src/theme/colors';
import Button from '../src/components/ui/Button';
import Logo from '../src/components/shared/Logo';
import { HOME_HERO_IMAGE } from '../src/assets/homeHeroImage';

const SECURE_STORAGE_TIMEOUT_MS = 8000;

function readStorageWithTimeout(key: string): Promise<string | null> {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  return Promise.race([
    storage.getItem(key),
    new Promise<never>((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error('Secure storage did not respond in time.')),
        SECURE_STORAGE_TIMEOUT_MS,
      );
    }),
  ]).finally(() => {
    if (timeout) clearTimeout(timeout);
  });
}

/**
 * Fast, fail-safe route gate.
 *
 * Only local secure storage is required to select Login vs. the authenticated
 * shell. The backend and query cache must never hold the native app on this
 * screen. A bounded storage read also means an unavailable native storage
 * bridge cannot leave the user staring at an endless spinner.
 */
export default function Index() {
  const [bootError, setBootError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loginRequested = useRef(false);
  const heroOpacity = useRef(new Animated.Value(0)).current;
  const heroLift = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(heroOpacity, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(heroLift, { toValue: 0, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [heroOpacity, heroLift]);

  useEffect(() => {
    let active = true;
    let routed = false;

    const navigate = (path: '/welcome' | '/login' | '/(tabs)') => {
      if (!active || routed || loginRequested.current) return;
      routed = true;
      router.replace(path as any);
    };

    const bootstrap = async () => {
      setBootError(null);

      let token: string | null;
      let savedUser: any = null;
      try {
        // Read both small local session values together. Sequential secure
        // storage reads added a second native bridge wait to every cold start.
        const [tokenResult, userResult] = await Promise.allSettled([
          readStorageWithTimeout('vyrn_token'),
          readStorageWithTimeout('vyrn_user'),
        ]);

        if (tokenResult.status !== 'fulfilled') throw tokenResult.reason;
        token = tokenResult.value;

        if (userResult.status === 'fulfilled' && userResult.value) {
          try {
            savedUser = JSON.parse(userResult.value);
          } catch {
            savedUser = null;
          }
        }
      } catch (error) {
        if (active) {
          setBootError(
            error instanceof Error
              ? error.message
              : 'The saved sign-in session could not be read.',
          );
        }
        return;
      }

      if (!active) return;
      if (!token) {
        navigate('/welcome');
        return;
      }

      if (!active) return;
      actions.hydrateAuth(
        savedUser && typeof savedUser === 'object' ? savedUser : { id: null },
        token,
      );
      navigate('/(tabs)');
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, [attempt]);

  if (bootError) {
    return (
      <View style={styles.container}>
        
        <Text style={styles.title}>We could not restore your session</Text>
        <Text style={styles.message}>
          Your saved sign-in information is taking too long to load. Retry, or
          continue to Login. Your workout data is not deleted.
        </Text>
        <Text accessibilityRole="text" style={styles.detail}>{bootError}</Text>

        <Button
          label="Retry"
          onPress={() => setAttempt((value) => value + 1)}
          fullWidth
          size="md"
        />

        <Button
          label="Continue to Login"
          variant="secondary"
          onPress={() => {
            loginRequested.current = true;
            router.replace('/login');
          }}
          fullWidth
          size="md"
          style={{ marginTop: 14 }}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ImageBackground
        source={HOME_HERO_IMAGE}
        resizeMode="cover"
        style={StyleSheet.absoluteFillObject}
      />
      <LinearGradient
        colors={['rgba(6,16,21,0.42)', 'rgba(10,28,32,0.66)', 'rgba(7,16,20,0.93)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <LinearGradient
        colors={['rgba(0,207,240,0.12)', 'rgba(168,255,0,0.045)', 'rgba(0,207,240,0.00)']}
        start={{ x: 0.12, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFillObject}
        pointerEvents="none"
      />
      <Animated.View style={[styles.hero, { opacity: heroOpacity, transform: [{ translateY: heroLift }] }]}>
        <View style={styles.brandAura}>
          <View style={styles.brandAuraInner}>
            <Logo size="xl" />
          </View>
          <View style={styles.brandAuraNodeTop} />
          <View style={styles.brandAuraNodeRight} />
          <View style={styles.brandAuraNodeBottom} />
        </View>
        <Text style={styles.brandWordmark}>VYRN</Text>
        <Text style={styles.brandTagline}>YOUR AI FITNESS PERFORMANCE PARTNER</Text>
        <View style={styles.brandDivider}>
          <View style={styles.brandDividerLine} />
          <View style={styles.brandDividerCore} />
          <View style={styles.brandDividerLine} />
        </View>

        <View style={styles.loadingRow}>
          <ActivityIndicator color={COLORS.actionGradientStart} size="small" />
          <Text style={styles.loadingText}>Preparing your workspace</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    overflow: 'hidden',
  },
  hero: { alignItems: 'center', justifyContent: 'center', padding: 28, width: '100%' },
  brandAura: {
    width: 142, height: 142, borderRadius: 71,
    borderWidth: 1, borderColor: 'rgba(0,207,240,0.52)',
    backgroundColor: 'rgba(0,207,240,0.055)',
    alignItems: 'center', justifyContent: 'center', marginBottom: 18,
    shadowColor: COLORS.actionGradientStart, shadowOpacity: 0.32, shadowRadius: 28, shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  brandAuraInner: {
    width: 112, height: 112, borderRadius: 56,
    borderWidth: 1, borderColor: 'rgba(168,255,0,0.46)',
    backgroundColor: 'rgba(5,16,18,0.42)',
    alignItems: 'center', justifyContent: 'center',
  },
  brandAuraNodeTop: { position: 'absolute', width: 7, height: 7, borderRadius: 4, top: 8, left: 67, backgroundColor: COLORS.actionGradientEnd },
  brandAuraNodeRight: { position: 'absolute', width: 6, height: 6, borderRadius: 3, right: 8, top: 68, backgroundColor: COLORS.actionGradientStart },
  brandAuraNodeBottom: { position: 'absolute', width: 5, height: 5, borderRadius: 3, bottom: 16, left: 35, backgroundColor: COLORS.actionGradientEnd },
  brandWordmark: { color: COLORS.text, fontSize: 32, lineHeight: 38, fontWeight: '900', letterSpacing: 5.2 },
  brandTagline: { color: COLORS.textSecondary, fontSize: 9, fontWeight: '800', letterSpacing: 1.65, marginTop: 8 },
  brandDivider: { width: 128, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 26, marginBottom: 20 },
  brandDividerLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.20)' },
  brandDividerCore: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.actionGradientEnd },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 3 },
  title: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 10,
  },
  message: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 14,
  },
  detail: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 22,
  },
  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    letterSpacing: 0.3,
  },
});
