import sundarkandText from '../data/sundarkand.json';
import type { SundarkandBookmark, SundarkandSourcePackage } from '../utils/bhajan';

export interface SundarkandReaderPreferences {
  fontSize: number;
  lastVerseId: string | null;
  bookmarks: SundarkandBookmark[];
  offlineReady: boolean;
}

export interface SundarkandReaderAdapter {
  loadApprovedSource(): Promise<{ source: SundarkandSourcePackage | null; backendConnected: boolean }>;
  loadPreferences(): SundarkandReaderPreferences;
  savePreferences(prefs: SundarkandReaderPreferences): void;
}

const PREFS_STORAGE_KEY = 'ssm_sundarkand_reader_prefs_v2';

const DEFAULT_PREFS: SundarkandReaderPreferences = {
  fontSize: 19,
  lastVerseId: null,
  bookmarks: [],
  offlineReady: false,
};

/**
 * Isolated Sundarkand Reader adapter.
 * Strictly stores ONLY UI reading preferences (font size, bookmarks, last position)
 * in localStorage — never authorization or role state.
 * Scripture verses must ONLY come from a Mandal-approved backend/source package.
 */
export const sundarkandReaderService: SundarkandReaderAdapter = {
  async loadApprovedSource() {
    return {
      source: {
        approvedByMandal: false,
        sourceTitle: sundarkandText.title,
        version: 'offline-original-text-1',
        updatedAt: '2026-12-29',
        verses: sundarkandText.verses as SundarkandSourcePackage['verses'],
      },
      backendConnected: false,
    };
  },

  loadPreferences() {
    if (typeof window === 'undefined') return DEFAULT_PREFS;
    try {
      const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return DEFAULT_PREFS;
      const parsed = JSON.parse(raw) as Partial<SundarkandReaderPreferences>;
      return {
        fontSize: typeof parsed.fontSize === 'number' ? parsed.fontSize : DEFAULT_PREFS.fontSize,
        lastVerseId: typeof parsed.lastVerseId === 'string' ? parsed.lastVerseId : null,
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        offlineReady: Boolean(parsed.offlineReady),
      };
    } catch {
      return DEFAULT_PREFS;
    }
  },

  savePreferences(prefs: SundarkandReaderPreferences) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors for UI preferences.
    }
  },
};
