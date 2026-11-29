// VYRN — AmbientGlow
//
// The "dynamic backgrounds" layer from the design brief: Recovery gets a
// restrained multi-hue aurora, Workout a slight lime pulse, Coach a richer
// purple/cyan/coral intelligence wash. Glows stay behind content and use
// Reanimated's UI-thread opacity/scale —
// it never touches React state, so it costs nothing extra behind a
// scrolling list, and it never gets louder than ~16% opacity because the
// brief is explicit: "barely visible."
import React, { useEffect } from 'react';
import { StyleSheet, Dimensions } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, Easing } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, alpha } from '../../theme/colors';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export type AmbientVariant = 'recovery' | 'workout' | 'coach';

interface Props {
  variant: AmbientVariant;
  // 0-100 — only read by the 'recovery' variant, so the glow always
  // matches the same WHOOP red/yellow/green vocabulary used everywhere
  // else, instead of being a fixed color regardless of actual recovery.
  recoveryScore0to100?: number;
}

const { width } = Dimensions.get('window');

function colorFor(variant: AmbientVariant, recoveryScore0to100?: number): string {
  if (variant === 'workout') return COLORS.primaryGreen;
  if (variant === 'coach') return COLORS.coachPurple;
  const score = recoveryScore0to100 ?? 70;
  if (score >= 67) return COLORS.recoveryHigh;
  if (score >= 34) return COLORS.recoveryMed;
  return COLORS.recoveryLow;
}

export default function AmbientGlow({ variant, recoveryScore0to100 }: Props) {
  const pulse = useSharedValue(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 0;
      return undefined;
    }
    pulse.value = withRepeat(
      withTiming(1, { duration: 3400, easing: Easing.inOut(Easing.sin) }),
      -1,
      true, // reverse — breathe in, breathe out, never a hard cut
    );
    return () => { pulse.value = 0; };
  }, [pulse, reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0.10 : 0.07 + pulse.value * 0.045,
    transform: [{ scale: 1 + pulse.value * 0.035 }],
  }), [reduceMotion]);
  const cyanAnimatedStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0.10 : 0.07 + pulse.value * 0.045,
    transform: [
      { translateX: reduceMotion ? 0 : (pulse.value - 0.5) * 14 },
      { translateY: reduceMotion ? 0 : pulse.value * 4 },
      { scale: 1 + pulse.value * 0.025 },
    ],
  }), [reduceMotion]);
  const coralAnimatedStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0.10 : 0.07 + pulse.value * 0.045,
    transform: [
      { translateX: reduceMotion ? 0 : (0.5 - pulse.value) * 12 },
      { translateY: reduceMotion ? 0 : (0.5 - pulse.value) * 5 },
      { scale: 1.015 - pulse.value * 0.02 },
    ],
  }), [reduceMotion]);

  const color = colorFor(variant, recoveryScore0to100);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.wrap, { pointerEvents: 'none' }]}>
      <Animated.View style={[styles.primaryBloom, animatedStyle]}>
        <LinearGradient
          colors={[alpha(color, variant === 'coach' ? 0.38 : 0.35), alpha(color, 0)]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.blob}
        />
      </Animated.View>
      {(variant === 'coach' || variant === 'recovery') ? (
        <>
          <Animated.View style={[styles.cyanBloom, variant === "coach" ? animatedStyle : cyanAnimatedStyle]}>
            <LinearGradient
              colors={[
                alpha(COLORS.coachCyan, variant === 'coach' ? 0.27 : 0.18),
                alpha(COLORS.coachCyan, 0),
              ]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.secondaryBlob}
            />
          </Animated.View>
          <Animated.View style={[styles.coralBloom, variant === "coach" ? animatedStyle : coralAnimatedStyle]}>
            <LinearGradient
              colors={[
                alpha(COLORS.coachCoral, variant === 'coach' ? 0.22 : 0.13),
                alpha(COLORS.coachCoral, 0),
              ]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.secondaryBlob}
            />
          </Animated.View>
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  primaryBloom: { ...StyleSheet.absoluteFillObject },
  cyanBloom: { ...StyleSheet.absoluteFillObject, left: width * 0.28, top: width * 0.22 },
  coralBloom: { ...StyleSheet.absoluteFillObject, left: -width * 0.25, top: width * 0.36 },
  blob: {
    position: 'absolute',
    top: -width * 0.5,
    left: -width * 0.2,
    width: width * 1.4,
    height: width * 1.1,
  },
  secondaryBlob: {
    position: 'absolute',
    top: -width * 0.30,
    left: -width * 0.22,
    width: width * 1.08,
    height: width * 0.98,
  },
});
