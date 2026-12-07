/**
 * Subtle tactile haptic feedback helper using the Web Vibration API.
 * Gracefully no-ops on unsupported platforms (e.g., iOS Safari or desktop browsers).
 */
export function triggerHaptic(pattern: number | number[] = 15): boolean {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      return navigator.vibrate(pattern);
    }
  } catch {
    // Ignore vibration errors in restricted contexts
  }
  return false;
}

/**
 * Celebratory double-pulse haptic feedback when hitting a new Personal Record (PR).
 */
export function triggerPrHaptic(): boolean {
  return triggerHaptic([15, 45, 25]);
}
