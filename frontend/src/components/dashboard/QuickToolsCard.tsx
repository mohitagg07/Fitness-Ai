// VYRN — Quick Tools
//
// Secondary navigation for tools that do not have a primary tab. Kept as
// simple rows inside one surface so it does not read like four more dashboard cards.

import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { blurWebFocus } from '../../utils/blurWebFocus';
import { COLORS, alpha } from '../../theme/colors';
import { SPACING } from '../../theme/spacing';
import Text from '../ui/Text';
import SectionLabel from '../ui/SectionLabel';

const TOOLS: Array<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub: string;
  color: string;
  route: string;
}> = [
  { icon: 'analytics-outline', label: 'Decisions', sub: 'Past calls & outcomes', color: COLORS.strainGlow, route: '/(tabs)/decisions' },
  { icon: 'flask-outline', label: 'What If?', sub: 'Simulate a change', color: COLORS.recoveryMed, route: '/(tabs)/simulate' },
  { icon: 'body-outline', label: 'Vision Coach', sub: 'Recorded set analysis', color: COLORS.recoveryLow, route: '/(tabs)/formanalysis' },
  { icon: 'people-outline', label: 'Athlete Community', sub: 'Groups & challenges', color: COLORS.primaryGreen, route: '/(tabs)/challenges' },
];

function QuickToolsCard() {
  return (
    <View style={styles.wrap}>
      <SectionLabel label="MORE IN VYRN" />
      <View style={styles.panel}>
        {TOOLS.map((tool, index) => (
          <TouchableOpacity
            key={tool.route}
            onPress={() => { blurWebFocus(); router.push(tool.route as any); }}
            style={[styles.row, index < TOOLS.length - 1 && styles.rowDivider]}
            accessibilityRole="button"
            accessibilityLabel={`${tool.label}. ${tool.sub}`}
            activeOpacity={0.75}
          >
            <View style={[styles.iconWrap, { backgroundColor: alpha(tool.color, 0.14) }]}>
              <Ionicons name={tool.icon} size={18} color={tool.color} />
            </View>
            <View style={styles.copy}>
              <Text variant="caption" weight="bold" color={COLORS.text}>{tool.label}</Text>
              <Text variant="caption" color={COLORS.textMuted} style={styles.sub} numberOfLines={1}>{tool.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: SPACING.md },
  panel: { borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, overflow: 'hidden' },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 13, paddingVertical: 8 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: COLORS.border },
  copy: { flex: 1, gap: 2 },
  iconWrap: {
    width: 34, height: 34, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
  },
  sub: { fontSize: 12, lineHeight: 16 },
});

export default React.memo(QuickToolsCard);
