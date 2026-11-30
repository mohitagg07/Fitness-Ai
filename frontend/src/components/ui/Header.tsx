// VYRN — Header primitive
//
// The single app-bar component. Dashboard, Coach, Workout, Progress, and
// Profile all render this same component at the same top offset with the
// same padding and the same bottom border — that's the fix for "every
// screen looks like it belongs to a different app." Screens differ only
// through the `right` slot (an icon button, a Badge, both) and whether
// they pass `title` (sub-screens like PRs) or leave the brand lockup as
// the only left-side content (the five tab roots).

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../theme/colors';
import { SPACING } from '../../theme/spacing';
import { LAYOUT, ICON_SIZE } from '../../theme/layout';
import PressableScale from './PressableScale';
import Logo from '../shared/Logo';

interface HeaderProps {
  /** Optional compact contextual label beside the VYRN mark. */
  eyebrow?: string;
  /** Renders a back chevron + Logo(sm, wordmark off) instead of the full lockup. */
  onBack?: () => void;
  /** Screen-reader label for the back action. */
  backAccessibilityLabel?: string;
  /** Right-aligned slot — pass a <Badge/>, an icon TouchableOpacity, or both wrapped in a row. */
  right?: React.ReactNode;
  /** Suppresses the bottom border — only for screens with a hero image directly under it. */
  bordered?: boolean;
}

export default function Header({
  onBack,
  backAccessibilityLabel = 'Go back',
  right,
  bordered = true,
  eyebrow,
}: HeaderProps) {
  return (
    <View style={[styles.wrap, bordered && styles.bordered]}>
      <View style={styles.row}>
        <View style={styles.left}>
          {onBack ? (
            <PressableScale
              onPress={onBack}
              style={styles.backBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={backAccessibilityLabel}
              accessibilityHint="Returns to the previous screen."
            >
              <Ionicons name="chevron-back" size={ICON_SIZE.md} color={COLORS.text} />
            </PressableScale>
          ) : null}
          <Logo size="sm" />
          {eyebrow ? <Text style={styles.eyebrow} numberOfLines={1}>{eyebrow}</Text> : null}
        </View>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
    </View>
  );
}

/** Standard icon-only header action (settings, memory, hamburger, search...). */
export function HeaderIconButton({
  icon,
  onPress,
  color = COLORS.text,
  accessibilityLabel,
  accessibilityHint,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  color?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const isDisabled = !onPress;
  const label = accessibilityLabel || icon.replace(/-outline$/, '').replace(/-/g, ' ');

  return (
    <PressableScale
      onPress={onPress}
      disabled={isDisabled}
      style={[styles.iconBtn, isDisabled && styles.iconBtnDisabled]}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled }}
    >
      <Ionicons name={icon} size={ICON_SIZE.md} color={color} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingTop: LAYOUT.headerPaddingTop,
    paddingBottom: LAYOUT.headerPaddingBottom,
    paddingHorizontal: LAYOUT.screenMargin,
    backgroundColor: COLORS.background,
  },
  bordered: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: LAYOUT.headerHeight,
  },
  left: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  right: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  eyebrow: { flexShrink: 1, minWidth: 0, color: COLORS.textSecondary, fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 1.1 },
  backBtn: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1, borderColor: COLORS.border,
  },
  iconBtn: {
    width: 34, height: 34, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1, borderColor: COLORS.border,
  },
  iconBtnDisabled: { opacity: 0.45 },
});
