// src/utils/pageFlip.ts
/**
 * Pure, framework-free 3D page-flip direction, swipe detection, and page navigation helpers
 * shared by Bhajan Reader, Sundarkand Reader, and Panchang Calendar.
 */

export type FlipDirection = 'next' | 'prev' | 'none';

export function getFlipDirection(previousIndex: number, nextIndex: number): FlipDirection {
  if (!Number.isFinite(previousIndex) || !Number.isFinite(nextIndex)) return 'none';
  if (nextIndex > previousIndex) return 'next';
  if (nextIndex < previousIndex) return 'prev';
  return 'none';
}

export function getFlipClassName(
  direction: FlipDirection,
  variant: 'book' | 'calendar' = 'book'
): string {
  if (direction === 'none') return '';
  if (variant === 'calendar') {
    return direction === 'next' ? 'cal-flip-next' : 'cal-flip-prev';
  }
  return direction === 'next' ? 'page-flip-next' : 'page-flip-prev';
}

/**
 * Classifies a horizontal touch gesture as a page flip left/right.
 * Ignores short taps and vertical/diagonal scrolls so normal scrolling is never hijacked.
 */
export function isHorizontalFlipSwipe(
  dx: number,
  dy: number,
  minDistance: number = 50
): 'next' | 'prev' | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.abs(dx) < minDistance) return null;
  if (Math.abs(dx) <= Math.abs(dy) * 1.35) return null;
  return dx < 0 ? 'next' : 'prev';
}

export function getAdjacentIndex(
  currentIndex: number,
  total: number,
  direction: 'next' | 'prev'
): number {
  if (!Number.isFinite(total) || total <= 0) return -1;
  if (currentIndex < 0 || currentIndex >= total) return 0;
  if (direction === 'next') {
    return Math.min(total - 1, currentIndex + 1);
  }
  return Math.max(0, currentIndex - 1);
}
