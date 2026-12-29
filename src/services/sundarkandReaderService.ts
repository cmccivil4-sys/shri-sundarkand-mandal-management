import sundarkandText from '../data/sundarkand.json';
import {
  isSafeCoverImageUrl,
  type BhajanCoverTheme,
  type SundarkandBookmark,
  type SundarkandSourcePackage,
} from '../utils/bhajan';

export interface SundarkandReaderPreferences {
  fontSize: number;
  lastVerseId: string | null;
  bookmarks: SundarkandBookmark[];
  offlineReady: boolean;
}

export interface SundarkandCoverMeta {
  title: string;
  subtitle: string;
  theme: BhajanCoverTheme;
  imageUrl?: string;
  updatedAt?: string;
}

export interface SundarkandVerseOverride {
  text: string;
  meaning?: string;
}

export type SundarkandVerseOverrideMap = Record<string, SundarkandVerseOverride>;

export const DEFAULT_SUNDARKAND_COVER: SundarkandCoverMeta = {
  title: 'सुंदरकांड वाचक',
  subtitle: 'गोस्वामी तुलसीदास • एका वेळी एक दोहा',
  theme: 'cream',
};

export interface SundarkandReaderAdapter {
  loadApprovedSource(): Promise<{ source: SundarkandSourcePackage | null; backendConnected: boolean }>;
  loadPreferences(): SundarkandReaderPreferences;
  savePreferences(prefs: SundarkandReaderPreferences): void;
  loadCover(): SundarkandCoverMeta;
  saveCover(cover: SundarkandCoverMeta): SundarkandCoverMeta;
  resetCover(): SundarkandCoverMeta;
  loadVerseOverrides(): SundarkandVerseOverrideMap;
  saveVerseOverride(verseId: string, override: SundarkandVerseOverride): SundarkandVerseOverrideMap;
  clearVerseOverride(verseId: string): SundarkandVerseOverrideMap;
}

const PREFS_STORAGE_KEY = 'ssm_sundarkand_reader_prefs_v2';
const COVER_STORAGE_KEY = 'ssm_sundarkand_reader_cover_v1';
const VERSE_OVERRIDES_STORAGE_KEY = 'ssm_sundarkand_verse_overrides_v1';

const DEFAULT_PREFS: SundarkandReaderPreferences = {
  fontSize: 19,
  lastVerseId: null,
  bookmarks: [],
  offlineReady: false,
};

function sanitizeCoverImage(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  return isSafeCoverImageUrl(trimmed) ? trimmed : undefined;
}

/**
 * Isolated Sundarkand Reader adapter.
 * Stores UI reading preferences, cover page customization, and local verse edits
 * in localStorage — never authorization or role state.
 */
export const sundarkandReaderService: SundarkandReaderAdapter = {
  async loadApprovedSource() {
    const overrides = this.loadVerseOverrides();
    const verses = (sundarkandText.verses as SundarkandSourcePackage['verses']).map((v) => {
      const patch = overrides[v.id];
      if (!patch) return v;
      return {
        ...v,
        text: patch.text.trim() || v.text,
        meaning: patch.meaning !== undefined ? patch.meaning.trim() || undefined : v.meaning,
      };
    });

    return {
      source: {
        approvedByMandal: false,
        sourceTitle: sundarkandText.title,
        version: 'offline-original-text-1',
        updatedAt: '2026-12-29',
        verses,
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

  loadCover() {
    if (typeof window === 'undefined') return { ...DEFAULT_SUNDARKAND_COVER };
    try {
      const raw = window.localStorage.getItem(COVER_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SUNDARKAND_COVER };
      const parsed = JSON.parse(raw) as Partial<SundarkandCoverMeta>;
      return {
        title: parsed.title?.trim() || DEFAULT_SUNDARKAND_COVER.title,
        subtitle: parsed.subtitle?.trim() || DEFAULT_SUNDARKAND_COVER.subtitle,
        theme: parsed.theme ?? DEFAULT_SUNDARKAND_COVER.theme,
        imageUrl: sanitizeCoverImage(parsed.imageUrl),
        updatedAt: parsed.updatedAt,
      };
    } catch {
      return { ...DEFAULT_SUNDARKAND_COVER };
    }
  },

  saveCover(cover: SundarkandCoverMeta) {
    const saved: SundarkandCoverMeta = {
      title: cover.title.trim() || DEFAULT_SUNDARKAND_COVER.title,
      subtitle: cover.subtitle.trim() || DEFAULT_SUNDARKAND_COVER.subtitle,
      theme: cover.theme,
      imageUrl: sanitizeCoverImage(cover.imageUrl),
      updatedAt: new Date().toISOString(),
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(COVER_STORAGE_KEY, JSON.stringify(saved));
      } catch {
        // Ignore storage quota errors
      }
    }
    return saved;
  },

  resetCover() {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(COVER_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
    return { ...DEFAULT_SUNDARKAND_COVER };
  },

  loadVerseOverrides() {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(VERSE_OVERRIDES_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as SundarkandVerseOverrideMap) : {};
    } catch {
      return {};
    }
  },

  saveVerseOverride(verseId: string, override: SundarkandVerseOverride) {
    const current = this.loadVerseOverrides();
    const next: SundarkandVerseOverrideMap = {
      ...current,
      [verseId]: {
        text: override.text.trim(),
        meaning: override.meaning?.trim() || undefined,
      },
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(VERSE_OVERRIDES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
    return next;
  },

  clearVerseOverride(verseId: string) {
    const current = this.loadVerseOverrides();
    const next = { ...current };
    delete next[verseId];
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(VERSE_OVERRIDES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
    return next;
  },
};
