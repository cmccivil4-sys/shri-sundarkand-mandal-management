import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';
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

export interface BhajanViewAccess {
  url: string;
  mimeType: string;
  fileName: string;
}

export interface BhajanCollectionAdapter {
  listDocuments(): Promise<{ items: BhajanDocument[]; backendConnected: boolean }>;
  uploadDocument(input: BhajanUploadInput): Promise<BhajanDocument>;
  updateDocument(id: string, input: BhajanUpdateInput): Promise<BhajanDocument>;
  deleteDocument(id: string): Promise<void>;
  getViewUrl(id: string): Promise<BhajanViewAccess>;
  getDownloadUrl(id: string): Promise<string>;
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
const BHAJAN_BUCKET = 'bhajan-library';

type BhajanOverrideMap = Record<string, Partial<BhajanUpdateInput>>;
type RemoteLibraryRow = {
  id: string;
  title: string;
  language: string;
  first_line: string | null;
  category: string | null;
  mime_type: string;
  file_size_bytes: number | string;
  file_name: string | null;
  unicode_text: string | null;
  is_published: boolean;
  sort_order?: number;
  created_at: string;
};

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
    // Ignore storage quota or private mode failures.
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

function client() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase;
}

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await client().functions.invoke('bhajan-library', { body });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

function isRemoteDocumentId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

function toRemoteDocument(row: RemoteLibraryRow): BhajanDocument {
  const fileName = row.file_name || row.title;
  const fileType = row.mime_type === 'application/pdf'
    ? 'PDF'
    : row.mime_type === 'application/msword' ? 'DOC' : 'DOCX';
  const languages: BhajanLanguage[] = ['मराठी', 'हिंदी', 'संस्कृत', 'इतर'];
  const categories: BhajanCategory[] = ['भजन', 'आरती', 'स्तोत्र', 'चालिसा', 'कविता / अभंग', 'सुंदरकांड संदर्भ'];
  return {
    id: row.id,
    title: row.title,
    firstLine: row.first_line ?? '',
    language: languages.includes(row.language as BhajanLanguage) ? row.language as BhajanLanguage : 'इतर',
    category: categories.includes(row.category as BhajanCategory) ? row.category as BhajanCategory : 'भजन',
    fileType,
    fileName,
    fileSizeBytes: Number(row.file_size_bytes),
    uploadedAt: row.created_at,
    unicodeText: row.unicode_text?.trim() || undefined,
    offlineAvailable: false,
    isBuiltIn: false,
    isRemote: true,
    isPublished: row.is_published,
  };
}

function expectedMimeType(fileType: 'PDF' | 'DOC' | 'DOCX'): string {
  if (fileType === 'PDF') return 'application/pdf';
  if (fileType === 'DOC') return 'application/msword';
  return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
}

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

let memoryOverrides: BhajanOverrideMap = loadOverrides();
let memoryCustomDocs: BhajanDocument[] = loadCustomDocs();
const offlinePreferences = new Set<string>(DEFAULT_BHAJANS.map((d) => d.id));

function cleanupLocalMetadata(id: string) {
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
}

