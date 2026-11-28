// VYRN — canonical brand lockup
//
// Keep one source of truth for the mark and wordmark across authentication,
// app headers and splash surfaces. The badge remains the supplied brand asset;
// the wordmark is live text so it stays crisp at every display scale.

import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../theme/colors';
import { FONTS } from '../../theme/typography';

type LogoSize = 'sm' | 'md' | 'lg' | 'xl';

const MARK_SIZE: Record<LogoSize, number> = {
  sm: 26,
  md: 34,
  lg: 60,
  xl: 92,
};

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
        <Image
          source={require('../../../assets/branding/logo-mark.png')}
          style={[
            styles.mark,
            { width: markSize, height: markSize },
            vertical && styles.verticalMark,
          ]}
          resizeMode="contain"
          accessibilityLabel="VYRN emblem"
        />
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
