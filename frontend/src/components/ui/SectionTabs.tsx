import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import PressableScale from './PressableScale';

export type SectionTabOption = {
  key: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
};

/**
 * Compact, high-contrast segmented navigation shared by Train and Nutrition.
 * Labels stay visible in both states and the selected state uses surface contrast,
 * not a large glow or oversized button treatment.
 */
export default function SectionTabs({
  value,
  options,
  onChange,
}: {
  value: string;
  options: SectionTabOption[];
  onChange: (key: string) => void;
}) {
  return (
    <View style={styles.rail} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = value === option.key;
        const contentColor = selected ? COLORS.primaryGreen : COLORS.textSecondary;

        return (
          <PressableScale
            key={option.key}
            style={[styles.item, selected ? styles.itemSelected : styles.itemIdle]}
            onPress={() => onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
          >
            {option.icon ? (
              <Ionicons name={option.icon} size={16} color={contentColor} />
            ) : null}
            <Text
              style={[styles.label, { color: contentColor }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.84}
              allowFontScaling
            >
              {option.label}
            </Text>
            <View style={[styles.indicator, selected ? styles.indicatorActive : styles.indicatorIdle]} />
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: '#0A1418',
    borderWidth: 1,
    borderColor: '#263B40',
  },
  item: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    overflow: 'hidden',
  },
  itemIdle: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  itemSelected: {
    backgroundColor: '#172A2D',
    borderWidth: 1,
    borderColor: alpha(COLORS.primaryGreen, 0.42),
  },
  label: {
    fontFamily: FONTS.semibold,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0,
    lineHeight: 16,
    flexShrink: 1,
    textAlign: 'center',
    includeFontPadding: false,
  },
  indicator: {
    width: 3,
    height: 15,
    borderRadius: 2,
  },
  indicatorActive: {
    backgroundColor: COLORS.primaryGreen,
  },
  indicatorIdle: {
    backgroundColor: 'transparent',
  },
});
