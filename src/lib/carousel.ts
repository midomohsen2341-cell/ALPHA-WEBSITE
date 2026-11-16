/**
 * Keyboard and pointer maths for the hero carousel and the product tabs.
 * Pure functions, so the direction rules (which flip in Arabic) are unit-tested
 * instead of being checked by hand in two locales.
 */

/**
 * Moves an index by one step and wraps around.
 * `direction` is a logical step: 1 = next, -1 = previous.
 */
export function nextIndex(current: number, direction: 1 | -1, total: number): number {
  if (total <= 0) return 0
  return (current + direction + total) % total
}

/** Swipe distance (px) before a drag counts as a slide change. */
export const SWIPE_THRESHOLD = 40

/**
 * Which slide a horizontal drag should move to.
 *
 * The gesture follows the content: the next slide is the one that comes from the
 * reading direction, so in English a leftward drag advances and in Arabic a
 * rightward drag advances.
 */
export function swipeDirection(deltaX: number, isRtl: boolean, threshold = SWIPE_THRESHOLD): 1 | -1 | 0 {
  if (Math.abs(deltaX) < threshold) return 0
  const towardsNext = isRtl ? deltaX > 0 : deltaX < 0
  return towardsNext ? 1 : -1
}

/**
 * Target tab for a keyboard event in a `role="tablist"`, or null when the key is
 * not one this widget handles. Arrow keys follow the visual order, which is
 * mirrored in a right-to-left document.
 */
export function tabIndexForKey(key: string, current: number, total: number, isRtl: boolean): number | null {
  if (total <= 0) return null
  switch (key) {
    case 'ArrowRight':
      return nextIndex(current, isRtl ? -1 : 1, total)
    case 'ArrowLeft':
      return nextIndex(current, isRtl ? 1 : -1, total)
    case 'Home':
      return 0
    case 'End':
      return total - 1
    default:
      return null
  }
}
