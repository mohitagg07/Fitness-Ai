import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { COLORS, alpha } from '../../theme/colors';
import PressableScale from './PressableScale';

export type SectionTabOption = {
  key: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
};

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
        return (
          <PressableScale
            key={option.key}
            style={[styles.item, selected && styles.itemSelected]}
            onPress={() => onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
          >
            {selected ? (
              <LinearGradient
                colors={[alpha(COLORS.actionGradientStart, 0.18), alpha(COLORS.actionGradientEnd, 0.13)]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFillObject}
              />
            ) : null}
            {option.icon ? (
              <Ionicons name={option.icon} size={14} color={selected ? COLORS.actionGradientStart : COLORS.textMuted} />
            ) : null}
            <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
              {option.label}
            </Text>
            {selected ? <View style={styles.activeDot} /> : null}
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { flexDirection: 'row', alignItems: 'center', gap: 5, padding: 5, borderRadius: 16, backgroundColor: COLORS.backgroundTop, borderWidth: 1, borderColor: COLORS.border },
  item: { flex: 1, minWidth: 0, minHeight: 43, borderRadius: 11, paddingHorizontal: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, overflow: 'hidden' },
  itemSelected: { borderWidth: 1, borderColor: alpha(COLORS.actionGradientStart, 0.34) },
  label: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.1, flexShrink: 1 },
  labelSelected: { color: COLORS.text },
  activeDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: COLORS.actionGradientEnd },
});
