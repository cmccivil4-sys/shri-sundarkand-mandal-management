import {
  DEFAULT_BHAJAN_COLLECTION_COVER,
  applyBhajanOrder,
  isSafeCoverImageUrl,
  validateBhajanFile,
  type BhajanCategory,
  type BhajanCollectionCover,
  type BhajanCoverTheme,
  type BhajanDocument,
  type BhajanLanguage,
} from '../utils/bhajan';
import { DEFAULT_BHAJANS } from '../data/defaultBhajans';

export interface BhajanUploadInput {
  title: string;
  firstLine: string;
  language: BhajanLanguage;
  category: BhajanCategory;
  unicodeText?: string;
  file: File;
  coverImageUrl?: string;
  coverTheme?: BhajanCoverTheme;
}

export interface BhajanUpdateInput {
  title: string;
  firstLine: string;
  language: BhajanLanguage;
  category: BhajanCategory;
  unicodeText?: string;
  coverImageUrl?: string;
  coverTheme?: BhajanCoverTheme;
}

export interface BhajanCollectionAdapter {
  listDocuments(): Promise<{ items: BhajanDocument[]; backendConnected: boolean }>;
  uploadDocument(input: BhajanUploadInput): Promise<BhajanDocument>;
  updateDocument(id: string, input: BhajanUpdateInput): Promise<BhajanDocument>;
  deleteDocument(id: string): Promise<void>;
  toggleOfflineCache(id: string, enable: boolean): Promise<boolean>;
  getCollectionCover(): BhajanCollectionCover;
  saveCollectionCover(cover: BhajanCollectionCover): BhajanCollectionCover;
  resetCollectionCover(): BhajanCollectionCover;
  getFavoriteIds(): string[];
  saveFavoriteIds(ids: string[]): string[];
  getOrderIds(): string[];
  saveOrderIds(ids: string[]): string[];
}

const EDITS_STORAGE_KEY = 'bhajan_collection_edits_v1';
const COVER_STORAGE_KEY = 'bhajan_collection_cover_v1';
const CUSTOM_DOCS_STORAGE_KEY = 'bhajan_collection_custom_docs_v1';
const FAVORITES_STORAGE_KEY = 'bhajan_collection_favorites_v1';
const ORDER_STORAGE_KEY = 'bhajan_collection_order_v1';

type BhajanOverrideMap = Record<string, Partial<BhajanUpdateInput>>;

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota or private mode failures
  }
}

function sanitizeIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim() && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function sanitizeCoverImage(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  return isSafeCoverImageUrl(trimmed) ? trimmed : undefined;
}

function loadOverrides(): BhajanOverrideMap {
  const raw = readJsonStorage<unknown>(EDITS_STORAGE_KEY, {});
  return raw && typeof raw === 'object' ? (raw as BhajanOverrideMap) : {};
}

function loadCustomDocs(): BhajanDocument[] {
  const raw = readJsonStorage<unknown>(CUSTOM_DOCS_STORAGE_KEY, []);
  return Array.isArray(raw) ? (raw as BhajanDocument[]) : [];
}

/**
 * Isolated frontend-only adapter for Bhajan Collection.
 * Seeded with public-domain Marathi, Hindi, and Sanskrit devotional lyrics.
 * Edits, favorites, sequence order, and cover page preferences persist in browser storage until remote
 * backend storage is connected.
 */
let memoryOverrides: BhajanOverrideMap = loadOverrides();
let memoryCustomDocs: BhajanDocument[] = loadCustomDocs();
const offlinePreferences = new Set<string>(DEFAULT_BHAJANS.map((d) => d.id));

