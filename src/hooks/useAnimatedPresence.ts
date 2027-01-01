import { useEffect, useState } from 'react';

export type PresenceDataState = 'open' | 'closed';

/**
 * Keeps a dialog/popover mounted briefly after `isOpen` turns false so exit
 * slide/fade animations finish cleanly before unmounting.
 */
export function useAnimatedPresence(
  isOpen: boolean,
  exitDurationMs = 200
): { shouldRender: boolean; dataState: PresenceDataState } {
  const [shouldRender, setShouldRender] = useState(isOpen);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      return;
    }

    if (!shouldRender) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || exitDurationMs <= 0) {
      setShouldRender(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setShouldRender(false);
    }, exitDurationMs);

    return () => window.clearTimeout(timer);
  }, [isOpen, exitDurationMs, shouldRender]);

  return {
    shouldRender: isOpen || shouldRender,
    dataState: isOpen ? 'open' : 'closed',
  };
}
