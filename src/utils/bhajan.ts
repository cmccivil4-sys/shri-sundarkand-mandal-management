export const MAX_BHAJAN_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export const ALLOWED_BHAJAN_EXTENSIONS = ['.pdf', '.doc', '.docx'] as const;

export const ALLOWED_BHAJAN_MIME_TYPES = new Set<string>([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export type BhajanLanguage = 'मराठी' | 'हिंदी' | 'संस्कृत' | 'इतर';
export type BhajanCategory = 'भजन' | 'आरती' | 'स्तोत्र' | 'चालिसा' | 'कविता / अभंग' | 'सुंदरकांड संदर्भ';

export type BhajanCoverTheme = 'cream' | 'maroon' | 'saffron' | 'forest' | 'indigo';

export interface BhajanCoverThemeMeta {
  id: BhajanCoverTheme;
  label: string;
  bannerClass: string;
  textClass: string;
  subTextClass: string;
  cardStripClass: string;
}

export const BHAJAN_COVER_THEMES: ReadonlyArray<BhajanCoverThemeMeta> = [
  {
    id: 'cream',
    label: 'क्लासिक क्रीम',
    bannerClass: 'border-gold-light bg-cream',
    textClass: 'text-maroon',
    subTextClass: 'text-[#6B4E3B]',
    cardStripClass: 'from-[#FFF9EC] via-[#F5E7C8] to-[#EAD19D] text-maroon',
  },
  {
    id: 'maroon',
    label: 'भक्ती मरून व सुवर्ण',
    bannerClass: 'border-[#D7AD52] bg-gradient-to-r from-[#6B1D1D] via-[#84241E] to-[#9E3514]',
    textClass: 'text-[#FFF9EC]',
    subTextClass: 'text-[#FDECC8]',
    cardStripClass: 'from-[#6B1D1D] via-[#84241E] to-[#A33A19] text-[#FFF9EC]',
  },
  {
    id: 'saffron',
    label: 'भगवा व अंबर',
    bannerClass: 'border-[#E6B85C] bg-gradient-to-r from-[#B84A14] via-[#CC621B] to-[#DE8528]',
    textClass: 'text-[#FFFDF7]',
    subTextClass: 'text-[#FFF1D0]',
    cardStripClass: 'from-[#B84A14] via-[#D0691E] to-[#E59233] text-[#FFFDF7]',
  },
  {
    id: 'forest',
    label: 'तुळस हरित',
    bannerClass: 'border-[#C9B375] bg-gradient-to-r from-[#1D4B3A] via-[#27634C] to-[#347D61]',
    textClass: 'text-[#F8FBF6]',
    subTextClass: 'text-[#DCEEE5]',
    cardStripClass: 'from-[#1D4B3A] via-[#28644D] to-[#3B8769] text-[#F8FBF6]',
  },
  {
    id: 'indigo',
    label: 'श्याम नील',
    bannerClass: 'border-[#D4AF37] bg-gradient-to-r from-[#1E2B52] via-[#2A3F73] to-[#3B548F]',
    textClass: 'text-[#FFFDF7]',
    subTextClass: 'text-[#DDE5F7]',
    cardStripClass: 'from-[#1E2B52] via-[#2A3F73] to-[#415C9B] text-[#FFFDF7]',
  },
];

export interface BhajanCollectionCover {
  title: string;
  subtitle: string;
  theme: BhajanCoverTheme;
  imageUrl?: string;
  updatedAt?: string;
}

export const DEFAULT_BHAJAN_COLLECTION_COVER: BhajanCollectionCover = {
  title: 'भजन संग्रह',
  subtitle: 'सुंदरकांड वाचक, भजन-आरती संग्रह, पहिली ओळ/भाषा/वर्गानुसार शोध व ऑफलाइन वाचन सुविधा.',
  theme: 'cream',
};

export const MAX_COVER_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB
const ALLOWED_COVER_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_COVER_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];

export function getBhajanCoverThemeMeta(theme?: BhajanCoverTheme): BhajanCoverThemeMeta {
  return BHAJAN_COVER_THEMES.find((item) => item.id === theme) ?? BHAJAN_COVER_THEMES[0];
}

export function isSafeCoverImageUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateCoverImageFile(file: {
  name: string;
  size: number;
  type?: string;
}): { valid: boolean; error?: string } {
  const lower = file.name.trim().toLowerCase();
  const hasAllowedExt = ALLOWED_COVER_IMAGE_EXTS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return { valid: false, error: 'मुखपृष्ठासाठी फक्त JPG, PNG, WebP किंवा GIF इमेज निवडा.' };
  }
  if (file.type && !ALLOWED_COVER_IMAGE_TYPES.has(file.type.toLowerCase())) {
    return { valid: false, error: 'इमेज फाइल प्रकार अवैध आहे.' };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'निवडलेली इमेज फाइल रिकामी आहे.' };
  }
  if (file.size > MAX_COVER_IMAGE_BYTES) {
    return { valid: false, error: 'कव्हर इमेज आकार कमाल 3 MB असावा.' };
  }
  return { valid: true };
}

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
  isBuiltIn?: boolean;
  isRemote?: boolean;
  isPublished?: boolean;
  coverImageUrl?: string;
  coverTheme?: BhajanCoverTheme;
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

export function applyBhajanOrder<T extends { id: string }>(
  items: T[],
  orderedIds: string[],
): T[] {
  if (!orderedIds.length || items.length <= 1) return items;
  const indexMap = new Map<string, number>();
  orderedIds.forEach((id, idx) => {
    if (!indexMap.has(id)) indexMap.set(id, idx);
  });
  return [...items].sort((a, b) => {
    const idxA = indexMap.get(a.id);
    const idxB = indexMap.get(b.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
}

export function moveItemId(
  orderedIds: string[],
  sourceId: string,
  targetId: string,
): string[] {
  if (sourceId === targetId) return orderedIds;
  const from = orderedIds.indexOf(sourceId);
  const to = orderedIds.indexOf(targetId);
  if (from === -1 || to === -1) return orderedIds;
  const next = [...orderedIds];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function shiftItemId(
  orderedIds: string[],
  id: string,
  direction: -1 | 1,
): string[] {
  const idx = orderedIds.indexOf(id);
  if (idx === -1) return orderedIds;
  const nextIdx = idx + direction;
  if (nextIdx < 0 || nextIdx >= orderedIds.length) return orderedIds;
  const next = [...orderedIds];
  const [moved] = next.splice(idx, 1);
  next.splice(nextIdx, 0, moved);
  return next;
}
