import { useWindowDimensions } from 'react-native';

export const SCREEN_BREAKPOINTS = {
  compact: 430,
  tablet: 720,
  desktop: 1080,
} as const;

/**
 * Shared layout metrics for responsive screen composition.
 * Feature state and business logic stay in their existing hooks/store;
 * screens only use this to choose composition and available content width.
 *
 * Compact mode accounts for both narrow logical widths and Android/iOS
 * accessibility text scaling. A 400 dp phone with enlarged system text can
 * need the same layout treatment as a 360 dp phone.
 */
export function useResponsiveLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const isCompact = width < SCREEN_BREAKPOINTS.compact || (width < SCREEN_BREAKPOINTS.tablet && fontScale > 1.15);
  const isTablet = width >= SCREEN_BREAKPOINTS.tablet;
  const isDesktop = width >= SCREEN_BREAKPOINTS.desktop;

  return {
    width,
    height,
    fontScale,
    isCompact,
    isTablet,
    isDesktop,
    columns: isDesktop ? 3 : isTablet ? 2 : 1,
    pageMaxWidth: isDesktop ? 1200 : isTablet ? 960 : 640,
    // Give small phones more usable content width; retain the larger
    // editorial gutter once the viewport has enough room.
    gutter: width < 360 ? 12 : width < 430 ? 16 : isTablet ? 24 : 18,
    sectionGap: isTablet ? 20 : isCompact ? 12 : 14,
  };
}
