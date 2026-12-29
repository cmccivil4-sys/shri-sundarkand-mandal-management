export const MAX_BHAJAN_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export const ALLOWED_BHAJAN_EXTENSIONS = ['.pdf', '.doc', '.docx'] as const;

export const ALLOWED_BHAJAN_MIME_TYPES = new Set<string>([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export type BhajanLanguage = 'मराठी' | 'हिंदी' | 'संस्कृत' | 'इतर';
export type BhajanCategory = 'भजन' | 'आरती' | 'स्तोत्र' | 'चालिसा' | 'कविता / अभंग' | 'सुंदरकांड संदर्भ';

export interface BhajanDocument {
  id: string;
  title: string;
  firstLine: string;
  language: BhajanLanguage;
  category: BhajanCategory;
  fileType: 'PDF' | 'DOC' | 'DOCX';
  fileName: string;
  fileSizeBytes: number;
  uploadedAt: string;
  unicodeText?: string;
  downloadUrl?: string;
  offlineAvailable?: boolean;
}

export function validateBhajanFile(file: {
  name: string;
  size: number;
  type?: string;
}): { valid: boolean; error?: string; fileType?: 'PDF' | 'DOC' | 'DOCX' } {
  const lower = file.name.trim().toLowerCase();
  const isPdf = lower.endsWith('.pdf');
  const isDoc = lower.endsWith('.doc');
  const isDocx = lower.endsWith('.docx');

  if (!isPdf && !isDoc && !isDocx) {
    return { valid: false, error: 'फक्त PDF, DOC किंवा DOCX फाइल्स स्वीकारल्या जातात.' };
  }
  if (file.type && !ALLOWED_BHAJAN_MIME_TYPES.has(file.type)) {
    // Allow browsers that omit MIME for .doc/.docx, reject known wrong MIME types.
    return { valid: false, error: 'फाइल प्रकार अवैध आहे. कृपया PDF किंवा Word फाइल निवडा.' };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'निवडलेली फाइल रिकामी आहे.' };
  }
  if (file.size > MAX_BHAJAN_FILE_BYTES) {
    return { valid: false, error: 'फाइल आकार कमाल 50 MB असावा.' };
  }

  return {
    valid: true,
    fileType: isPdf ? 'PDF' : isDocx ? 'DOCX' : 'DOC',
  };
}

export function formatBhajanFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function filterBhajanDocuments(
  docs: BhajanDocument[],
  filters: { query: string; language: string; category: string }
): BhajanDocument[] {
  const q = filters.query.trim().toLocaleLowerCase();
  return docs.filter((doc) => {
    if (filters.language && filters.language !== 'ALL' && doc.language !== filters.language) {
      return false;
    }
    if (filters.category && filters.category !== 'ALL' && doc.category !== filters.category) {
      return false;
    }
    if (!q) return true;
    const haystack = [doc.title, doc.firstLine, doc.language, doc.category, doc.unicodeText ?? '']
      .join(' ')
      .toLocaleLowerCase();
    return haystack.includes(q);
  });
}

export interface SundarkandVerse {
  id: string;
  section: 'DOHA' | 'CHAUPAI' | 'SHLOKA' | 'SORATHA' | 'CHHAND';
  number: number;
  text: string;
  meaning?: string;
}

export interface SundarkandSourcePackage {
  approvedByMandal: boolean;
  sourceTitle: string;
  version: string;
  updatedAt: string;
  verses: SundarkandVerse[];
}

export interface SundarkandBookmark {
  verseId: string;
  section: SundarkandVerse['section'];
  number: number;
  excerpt: string;
  createdAt: string;
}

export function filterSundarkandVerses(
  verses: SundarkandVerse[],
  query: string,
  sectionFilter: 'ALL' | SundarkandVerse['section']
): SundarkandVerse[] {
  const q = query.trim().toLocaleLowerCase();
  return verses.filter((v) => {
    if (sectionFilter !== 'ALL' && v.section !== sectionFilter) return false;
    if (!q) return true;
    const haystack = `${v.number} ${v.text} ${v.meaning ?? ''}`.toLocaleLowerCase();
    return haystack.includes(q);
  });
}

export function clampReaderFontSize(size: number): number {
  if (!Number.isFinite(size)) return 18;
  return Math.min(34, Math.max(14, Math.round(size)));
}

export function toggleBookmarkList(
  bookmarks: SundarkandBookmark[],
  verse: SundarkandVerse
): SundarkandBookmark[] {
  if (bookmarks.some((b) => b.verseId === verse.id)) {
    return bookmarks.filter((b) => b.verseId !== verse.id);
  }
  return [
    {
      verseId: verse.id,
      section: verse.section,
      number: verse.number,
      excerpt: verse.text.slice(0, 80),
      createdAt: new Date().toISOString(),
    },
    ...bookmarks,
  ];
}