export const bhajanCollectionService: BhajanCollectionAdapter = {
  async listDocuments() {
    let remoteDocs: BhajanDocument[] = [];
    let backendConnected = false;
    try {
      const result = await invoke<{ items: RemoteLibraryRow[] }>({ action: 'list' });
      remoteDocs = (result.items ?? []).map(toRemoteDocument);
      backendConnected = true;
    } catch {
      // Preserve bundled and locally cached text if the cloud function is not yet deployed.
    }

    const merged = [...remoteDocs, ...memoryCustomDocs, ...DEFAULT_BHAJANS].map((doc) => ({
      ...applyOverride(doc),
      offlineAvailable: doc.isRemote ? false : offlinePreferences.has(doc.id),
    }));
    const savedOrder = sanitizeIdList(readJsonStorage<unknown>(ORDER_STORAGE_KEY, []));
    return {
      items: applyBhajanOrder(merged, savedOrder),
      backendConnected,
    };
  },

  async uploadDocument(input: BhajanUploadInput) {
    if (!input.title.trim()) throw new Error('भजन / दस्तऐवजाचे शीर्षक आवश्यक आहे.');
    if (!input.firstLine.trim()) throw new Error('शोधण्यासाठी पहिली ओळ आवश्यक आहे.');

    const validation = validateBhajanFile(input.file);
    if (!validation.valid || !validation.fileType) {
      throw new Error(validation.error ?? 'अवैध फाइल निवडली आहे.');
    }
    const mimeType = expectedMimeType(validation.fileType);
    if (input.file.type && input.file.type !== mimeType) {
      throw new Error('फाइलचे नाव आणि MIME प्रकार जुळत नाहीत.');
    }

    const { role } = await getActiveMandalContext();
    if (role !== 'admin' && role !== 'sub_admin') {
      throw new Error('फक्त Admin / Co-Admin दस्तऐवज अपलोड करू शकतात.');
    }

    const session = await invoke<{
      upload_session_id: string;
      bucket: string;
      storage_path: string;
      upload_token: string;
    }>({
      action: 'upload_session',
      fileName: input.file.name,
      mimeType,
      fileSize: input.file.size,
      title: input.title.trim(),
    });

    const { error: uploadError } = await client().storage
      .from(session.bucket || BHAJAN_BUCKET)
      .uploadToSignedUrl(session.storage_path, session.upload_token, input.file, { contentType: mimeType });
    if (uploadError) throw uploadError;

    const result = await invoke<{ item: RemoteLibraryRow }>({
      action: 'finalize_upload',
      uploadSessionId: session.upload_session_id,
      title: input.title.trim(),
      firstLine: input.firstLine.trim(),
      language: input.language,
      category: input.category,
      unicodeText: input.unicodeText?.trim() || null,
      isPublished: true,
    });

    const doc = toRemoteDocument(result.item);
    memoryOverrides = {
      ...memoryOverrides,
      [doc.id]: {
        coverImageUrl: input.coverImageUrl ?? '',
        coverTheme: input.coverTheme,
      },
    };
    writeJsonStorage(EDITS_STORAGE_KEY, memoryOverrides);
    return applyOverride(doc);
  },

  async updateDocument(id: string, input: BhajanUpdateInput) {
    if (!input.title.trim()) throw new Error('भजन / दस्तऐवजाचे शीर्षक आवश्यक आहे.');
    if (!input.firstLine.trim()) throw new Error('शोधण्यासाठी पहिली ओळ आवश्यक आहे.');

    const cleanPatch: BhajanUpdateInput = {
      title: input.title.trim(),
      firstLine: input.firstLine.trim(),
      language: input.language,
      category: input.category,
      unicodeText: input.unicodeText?.trim() || undefined,
      coverImageUrl: sanitizeCoverImage(input.coverImageUrl),
      coverTheme: input.coverTheme,
    };

    if (isRemoteDocumentId(id)) {
      const result = await invoke<{ item: RemoteLibraryRow }>({
        action: 'update',
        itemId: id,
        title: cleanPatch.title,
        firstLine: cleanPatch.firstLine,
        language: cleanPatch.language,
        category: cleanPatch.category,
        unicodeText: cleanPatch.unicodeText ?? null,
      });
      memoryOverrides = {
        ...memoryOverrides,
        [id]: {
          coverImageUrl: input.coverImageUrl ?? '',
          coverTheme: input.coverTheme,
        },
      };
      writeJsonStorage(EDITS_STORAGE_KEY, memoryOverrides);
      return applyOverride(toRemoteDocument(result.item));
    }

    const baseDoc = [...memoryCustomDocs, ...DEFAULT_BHAJANS].find((d) => d.id === id);
    if (!baseDoc) throw new Error('संपादित करण्यासाठी भजन सापडले नाही.');

    const customIdx = memoryCustomDocs.findIndex((d) => d.id === id);
    if (customIdx !== -1) {
      memoryCustomDocs[customIdx] = { ...memoryCustomDocs[customIdx], ...cleanPatch };
      writeJsonStorage(CUSTOM_DOCS_STORAGE_KEY, memoryCustomDocs);
      return {
        ...memoryCustomDocs[customIdx],
        offlineAvailable: offlinePreferences.has(id),
      };
    }

    memoryOverrides = { ...memoryOverrides, [id]: cleanPatch };
    writeJsonStorage(EDITS_STORAGE_KEY, memoryOverrides);
    return { ...applyOverride(baseDoc), offlineAvailable: offlinePreferences.has(id) };
  },

  async deleteDocument(id: string) {
    if (isRemoteDocumentId(id)) {
      await invoke<{ success: boolean }>({ action: 'delete', itemId: id });
    } else {
      const idx = memoryCustomDocs.findIndex((doc) => doc.id === id);
      if (idx === -1) throw new Error('भजन दस्तऐवज आढळला नाही.');
      memoryCustomDocs = memoryCustomDocs.filter((doc) => doc.id !== id);
      writeJsonStorage(CUSTOM_DOCS_STORAGE_KEY, memoryCustomDocs);
    }
    cleanupLocalMetadata(id);
  },

  async getViewUrl(id: string): Promise<BhajanViewAccess> {
    if (!isRemoteDocumentId(id)) throw new Error('हा दस्तऐवज सुरक्षित cloud viewer साठी उपलब्ध नाही.');
    const result = await invoke<{ view_url: string; mime_type: string; file_name: string }>({
      action: 'view',
      itemId: id,
    });
    if (!result.view_url) throw new Error('वाचन लिंक मिळाली नाही.');
    return { url: result.view_url, mimeType: result.mime_type, fileName: result.file_name };
  },

  async getDownloadUrl(id: string): Promise<string> {
    if (!isRemoteDocumentId(id)) throw new Error('हा दस्तऐवज डाउनलोडसाठी उपलब्ध नाही.');
    const result = await invoke<{ download_url: string }>({ action: 'download', itemId: id });
    if (!result.download_url) throw new Error('डाउनलोड लिंक मिळाली नाही.');
    return result.download_url;
  },

  async toggleOfflineCache(id: string, enable: boolean) {
    if (isRemoteDocumentId(id)) {
      offlinePreferences.delete(id);
      return false;
    }
    if (enable) offlinePreferences.add(id);
    else offlinePreferences.delete(id);
    return enable;
  },

  getCollectionCover(): BhajanCollectionCover {
    const raw = readJsonStorage<Partial<BhajanCollectionCover> | null>(COVER_STORAGE_KEY, null);
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_BHAJAN_COLLECTION_COVER };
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
      // Ignore storage failures.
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
