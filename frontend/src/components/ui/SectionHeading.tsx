import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { COLORS } from '../../theme/colors';
import Text from './Text';

export interface SectionHeadingProps {
  title: string;
  detail?: string;
  style?: StyleProp<ViewStyle>;
}

/** Shared section heading that lets supporting detail wrap on narrow screens. */
export default function SectionHeading({ title, detail, style }: SectionHeadingProps) {
  return (
    <View style={[styles.row, style]}>
      <Text variant="h2" style={styles.title}>{title}</Text>
      {detail ? (
        <Text variant="caption" color={COLORS.textMuted} align="right" style={styles.detail}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: 10,
    rowGap: 4,
  },
  title: {
    flexShrink: 1,
  },
  detail: {
    flexShrink: 1,
    maxWidth: '48%',
  },
});
