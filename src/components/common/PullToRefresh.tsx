import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  LIVE_REFRESH_EVENT,
  PULL_TRIGGER_THRESHOLD,
  computePullDistance,
  getPullRefreshProgress,
  getPullRefreshStrings,
  shouldIgnorePullStart,
  shouldTriggerPullRefresh,
} from '../../utils/pullToRefresh';

interface PullToRefreshProps {
  onRefresh: () => Promise<{ online: boolean; syncedCount?: number }>;
  className?: string;
  children: React.ReactNode;
}

type RefreshPhase = 'idle' | 'pulling' | 'ready' | 'refreshing' | 'done_online' | 'done_offline';

function inspectTarget(target: EventTarget | null, container: HTMLElement | null) {
  const el = target instanceof HTMLElement ? target : null;
  const isFormControl = Boolean(
    el && el.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')
  );
  const insideDialog = Boolean(el && el.closest('[role="dialog"], dialog'));
  const insideNoPullZone = Boolean(
    el && el.closest('[data-no-pull-refresh], [draggable="true"]')
  );

  let hasScrolledParent = false;
  let cursor: HTMLElement | null = el;
  while (cursor && cursor !== container && cursor !== document.body) {
    if (cursor.scrollTop > 1) {
      const style = window.getComputedStyle(cursor);
      if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
        hasScrolledParent = true;
        break;
      }
    }
    cursor = cursor.parentElement;
  }

  return {
    isFormControl,
    insideDialog,
    insideNoPullZone,
    hasScrolledParent,
    containerScrollTop: container ? container.scrollTop : 0,
    windowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
  };
}

