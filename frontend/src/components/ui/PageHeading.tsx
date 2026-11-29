import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

import { COLORS } from '../../theme/colors';
import Text from './Text';

export interface PageHeadingProps {
  eyebrow: string;
  title: string;
  description?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Canonical screen introduction. Keeps page titles editorial and consistent
 * while allowing each screen to own its subject and supporting description.
 */
export default function PageHeading({ eyebrow, title, description, style }: PageHeadingProps) {
  return (
    <View className="gap-1" style={style}>
      <Text variant="eyebrow" color={COLORS.primaryGreen} style={styles.eyebrow}>
        {eyebrow}
      </Text>
      <Text variant="hero" style={styles.title}>
        {title}
      </Text>
      {description ? (
        <Text variant="small" color={COLORS.textSecondary} style={styles.description}>
          {description}
        </Text>
      ) : null}
    </View>
  );
}

const styles = {
  eyebrow: { textTransform: 'uppercase' as const, letterSpacing: 1.6 },
  title: { fontSize: 30, lineHeight: 36, letterSpacing: -0.7 },
  description: { lineHeight: 19, maxWidth: 360 },
};
