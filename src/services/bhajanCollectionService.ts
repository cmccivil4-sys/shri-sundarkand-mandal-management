import {
  validateBhajanFile,
  type BhajanCategory,
  type BhajanDocument,
  type BhajanLanguage,
} from '../utils/bhajan';

export interface BhajanUploadInput {
  title: string;
  firstLine: string;
  language: BhajanLanguage;
  category: BhajanCategory;
  unicodeText?: string;
  file: File;
}

export interface BhajanCollectionAdapter {
  listDocuments(): Promise<{ items: BhajanDocument[]; backendConnected: boolean }>;
  uploadDocument(input: BhajanUploadInput): Promise<BhajanDocument>;
  deleteDocument(id: string): Promise<void>;
  toggleOfflineCache(id: string, enable: boolean): Promise<boolean>;
}

/**
 * Isolated frontend-only adapter for Bhajan Collection.
 * Remote 50 MB PDF/Word storage and server-side Unicode extraction will plug
 * into this interface once the backend contract is approved.
 */
const memoryDocuments: BhajanDocument[] = [];
const offlinePreferences = new Set<string>();

export const bhajanCollectionService: BhajanCollectionAdapter = {
  async listDocuments() {
    return {
      items: memoryDocuments.map((doc) => ({
        ...doc,
        offlineAvailable: offlinePreferences.has(doc.id),
      })),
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
    };
    memoryDocuments.unshift(doc);
    return doc;
  },

  async deleteDocument(id: string) {
    const idx = memoryDocuments.findIndex((doc) => doc.id === id);
    if (idx === -1) throw new Error('भजन दस्तऐवज आढळला नाही.');
    memoryDocuments.splice(idx, 1);
    offlinePreferences.delete(id);
  },

  async toggleOfflineCache(id: string, enable: boolean) {
    if (enable) offlinePreferences.add(id);
    else offlinePreferences.delete(id);
    return enable;
  },
};
