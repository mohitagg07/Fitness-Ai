import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

import { COLORS } from '../../theme/colors';
import Text from './Text';

export interface SectionHeadingProps {
  title: string;
  detail?: string;
  style?: StyleProp<ViewStyle>;
}

/** Shared section heading for page-level content groups. */
export default function SectionHeading({ title, detail, style }: SectionHeadingProps) {
  return (
    <View className="flex-row items-baseline justify-between gap-2" style={style}>
      <Text variant="h2">{title}</Text>
      {detail ? (
        <Text variant="caption" color={COLORS.textMuted} align="right">
          {detail}
        </Text>
      ) : null}
    </View>
  );
}