function applyOverride(doc: BhajanDocument): BhajanDocument {
  const patch = memoryOverrides[doc.id];
  if (!patch) return doc;
  return {
    ...doc,
    title: typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim() : doc.title,
    firstLine:
      typeof patch.firstLine === 'string' && patch.firstLine.trim()
        ? patch.firstLine.trim()
        : doc.firstLine,
    language: patch.language ?? doc.language,
    category: patch.category ?? doc.category,
    unicodeText:
      patch.unicodeText !== undefined ? patch.unicodeText.trim() || undefined : doc.unicodeText,
    coverImageUrl:
      'coverImageUrl' in patch ? sanitizeCoverImage(patch.coverImageUrl) : doc.coverImageUrl,
    coverTheme: 'coverTheme' in patch ? patch.coverTheme : doc.coverTheme,
  };
}

export const bhajanCollectionService: BhajanCollectionAdapter = {
  async listDocuments() {
    const merged = [...memoryCustomDocs, ...DEFAULT_BHAJANS].map((doc) => ({
      ...applyOverride(doc),
      offlineAvailable: offlinePreferences.has(doc.id),
    }));
    const savedOrder = sanitizeIdList(readJsonStorage<unknown>(ORDER_STORAGE_KEY, []));
    const ordered = applyBhajanOrder(merged, savedOrder);
    return {
      items: ordered,
      backendConnected: false,
    };
  },

  async uploadDocument(input: BhajanUploadInput) {
    if (!input.title.trim()) {
      throw new Error('भजन / दस्तऐवजाचे शीर्षक आवश्यक आहे.');
    }
    if (!input.firstLine.trim()) {
      throw new Error('शोधण्यासाठी पहिली ओळ आवश्यक आहे.');
    }
    const validation = validateBhajanFile(input.file);
    if (!validation.valid || !validation.fileType) {
      throw new Error(validation.error ?? 'अवैध फाइल निवडली आहे.');
    }

    const doc: BhajanDocument = {
      id: `bhajan-preview-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: input.title.trim(),
      firstLine: input.firstLine.trim(),
      language: input.language,
      category: input.category,
      fileType: validation.fileType,
      fileName: input.file.name,
      fileSizeBytes: input.file.size,
      uploadedAt: new Date().toISOString(),
      unicodeText: input.unicodeText?.trim() || undefined,
      offlineAvailable: false,
      coverImageUrl: sanitizeCoverImage(input.coverImageUrl),
      coverTheme: input.coverTheme,
    };
    memoryCustomDocs = [doc, ...memoryCustomDocs];
    writeJsonStorage(CUSTOM_DOCS_STORAGE_KEY, memoryCustomDocs);
    return doc;
  },

  async updateDocument(id: string, input: BhajanUpdateInput) {
    if (!input.title.trim()) {
      throw new Error('भजन / दस्तऐवजाचे शीर्षक आवश्यक आहे.');
    }
    if (!input.firstLine.trim()) {
      throw new Error('शोधण्यासाठी पहिली ओळ आवश्यक आहे.');
    }

    const baseDoc = [...memoryCustomDocs, ...DEFAULT_BHAJANS].find((d) => d.id === id);
    if (!baseDoc) {
      throw new Error('संपादित करण्यासाठी भजन सापडले नाही.');
    }

    const cleanPatch: BhajanUpdateInput = {
      title: input.title.trim(),
      firstLine: input.firstLine.trim(),
      language: input.language,
      category: input.category,
      unicodeText: input.unicodeText?.trim() || undefined,
      coverImageUrl: sanitizeCoverImage(input.coverImageUrl),
      coverTheme: input.coverTheme,
    };

    const customIdx = memoryCustomDocs.findIndex((d) => d.id === id);
    if (customIdx !== -1) {
      memoryCustomDocs[customIdx] = {
        ...memoryCustomDocs[customIdx],
        ...cleanPatch,
      };
      writeJsonStorage(CUSTOM_DOCS_STORAGE_KEY, memoryCustomDocs);
      return {
        ...memoryCustomDocs[customIdx],
        offlineAvailable: offlinePreferences.has(id),
      };
    }

    memoryOverrides = {
      ...memoryOverrides,
      [id]: cleanPatch,
    };
    writeJsonStorage(EDITS_STORAGE_KEY, memoryOverrides);
    return {
      ...applyOverride(baseDoc),
      offlineAvailable: offlinePreferences.has(id),
    };
  },

  async deleteDocument(id: string) {
    const idx = memoryCustomDocs.findIndex((doc) => doc.id === id);
    if (idx === -1) throw new Error('भजन दस्तऐवज आढळला नाही.');
    memoryCustomDocs = memoryCustomDocs.filter((doc) => doc.id !== id);
    writeJsonStorage(CUSTOM_DOCS_STORAGE_KEY, memoryCustomDocs);
    if (id in memoryOverrides) {
      const nextOverrides = { ...memoryOverrides };
      delete nextOverrides[id];
      memoryOverrides = nextOverrides;
      writeJsonStorage(EDITS_STORAGE_KEY, memoryOverrides);
    }
    const favs = sanitizeIdList(readJsonStorage<unknown>(FAVORITES_STORAGE_KEY, [])).filter((x) => x !== id);
    writeJsonStorage(FAVORITES_STORAGE_KEY, favs);
    const order = sanitizeIdList(readJsonStorage<unknown>(ORDER_STORAGE_KEY, [])).filter((x) => x !== id);
    writeJsonStorage(ORDER_STORAGE_KEY, order);
    offlinePreferences.delete(id);
  },

  async toggleOfflineCache(id: string, enable: boolean) {
    if (enable) offlinePreferences.add(id);
    else offlinePreferences.delete(id);
    return enable;
  },

  getCollectionCover(): BhajanCollectionCover {
    const raw = readJsonStorage<Partial<BhajanCollectionCover> | null>(COVER_STORAGE_KEY, null);
    if (!raw || typeof raw !== 'object') {
      return { ...DEFAULT_BHAJAN_COLLECTION_COVER };
    }
    return {
      title: raw.title?.trim() || DEFAULT_BHAJAN_COLLECTION_COVER.title,
      subtitle: raw.subtitle?.trim() || DEFAULT_BHAJAN_COLLECTION_COVER.subtitle,
      theme: raw.theme ?? DEFAULT_BHAJAN_COLLECTION_COVER.theme,
      imageUrl: sanitizeCoverImage(raw.imageUrl),
      updatedAt: raw.updatedAt,
    };
  },

  saveCollectionCover(cover: BhajanCollectionCover): BhajanCollectionCover {
    const saved: BhajanCollectionCover = {
      title: cover.title.trim() || DEFAULT_BHAJAN_COLLECTION_COVER.title,
      subtitle: cover.subtitle.trim() || DEFAULT_BHAJAN_COLLECTION_COVER.subtitle,
      theme: cover.theme,
      imageUrl: sanitizeCoverImage(cover.imageUrl),
      updatedAt: new Date().toISOString(),
    };
    writeJsonStorage(COVER_STORAGE_KEY, saved);
    return saved;
  },

  resetCollectionCover(): BhajanCollectionCover {
    const defaults: BhajanCollectionCover = { ...DEFAULT_BHAJAN_COLLECTION_COVER };
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(COVER_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
    return defaults;
  },

  getFavoriteIds(): string[] {
    return sanitizeIdList(readJsonStorage<unknown>(FAVORITES_STORAGE_KEY, []));
  },

  saveFavoriteIds(ids: string[]): string[] {
    const clean = sanitizeIdList(ids);
    writeJsonStorage(FAVORITES_STORAGE_KEY, clean);
    return clean;
  },

  getOrderIds(): string[] {
    return sanitizeIdList(readJsonStorage<unknown>(ORDER_STORAGE_KEY, []));
  },

  saveOrderIds(ids: string[]): string[] {
    const clean = sanitizeIdList(ids);
    writeJsonStorage(ORDER_STORAGE_KEY, clean);
    return clean;
  },
};
