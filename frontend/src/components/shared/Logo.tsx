// VYRN — canonical brand lockup
//
// Keep one source of truth for the mark and wordmark across authentication,
// app headers and splash surfaces. The badge remains the supplied brand asset;
// the wordmark is live text so it stays crisp at every display scale.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { COLORS } from '../../theme/colors';
import { FONTS } from '../../theme/typography';

type LogoSize = 'sm' | 'md' | 'lg' | 'xl';

const MARK_SIZE: Record<LogoSize, number> = {
  sm: 26,
  md: 34,
  lg: 60,
  xl: 92,
};

function BrandMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="VYRN emblem">
      <Defs>
        <SvgGradient id="vyrnMarkGradient" x1="8%" y1="6%" x2="92%" y2="94%">
          <Stop offset="0%" stopColor="#B7F34A" />
          <Stop offset="48%" stopColor="#56DDAA" />
          <Stop offset="100%" stopColor="#23BFEA" />
        </SvgGradient>
      </Defs>
      <Circle cx="50" cy="50" r="44" fill="none" stroke="url(#vyrnMarkGradient)" strokeWidth="5.5" />
      <Path
        d="M25 34 L49 70 L77 24"
        fill="none"
        stroke="url(#vyrnMarkGradient)"
        strokeWidth="10"
        strokeLinecap="square"
        strokeLinejoin="bevel"
      />
      <Path d="M63 39 L84 14 M69 48 L91 25" fill="none" stroke="#23BFEA" strokeWidth="3" strokeLinecap="square" />
    </Svg>
  );
}

const WORDMARK_SIZE: Record<LogoSize, number> = {
  sm: 18,
  md: 22,
  lg: 34,
  xl: 42,
};

export default function Logo({
  size = 'md',
  showBadge = true,
  showWordmark = true,
  vertical = false,
}: {
  size?: LogoSize;
  showWordmark?: boolean;
  showBadge?: boolean;
  vertical?: boolean;
}) {
  if (!showBadge && !showWordmark) return null;

  const markSize = MARK_SIZE[size];
  const wordmarkSize = WORDMARK_SIZE[size];
  const showTagline = size === 'lg' || size === 'xl';

  return (
    <View style={[styles.lockup, vertical && styles.verticalLockup]}>
      {showBadge ? (
        <View style={[styles.mark, { width: markSize, height: markSize }]}>
          <BrandMark size={markSize} />
        </View>
      ) : null}

      {showWordmark ? (
        <View style={[styles.wordmarkGroup, vertical && styles.verticalWordmark]}>
          <Text
            accessibilityLabel="VYRN"
            style={[
              styles.wordmark,
              { fontSize: wordmarkSize, lineHeight: wordmarkSize + 4 },
            ]}
          >
            <Text style={styles.wordmarkLight}>V</Text>
            <Text style={styles.wordmarkAccent}>Y</Text>
            <Text style={styles.wordmarkLight}>RN</Text>
          </Text>
          {showTagline ? (
            <Text style={styles.tagline}>ADAPTIVE PERFORMANCE SYSTEM</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  verticalLockup: {
    flexDirection: 'column',
    justifyContent: 'center',
    gap: 8,
  },
  mark: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verticalMark: {
    marginBottom: 1,
  },
  wordmarkGroup: {
    justifyContent: 'center',
    gap: 1,
  },
  verticalWordmark: {
    alignItems: 'center',
  },
  wordmark: {
    fontFamily: FONTS.numericBold,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  wordmarkLight: {
    color: COLORS.text,
  },
  wordmarkAccent: {
    color: COLORS.primaryGreen,
  },
  tagline: {
    color: COLORS.textMuted,
    fontFamily: FONTS.semibold,
    fontSize: 8,
    lineHeight: 11,
    letterSpacing: 1.25,
    textAlign: 'center',
  },
});
