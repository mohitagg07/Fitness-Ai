// Canonical emblem-only brand mark. Render the repository's original transparent
// artwork directly; never redraw the mark or compose a text wordmark here.
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

type LogoSize = 'sm' | 'md' | 'lg' | 'xl';

const MARK_SIZE: Record<LogoSize, number> = {
  sm: 26,
  md: 34,
  lg: 60,
  xl: 92,
};

export default function Logo({
  size = 'md',
  showBadge = true,
}: {
  size?: LogoSize;
  showWordmark?: boolean;
  showBadge?: boolean;
  vertical?: boolean;
}) {
  if (!showBadge) return null;
  const markSize = MARK_SIZE[size];

  return (
    <View style={styles.lockup}>
      <Image
        source={require('../../../assets/branding/logo-mark.png')}
        resizeMode="contain"
        accessibilityLabel="Original brand emblem"
        style={{ width: markSize, height: markSize }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 26,
    minHeight: 26,
  },
});
