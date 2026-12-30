// src/utils/pullToRefresh.ts
/**
 * Pure, framework-free pull-to-refresh gesture math, guard rules,
 * and shared live-feed refresh event helpers.
 */

export const PULL_TRIGGER_THRESHOLD = 72;
export const MAX_PULL_DISTANCE = 112;
export const PULL_DAMPING_FACTOR = 0.52;
export const LIVE_REFRESH_EVENT = 'mandal:live-refresh-requested';

export interface PullOptions {
  damping?: number;
  maxDistance?: number;
}

/**
 * Computes damped pull distance (px) from raw vertical touch drag delta.
 * Upward or zero drags always return 0; downward pulls ease smoothly up to maxDistance.
 */
export function computePullDistance(rawDeltaY: number, options?: PullOptions): number {
  if (!Number.isFinite(rawDeltaY) || rawDeltaY <= 0) return 0;
  const damping = options?.damping ?? PULL_DAMPING_FACTOR;
  const maxDistance = options?.maxDistance ?? MAX_PULL_DISTANCE;
  const damped = rawDeltaY * damping;
  return Math.min(maxDistance, Math.round(damped * 10) / 10);
}

/** Returns true once pull distance reaches or exceeds the refresh trigger threshold. */
export function shouldTriggerPullRefresh(
  distance: number,
  threshold: number = PULL_TRIGGER_THRESHOLD
): boolean {
  return Number.isFinite(distance) && distance >= threshold;
}

/** Normalized progress value in [0, 1] for indicator rotation and opacity. */
export function getPullRefreshProgress(
  distance: number,
  threshold: number = PULL_TRIGGER_THRESHOLD
): number {
  if (!Number.isFinite(distance) || distance <= 0 || threshold <= 0) return 0;
  return Math.min(1, Math.round((distance / threshold) * 100) / 100);
}

export interface PullTargetInfo {
  isFormControl: boolean;
  insideDialog: boolean;
  insideNoPullZone: boolean;
  hasScrolledParent: boolean;
  containerScrollTop: number;
  windowScrollY: number;
}

/**
 * Prevents pull-to-refresh from hijacking scrolling inside nested containers,
 * text inputs, modal dialogs, or custom drag-and-drop areas.
 */
export function shouldIgnorePullStart(info: PullTargetInfo): boolean {
  if (info.isFormControl) return true;
  if (info.insideDialog) return true;
  if (info.insideNoPullZone) return true;
  if (info.hasScrolledParent) return true;
  if (info.containerScrollTop > 1) return true;
  if (info.windowScrollY > 1) return true;
  return false;
}

export function emitLiveRefreshRequested(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(LIVE_REFRESH_EVENT));
    }
  } catch {
    // Ignore non-browser environments
  }
}

export function getPullRefreshStrings(lang: 'mr' | 'hi' | 'en') {
  if (lang === 'en') {
    return {
      pullHint: 'Pull down to refresh live feed',
      releaseHint: 'Release to refresh',
      refreshing: 'Refreshing live feed…',
      doneOnline: 'Live feed updated',
      doneOffline: 'Offline — showing saved data',
      headerAria: 'Refresh live feed',
      headerLabel: 'Refresh',
    };
  }
  if (lang === 'hi') {
    return {
      pullHint: 'लाइव फ़ीड ताज़ा करने के लिए नीचे खींचें',
      releaseHint: 'ताज़ा करने के लिए छोड़ें',
      refreshing: 'लाइव फ़ीड ताज़ा हो रहा है…',
      doneOnline: 'लाइव फ़ीड अपडेट हो गया',
      doneOffline: 'ऑफ़लाइन — सहेजा गया डेटा दिख रहा है',
      headerAria: 'लाइव फ़ीड ताज़ा करें',
      headerLabel: 'ताज़ा करें',
    };
  }
  return {
    pullHint: 'ताजी माहिती पाहण्यासाठी खाली ओढा',
    releaseHint: 'ताजे करण्यासाठी सोडा',
    refreshing: 'लाइव्ह माहिती ताजी होत आहे…',
    doneOnline: 'माहिती अद्ययावत झाली!',
    doneOffline: 'ऑफलाइन — जतन केलेली माहिती दाखवत आहे',
    headerAria: 'लाइव्ह माहिती ताजी करा',
    headerLabel: 'रिफ्रेश',
  };
}
