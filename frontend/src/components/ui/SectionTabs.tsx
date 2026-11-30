import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import PressableScale from './PressableScale';

export type SectionTabOption = {
  key: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
};

/**
 * A persistent, high-contrast segmented control shared by Train and Nutrition.
 * Inactive options intentionally retain a visible surface, icon and label;
 * selection is communicated by a stronger tint and underline, not by making
 * the other choices disappear into the background.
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
        const contentColor = selected ? COLORS.primaryGreen : '#D7E0E4';

        return (
          <PressableScale
            key={option.key}
            style={[styles.item, selected ? styles.itemSelected : styles.itemIdle]}
            onPress={() => onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
          >
            {selected ? (
              <LinearGradient
                colors={[alpha(COLORS.actionGradientStart, 0.18), alpha(COLORS.actionGradientEnd, 0.12)]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFillObject}
                pointerEvents="none"
              />
            ) : null}
            {option.icon ? (
              <Ionicons name={option.icon} size={17} color={contentColor} />
            ) : null}
            <Text
              style={[styles.label, { color: contentColor }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.88}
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
    gap: 7,
    padding: 6,
    borderRadius: 17,
    backgroundColor: '#0A1418',
    borderWidth: 1,
    borderColor: '#2A4248',
  },
  item: {
    flex: 1,
    minWidth: 0,
    minHeight: 57,
    borderRadius: 12,
    paddingHorizontal: 5,
    paddingTop: 7,
    paddingBottom: 5,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    overflow: 'hidden',
  },
  itemIdle: {
    backgroundColor: '#142228',
    borderWidth: 1,
    borderColor: '#30474D',
  },
  itemSelected: {
    backgroundColor: '#172A2D',
    borderWidth: 1,
    borderColor: alpha(COLORS.primaryGreen, 0.52),
  },
  label: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.05,
    lineHeight: 15,
    flexShrink: 0,
    textAlign: 'center',
    includeFontPadding: false,
  },
  indicator: {
    width: 18,
    height: 2,
    borderRadius: 2,
    marginTop: 1,
  },
  indicatorActive: {
    backgroundColor: COLORS.primaryGreen,
  },
  indicatorIdle: {
    backgroundColor: 'transparent',
  },
});
