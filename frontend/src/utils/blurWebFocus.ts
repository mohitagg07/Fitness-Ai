import { Platform } from 'react-native';

/**
 * React Native Web can hide an inactive screen from assistive technology
 * with aria-hidden while a browser button inside that screen still owns focus.
 * Blur only for explicit route/modal transitions; never steal focus during
 * ordinary text entry or keyboard navigation.
 */
export function blurWebFocus(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;

  const activeElement = document.activeElement;
  if (
    activeElement
    && activeElement !== document.body
    && typeof (activeElement as HTMLElement).blur === 'function'
  ) {
    (activeElement as HTMLElement).blur();
  }
}