export const PullToRefresh: React.FC<PullToRefreshProps> = ({
  onRefresh,
  className = '',
  children,
}) => {
  const { language } = useLanguage();
  const strings = getPullRefreshStrings(language);
  const containerRef = useRef<HTMLElement | null>(null);
  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const activePullRef = useRef(false);
  const crossedThresholdRef = useRef(false);
  const isRefreshingRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);

  const [pullDistance, setPullDistance] = useState(0);
  const [phase, setPhase] = useState<RefreshPhase>('idle');

  const clearHideTimer = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const runRefresh = useCallback(async () => {
    if (isRefreshingRef.current) return;
    clearHideTimer();
    isRefreshingRef.current = true;
    setPhase('refreshing');
    setPullDistance(56);

    try {
      const result = await onRefresh();
      setPhase(result.online ? 'done_online' : 'done_offline');
    } catch {
      setPhase('done_offline');
    } finally {
      hideTimerRef.current = window.setTimeout(() => {
        setPhase('idle');
        setPullDistance(0);
        isRefreshingRef.current = false;
      }, 1100);
    }
  }, [onRefresh]);

  // Allow Header refresh button (or any component) to trigger the exact same live refresh flow
  useEffect(() => {
    const handler = () => {
      void runRefresh();
    };
    window.addEventListener(LIVE_REFRESH_EVENT, handler);
    return () => {
      window.removeEventListener(LIVE_REFRESH_EVENT, handler);
      clearHideTimer();
    };
  }, [runRefresh]);

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (isRefreshingRef.current || e.touches.length !== 1) return;
    const info = inspectTarget(e.target, containerRef.current);
    if (shouldIgnorePullStart(info)) {
      startYRef.current = null;
      activePullRef.current = false;
      return;
    }
    startYRef.current = e.touches[0].clientY;
    startXRef.current = e.touches[0].clientX;
    activePullRef.current = false;
    crossedThresholdRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    if (isRefreshingRef.current || startYRef.current === null || startXRef.current === null) return;
    if (e.touches.length !== 1) return;

    const currentY = e.touches[0].clientY;
    const currentX = e.touches[0].clientX;
    const deltaY = currentY - startYRef.current;
    const deltaX = currentX - startXRef.current;

    // Cancel if user is swiping horizontally or scrolling down
    if (!activePullRef.current) {
      if (deltaY <= 6) return;
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        startYRef.current = null;
        return;
      }
      const containerScrollTop = containerRef.current ? containerRef.current.scrollTop : 0;
      if (containerScrollTop > 1 || window.scrollY > 1) {
        startYRef.current = null;
        return;
      }
      activePullRef.current = true;
    }

    const damped = computePullDistance(deltaY);
    const ready = shouldTriggerPullRefresh(damped, PULL_TRIGGER_THRESHOLD);
    setPullDistance(damped);
    setPhase(ready ? 'ready' : 'pulling');

    if (ready && !crossedThresholdRef.current) {
      crossedThresholdRef.current = true;
      try {
        navigator.vibrate?.(15);
      } catch {
        // Ignore unsupported vibration API
      }
    } else if (!ready) {
      crossedThresholdRef.current = false;
    }
  };

  const handleTouchEnd = () => {
    if (!activePullRef.current) {
      startYRef.current = null;
      startXRef.current = null;
      return;
    }
    const shouldRefresh = shouldTriggerPullRefresh(pullDistance, PULL_TRIGGER_THRESHOLD);
    startYRef.current = null;
    startXRef.current = null;
    activePullRef.current = false;
    crossedThresholdRef.current = false;

    if (shouldRefresh) {
      void runRefresh();
    } else {
      setPhase('idle');
      setPullDistance(0);
    }
  };

  const progress = getPullRefreshProgress(pullDistance, PULL_TRIGGER_THRESHOLD);
  const showIndicator = phase !== 'idle' || pullDistance > 4;
  const indicatorHeight = phase === 'idle' ? 0 : Math.min(64, Math.max(40, pullDistance));

  const statusText =
    phase === 'ready'
      ? strings.releaseHint
      : phase === 'refreshing'
        ? strings.refreshing
        : phase === 'done_online'
          ? strings.doneOnline
          : phase === 'done_offline'
            ? strings.doneOffline
            : strings.pullHint;

  const badgeTone =
    phase === 'done_online'
      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
      : phase === 'done_offline'
        ? 'border-amber-300 bg-amber-50 text-amber-950'
        : phase === 'ready' || phase === 'refreshing'
          ? 'border-gold bg-[#FFF8E6] text-maroon shadow-md'
          : 'border-gold-light/80 bg-[#FFFDF8] text-[#5E4431] shadow-sm';

  return (
    <main
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className={`overscroll-y-contain ${className}`}
    >
      {/* Pull-to-refresh indicator bar */}
      <div
        aria-live="polite"
        data-no-translate
        data-testid="pull-to-refresh-indicator"
        style={{
          height: showIndicator ? `${indicatorHeight}px` : '0px',
          opacity: showIndicator ? (phase === 'pulling' ? Math.max(0.35, progress) : 1) : 0,
          transition:
            phase === 'pulling' || phase === 'ready'
              ? 'none'
              : 'height 220ms ease, opacity 200ms ease',
        }}
        className="pointer-events-none flex w-full items-center justify-center overflow-hidden"
      >
        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${badgeTone}`}
        >
          {phase === 'refreshing' ? (
            <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-maroon" aria-hidden="true" />
          ) : phase === 'done_online' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : phase === 'done_offline' ? (
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          ) : (
            <ArrowDown
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-maroon transition-transform duration-150"
              style={{ transform: `rotate(${phase === 'ready' ? 180 : Math.round(progress * 180)}deg)` }}
            />
          )}
          <span>{statusText}</span>
        </div>
      </div>

      {/* Subtle elastic push while pulling */}
      <div
        style={{
          transform:
            phase === 'pulling' || phase === 'ready'
              ? `translate3d(0, ${Math.min(28, Math.round(pullDistance * 0.25))}px, 0)`
              : 'translate3d(0, 0, 0)',
          transition: phase === 'pulling' || phase === 'ready' ? 'none' : 'transform 220ms ease',
        }}
      >
        {children}
      </div>
    </main>
  );
};
