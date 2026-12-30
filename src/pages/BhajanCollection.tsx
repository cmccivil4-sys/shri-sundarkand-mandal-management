import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  DownloadCloud,
  FileText,
  Flame,
  Heart,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Pencil,
  Plus,
  Rows3,
  Save,
  ScrollText,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { SundarkandReader } from '../components/bhajan/SundarkandReader';
import { BhajanCoverEditor } from '../components/bhajan/BhajanCoverEditor';
import { BhajanDocumentViewer } from '../components/bhajan/BhajanDocumentViewer';
import { bhajanCollectionService } from '../services/bhajanCollectionService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { getRolePermissions } from '../utils/rolePermissions';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  getAdjacentIndex,
  getFlipClassName,
  isHorizontalFlipSwipe,
  type FlipDirection,
} from '../utils/pageFlip';
import { toDevanagariDigits } from '../utils/marathiCalendar';
import {
  DEFAULT_BHAJAN_COLLECTION_COVER,
  applyBhajanOrder,
  filterBhajanDocuments,
  formatBhajanFileSize,
  getBhajanCoverThemeMeta,
  isSafeCoverImageUrl,
  moveItemId,
  shiftItemId,
  validateBhajanFile,
  type BhajanCategory,
  type BhajanCollectionCover,
  type BhajanCoverTheme,
  type BhajanDocument,
  type BhajanLanguage,
} from '../utils/bhajan';

const LANGUAGES: BhajanLanguage[] = ['मराठी', 'हिंदी', 'संस्कृत', 'इतर'];
const CATEGORIES: BhajanCategory[] = [
  'भजन',
  'आरती',
  'स्तोत्र',
  'चालिसा',
  'कविता / अभंग',
  'सुंदरकांड संदर्भ',
];

const BhajanCollection: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [documents, setDocuments] = useState<BhajanDocument[]>([]);
  const [backendConnected, setBackendConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 300);
  const [languageFilter, setLanguageFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'icon' | 'card'>('icon');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Favorites folder & long-press custom sequence state
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    bhajanCollectionService.getFavoriteIds(),
  );
  const [favoritesOpen, setFavoritesOpen] = useState(true);
  const [reorderScope, setReorderScope] = useState<'favorites' | 'all' | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);
  const draggingRef = useRef<{ scope: 'favorites' | 'all'; id: string } | null>(null);
  const documentsRef = useRef<BhajanDocument[]>([]);
  const favoriteIdsRef = useRef<string[]>(favoriteIds);

  // Bhajan Sangrah main cover page state
  const [collectionCover, setCollectionCover] = useState<BhajanCollectionCover>(() =>
    bhajanCollectionService.getCollectionCover(),
  );
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [coverDraftTitle, setCoverDraftTitle] = useState('');
  const [coverDraftSubtitle, setCoverDraftSubtitle] = useState('');
  const [coverDraftTheme, setCoverDraftTheme] = useState<BhajanCoverTheme>('cream');
  const [coverDraftImageUrl, setCoverDraftImageUrl] = useState<string | undefined>(undefined);

  // Reader modal for Unicode text
  const [activeDoc, setActiveDoc] = useState<BhajanDocument | null>(null);
  const [readerFlipDir, setReaderFlipDir] = useState<FlipDirection>('none');
  const readerTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Edit Bhajan modal (Admin / Co-Admin only)
  const [editingDoc, setEditingDoc] = useState<BhajanDocument | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editFirstLine, setEditFirstLine] = useState('');
  const [editLanguage, setEditLanguage] = useState<BhajanLanguage>('मराठी');
  const [editCategory, setEditCategory] = useState<BhajanCategory>('भजन');
  const [editUnicodeText, setEditUnicodeText] = useState('');
  const [editCoverTheme, setEditCoverTheme] = useState<BhajanCoverTheme>('cream');
  const [editCoverImageUrl, setEditCoverImageUrl] = useState<string | undefined>(undefined);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Upload modal (Admin / Co-Admin only)
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [firstLine, setFirstLine] = useState('');
  const [language, setLanguage] = useState<BhajanLanguage>('मराठी');
  const [category, setCategory] = useState<BhajanCategory>('भजन');
  const [unicodeText, setUnicodeText] = useState('');
  const [uploadCoverTheme, setUploadCoverTheme] = useState<BhajanCoverTheme>('cream');
  const [uploadCoverImageUrl, setUploadCoverImageUrl] = useState<string | undefined>(undefined);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  useEffect(() => {
    favoriteIdsRef.current = favoriteIds;
  }, [favoriteIds]);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const applyReorder = useCallback(
    (scope: 'favorites' | 'all', sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      if (scope === 'favorites') {
        const current = favoriteIdsRef.current;
        const next = moveItemId(current, sourceId, targetId);
        if (next === current) return;
        const saved = bhajanCollectionService.saveFavoriteIds(next);
        favoriteIdsRef.current = saved;
        setFavoriteIds(saved);
        return;
      }
      const currentIds = documentsRef.current.map((d) => d.id);
      const nextIds = moveItemId(currentIds, sourceId, targetId);
      if (nextIds === currentIds) return;
      bhajanCollectionService.saveOrderIds(nextIds);
      setDocuments((prev) => applyBhajanOrder(prev, nextIds));
    },
    [],
  );

  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const start = pointerStartRef.current;
      const activeDrag = draggingRef.current;

      if (!activeDrag) {
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
          clearLongPressTimer();
          pointerStartRef.current = null;
        }
        return;
      }

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const targetTile = el?.closest<HTMLElement>('[data-bhajan-order-id][data-order-scope]');
      if (!targetTile) return;
      const targetScope = targetTile.dataset.orderScope;
      const targetId = targetTile.dataset.bhajanOrderId;
      if (targetScope === activeDrag.scope && targetId && targetId !== activeDrag.id) {
        applyReorder(activeDrag.scope, activeDrag.id, targetId);
      }
    };

    const handleWindowTouchMove = (e: TouchEvent) => {
      if (draggingRef.current) {
        e.preventDefault();
      }
    };

    const finishPointerInteraction = () => {
      clearLongPressTimer();
      pointerStartRef.current = null;
      if (draggingRef.current) {
        draggingRef.current = null;
        setDraggingId(null);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', finishPointerInteraction);
    window.addEventListener('pointercancel', finishPointerInteraction);
    window.addEventListener('touchmove', handleWindowTouchMove, { passive: false });

    return () => {
      clearLongPressTimer();
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', finishPointerInteraction);
      window.removeEventListener('pointercancel', finishPointerInteraction);
      window.removeEventListener('touchmove', handleWindowTouchMove);
    };
  }, [applyReorder, clearLongPressTimer]);

  const startLongPress = (
    scope: 'favorites' | 'all',
    id: string,
    e: React.PointerEvent<HTMLElement>,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('[data-no-drag="true"]')) return;

    clearLongPressTimer();
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    const delayMs = reorderScope === scope ? 140 : 350;

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      draggingRef.current = { scope, id };
      setDraggingId(id);
      setReorderScope(scope);
      suppressClickRef.current = true;
      try {
        navigator.vibrate?.(25);
      } catch {
        // Ignore unsupported vibration API
      }
    }, delayMs);
  };

  const handleShiftItem = (scope: 'favorites' | 'all', id: string, direction: -1 | 1) => {
    if (scope === 'favorites') {
      const next = shiftItemId(favoriteIdsRef.current, id, direction);
      if (next === favoriteIdsRef.current) return;
      const saved = bhajanCollectionService.saveFavoriteIds(next);
      favoriteIdsRef.current = saved;
      setFavoriteIds(saved);
      return;
    }
    const currentIds = documentsRef.current.map((d) => d.id);
    const nextIds = shiftItemId(currentIds, id, direction);
    if (nextIds === currentIds) return;
    bhajanCollectionService.saveOrderIds(nextIds);
    setDocuments((prev) => applyBhajanOrder(prev, nextIds));
  };

  const handleOpenDoc = (doc: BhajanDocument, scope: 'favorites' | 'all') => {
    if (suppressClickRef.current || draggingRef.current || reorderScope === scope) return;
    setActiveDoc(doc);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ctx, list] = await Promise.all([
        getActiveMandalContext().catch(() => null),
        bhajanCollectionService.listDocuments(),
      ]);
      setCanManage(ctx ? getRolePermissions(ctx.role).canManageBhajans : false);
      setDocuments(list.items);
      setFavoriteIds(bhajanCollectionService.getFavoriteIds());
      setBackendConnected(list.backendConnected);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const favoriteDocs = useMemo(
    () =>
      applyBhajanOrder(
        documents.filter((doc) => favoriteSet.has(doc.id)),
        favoriteIds,
      ),
    [documents, favoriteSet, favoriteIds],
  );

  const toggleFavorite = (doc: BhajanDocument) => {
    const isFav = favoriteSet.has(doc.id);
    const next = isFav
      ? favoriteIds.filter((id) => id !== doc.id)
      : [...favoriteIds, doc.id];
    const saved = bhajanCollectionService.saveFavoriteIds(next);
    favoriteIdsRef.current = saved;
    setFavoriteIds(saved);
    if (!isFav) {
      setFavoritesOpen(true);
    }
    setNotice({
      type: 'ok',
      text: isFav
        ? `"${doc.title}" आवडत्या फोल्डरमधून काढले.`
        : `"${doc.title}" आवडत्या फोल्डरमध्ये जोडले.`,
    });
  };

  const filteredDocs = useMemo(
    () =>
      filterBhajanDocuments(documents, {
        query: debouncedQuery,
        language: languageFilter,
        category: categoryFilter,
      }),
    [documents, debouncedQuery, languageFilter, categoryFilter]
  );

  const readerList = useMemo(() => {
    if (!activeDoc) return filteredDocs;
    return filteredDocs.some((d) => d.id === activeDoc.id) ? filteredDocs : documents;
  }, [activeDoc, filteredDocs, documents]);

  const activeDocIndex = useMemo(() => {
    if (!activeDoc) return -1;
    return readerList.findIndex((d) => d.id === activeDoc.id);
  }, [activeDoc, readerList]);

  const flipReaderTo = useCallback(
    (direction: 'next' | 'prev') => {
      if (activeDocIndex < 0 || readerList.length <= 1) return;
      const targetIdx = getAdjacentIndex(activeDocIndex, readerList.length, direction);
      if (targetIdx === activeDocIndex || !readerList[targetIdx]) return;
      setReaderFlipDir(direction);
      setActiveDoc(readerList[targetIdx]);
    },
    [activeDocIndex, readerList]
  );

  useEffect(() => {
    if (!activeDoc) {
      setReaderFlipDir('none');
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        flipReaderTo('next');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        flipReaderTo('prev');
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeDoc, flipReaderTo]);

  const handleReaderTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (touch) readerTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleReaderTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = readerTouchStartRef.current;
    readerTouchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const swipeDir = isHorizontalFlipSwipe(touch.clientX - start.x, touch.clientY - start.y, 48);
    if (swipeDir) flipReaderTo(swipeDir);
  };

  const resetUploadForm = () => {
    setTitle('');
    setFirstLine('');
    setLanguage('मराठी');
    setCategory('भजन');
    setUnicodeText('');
    setUploadCoverTheme('cream');
    setUploadCoverImageUrl(undefined);
    setSelectedFile(null);
    setUploadError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openCoverEditor = () => {
    if (!canManage) return;
    setCoverDraftTitle(collectionCover.title);
    setCoverDraftSubtitle(collectionCover.subtitle);
    setCoverDraftTheme(collectionCover.theme);
    setCoverDraftImageUrl(collectionCover.imageUrl);
    setCoverModalOpen(true);
  };

  const handleSaveCollectionCover = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const updated = bhajanCollectionService.saveCollectionCover({
      title: coverDraftTitle,
      subtitle: coverDraftSubtitle,
      theme: coverDraftTheme,
      imageUrl: coverDraftImageUrl,
    });
    setCollectionCover(updated);
    setCoverModalOpen(false);
    setNotice({ type: 'ok', text: 'भजन संग्रहाचे मुखपृष्ठ अद्ययावत केले.' });
  };

  const handleResetCollectionCover = () => {
    setCoverDraftTitle(DEFAULT_BHAJAN_COLLECTION_COVER.title);
    setCoverDraftSubtitle(DEFAULT_BHAJAN_COLLECTION_COVER.subtitle);
    setCoverDraftTheme(DEFAULT_BHAJAN_COLLECTION_COVER.theme);
    setCoverDraftImageUrl(undefined);
  };

  const openEditDoc = (doc: BhajanDocument) => {
    if (!canManage) return;
    setEditingDoc(doc);
    setEditTitle(doc.title);
    setEditFirstLine(doc.firstLine);
    setEditLanguage(doc.language);
    setEditCategory(doc.category);
    setEditUnicodeText(doc.unicodeText ?? '');
    setEditCoverTheme(doc.coverTheme ?? 'cream');
    setEditCoverImageUrl(doc.coverImageUrl);
    setEditError('');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !editingDoc) return;
    setEditError('');
    setSavingEdit(true);
    try {
      const updated = await bhajanCollectionService.updateDocument(editingDoc.id, {
        title: editTitle,
        firstLine: editFirstLine,
        language: editLanguage,
        category: editCategory,
        unicodeText: editUnicodeText,
        coverTheme: editCoverTheme,
        coverImageUrl: editCoverImageUrl,
      });
      setNotice({ type: 'ok', text: `"${updated.title}" यशस्वीरित्या अद्ययावत केले.` });
      if (activeDoc?.id === updated.id) {
        setActiveDoc(updated);
      }
      setEditingDoc(null);
      await loadAll();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'भजन अद्ययावत करता आले नाही.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setUploadError('');
    if (!selectedFile) {
      setUploadError('कृपया PDF, DOC किंवा DOCX फाइल निवडा.');
      return;
    }
    const validation = validateBhajanFile(selectedFile);
    if (!validation.valid) {
      setUploadError(validation.error ?? 'अवैध फाइल निवडली आहे.');
      return;
    }

    setUploading(true);
    try {
      const created = await bhajanCollectionService.uploadDocument({
        title,
        firstLine,
        language,
        category,
        unicodeText,
        file: selectedFile,
        coverTheme: uploadCoverTheme,
        coverImageUrl: uploadCoverImageUrl,
      });
      setNotice({
        type: 'ok',
        text: `"${created.title}" भजन संग्रह यादीत जोडले गेले.`,
      });
      resetUploadForm();
      setUploadOpen(false);
      await loadAll();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'दस्तऐवज जोडता आला नाही.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (doc: BhajanDocument) => {
    if (!canManage) return;
    setNotice(null);
    try {
      await bhajanCollectionService.deleteDocument(doc.id);
      setNotice({ type: 'ok', text: `"${doc.title}" भजन संग्रहातून काढले.` });
      if (activeDoc?.id === doc.id) setActiveDoc(null);
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'दस्तऐवज काढता आला नाही.',
      });
    }
  };

  const handleDownloadDoc = async (doc: BhajanDocument) => {
    if (!canManage || !doc.isRemote) return;
    setNotice(null);
    try {
      const url = await bhajanCollectionService.getDownloadUrl(doc.id);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.download = doc.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'दस्तऐवज डाउनलोड करता आला नाही.',
      });
    }
  };

  const handleToggleOffline = async (doc: BhajanDocument) => {
    const next = !doc.offlineAvailable;
    await bhajanCollectionService.toggleOfflineCache(doc.id, next);
    await loadAll();
    setNotice({
      type: 'ok',
      text: next
        ? `"${doc.title}" ऑफलाइन वाचनासाठी चिन्हांकित केले.`
        : `"${doc.title}" ऑफलाइन यादीतून काढले.`,
    });
  };

  const mainCoverTheme = getBhajanCoverThemeMeta(collectionCover.theme);
  const mainCoverHasImage = isSafeCoverImageUrl(collectionCover.imageUrl);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Editable Bhajan Sangrah Cover Page Banner */}
      <div
        className={`relative overflow-hidden rounded-2xl border px-4 py-5 shadow-sm sm:px-6 sm:py-6 ${
          mainCoverHasImage ? 'border-[#D7AD52] bg-[#3B1810]' : mainCoverTheme.bannerClass
        }`}
      >
        {mainCoverHasImage && (
          <>
            <img
              src={collectionCover.imageUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#2D0E0E]/85 via-[#4A1A13]/65 to-[#2D0E0E]/45"
            />
          </>
        )}

        <div className="relative z-10 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <h2
              className={`page-title flex items-center gap-2 ${
                mainCoverHasImage ? 'text-[#FFF9EC]' : mainCoverTheme.textClass
              }`}
            >
              <BookOpen
                className={`h-5 w-5 sm:h-6 sm:w-6 shrink-0 ${
                  mainCoverHasImage || collectionCover.theme !== 'cream'
                    ? 'text-[#FFE59A]'
                    : 'text-forest'
                }`}
              />
              <span className="break-words">{collectionCover.title}</span>
            </h2>
            <p
              className={`mt-1 body-copy ${
                mainCoverHasImage ? 'text-[#FDECC8]' : mainCoverTheme.subTextClass
              }`}
            >
              {collectionCover.subtitle}
            </p>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openCoverEditor}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold shadow-sm transition ${
                  mainCoverHasImage || collectionCover.theme !== 'cream'
                    ? 'border-[#F5D37A]/80 bg-white/15 text-[#FFF9EC] hover:bg-white/25'
                    : 'border-[#D7AD52] bg-[#FFFBF2] text-[#7A231D] hover:bg-amber-100'
                }`}
              >
                <ImageIcon className="h-4 w-4" aria-hidden="true" />
                <span>मुखपृष्ठ संपादित करा</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  resetUploadForm();
                  setUploadOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-medium shadow-sm transition ${
                  mainCoverHasImage || collectionCover.theme !== 'cream'
                    ? 'bg-[#FFE59A] text-[#5C1618] hover:bg-[#F7D774]'
                    : 'bg-maroon text-[#FFF9EC] hover:bg-[#5c1618]'
                }`}
              >
                <Plus className="h-4 w-4" />
                <span>नवीन भजन / फाइल जोडा</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Prominent Sundarkand Reader section INSIDE Bhajan Collection (NOT a 9th tab) */}
      <SundarkandReader canManageSource={canManage} />

      {/* Favorites Folder (आवडते भजन) directly below Sundarkand Vachak */}
      <section
        aria-labelledby="favorite-bhajans-heading"
        className="rounded-2xl border border-[#E4B8A8] bg-gradient-to-br from-[#FFF9F6] via-[#FFFDF9] to-[#FBEFE8] p-3.5 shadow-sm sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setFavoritesOpen((open) => !open)}
            aria-expanded={favoritesOpen}
            className="flex min-w-0 items-center gap-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-maroon"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 shadow-sm">
              <Heart className="h-4 w-4 fill-rose-500 text-rose-500" aria-hidden="true" />
            </span>
            <h3
              id="favorite-bhajans-heading"
              className="truncate text-base font-bold text-maroon sm:text-lg"
            >
              आवडते भजन
            </h3>
            <span className="shrink-0 rounded-full border border-rose-200 bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-rose-700 tabular-nums">
              {favoriteDocs.length}
            </span>
            {favoritesOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-[#7A231D]" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-[#7A231D]" aria-hidden="true" />
            )}
          </button>

          {favoritesOpen && favoriteDocs.length > 1 && (
            <div className="flex items-center gap-1.5">
              {reorderScope === 'favorites' ? (
                <button
                  type="button"
                  onClick={() => setReorderScope(null)}
                  className="inline-flex items-center gap-1 rounded-lg bg-maroon px-2.5 py-1 text-xs font-semibold text-[#FFF9EC] shadow-sm hover:bg-[#5c1618]"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>पूर्ण झाले</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7A4A3A]">
                  <ArrowUpDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>दाबून धरून क्रम बदला</span>
                </span>
              )}
            </div>
          )}
        </div>

        {favoritesOpen && (
          <div className="mt-3">
            {favoriteDocs.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#E4B8A8] bg-white/70 px-3 py-2 text-xs text-[#6B4E3B]">
                कोणत्याही भजनावर <Heart className="mx-0.5 inline h-3.5 w-3.5 text-rose-500" aria-hidden="true" /> दाबून येथे आवडते फोल्डरमध्ये जोडा.
              </p>
            ) : (
              <div className="space-y-2.5">
                {reorderScope === 'favorites' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-950">
                    <span>आवडत्या भजनांचा क्रम बदलण्यासाठी कार्ड दाबून ड्रॅग करा किंवा ◀ / ▶ वापरा.</span>
                  </div>
                )}
                <div
                  className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 ${
                    draggingId && draggingRef.current?.scope === 'favorites' ? 'select-none' : ''
                  }`}
                >
                  {favoriteDocs.map((doc, idx) => {
                    const hasCoverImage = isSafeCoverImageUrl(doc.coverImageUrl);
                    const themeMeta = getBhajanCoverThemeMeta(doc.coverTheme);
                    const CategoryIcon =
                      doc.category === 'आरती'
                        ? Flame
                        : doc.category === 'स्तोत्र' || doc.category === 'चालिसा'
                          ? ScrollText
                          : doc.category === 'सुंदरकांड संदर्भ'
                            ? Sparkles
                            : BookOpen;
                    const isDragging =
                      draggingId === doc.id && draggingRef.current?.scope === 'favorites';

                    return (
                      <article
                        key={doc.id}
                        data-bhajan-order-id={doc.id}
                        data-order-scope="favorites"
                        onPointerDown={(e) => startLongPress('favorites', doc.id, e)}
                        onContextMenu={(e) => {
                          if (reorderScope === 'favorites' || draggingRef.current) {
                            e.preventDefault();
                          }
                        }}
                        className={`group flex flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition select-none ${
                          isDragging
                            ? 'z-10 scale-[1.03] border-maroon ring-2 ring-maroon shadow-lg touch-none'
                            : reorderScope === 'favorites'
                              ? 'border-amber-400/90 ring-1 ring-amber-200'
                              : 'border-[#E4B8A8] hover:border-maroon/45 hover:shadow-md'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenDoc(doc, 'favorites')}
                          className="flex flex-1 flex-col text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-maroon"
                        >
                          <div
                            className={`relative flex h-16 w-full items-center justify-center overflow-hidden border-b border-rose-100 sm:h-20 ${
                              hasCoverImage
                                ? 'bg-[#3B1810]'
                                : `bg-gradient-to-br ${themeMeta.cardStripClass}`
                            }`}
                          >
                            {hasCoverImage ? (
                              <>
                                <img
                                  src={doc.coverImageUrl}
                                  alt={`${doc.title} मुखपृष्ठ`}
                                  draggable={false}
                                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                />
                                <div
                                  aria-hidden="true"
                                  className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/15"
                                />
                              </>
                            ) : (
                              <span
                                className={`flex h-9 w-9 items-center justify-center rounded-xl border shadow-sm ${
                                  !doc.coverTheme || doc.coverTheme === 'cream'
                                    ? 'border-[#D7AD52]/70 bg-white/85 text-maroon'
                                    : 'border-white/25 bg-white/15 text-[#FFE59A]'
                                }`}
                              >
                                <CategoryIcon className="h-4 w-4" aria-hidden="true" />
                              </span>
                            )}
                            <span
                              className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                                hasCoverImage
                                  ? 'bg-black/55 text-[#FFE59A] backdrop-blur-sm'
                                  : !doc.coverTheme || doc.coverTheme === 'cream'
                                    ? 'bg-white/90 text-maroon'
                                    : 'bg-black/25 text-[#FFF9EC]'
                              }`}
                            >
                              {idx + 1}
                            </span>
                          </div>

                          <div className="flex flex-1 flex-col justify-between p-2">
                            <h4 className="line-clamp-2 text-xs font-bold leading-snug text-maroon">
                              {doc.title}
                            </h4>
                            <p className="mt-0.5 truncate text-[10px] text-[#6B4E3B]">
                              {doc.category}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center justify-between gap-1 border-t border-rose-100 bg-[#FFF9F6] px-2 py-1">
                          <button
                            type="button"
                            data-no-drag="true"
                            onClick={() => toggleFavorite(doc)}
                            title="आवडत्या यादीतून काढा"
                            aria-label={`${doc.title} आवडत्या यादीतून काढा`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100"
                          >
                            <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" aria-hidden="true" />
                          </button>

                          {reorderScope === 'favorites' && (
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                data-no-drag="true"
                                disabled={idx === 0}
                                onClick={() => handleShiftItem('favorites', doc.id, -1)}
                                title="डावीकडे हलवा"
                                aria-label={`${doc.title} आधी घ्या`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-amber-300 bg-white text-amber-900 disabled:opacity-35"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                data-no-drag="true"
                                disabled={idx === favoriteDocs.length - 1}
                                onClick={() => handleShiftItem('favorites', doc.id, 1)}
                                title="उजवीकडे हलवा"
                                aria-label={`${doc.title} पुढे घ्या`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-amber-300 bg-white text-amber-900 disabled:opacity-35"
                              >
                                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Bhajan Documents Library */}
      <section aria-labelledby="bhajan-library-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="bhajan-library-heading" className="section-title text-maroon flex items-center gap-2">
            <FileText className="h-5 w-5 text-forest shrink-0" />
            <span>भजन, आरती व स्तोत्र दस्तऐवज</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {reorderScope === 'all' ? (
              <button
                type="button"
                onClick={() => setReorderScope(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-maroon px-2.5 py-1 text-xs font-semibold text-[#FFF9EC] shadow-sm hover:bg-[#5c1618]"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>पूर्ण झाले</span>
              </button>
            ) : filteredDocs.length > 1 ? (
              <span className="hidden items-center gap-1 text-[11px] font-medium text-stone-500 sm:inline-flex">
                <ArrowUpDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>दाबून धरून क्रम बदला</span>
              </span>
            ) : null}
            <span className="text-xs font-medium text-stone-500 tabular-nums">
              एकूण: {filteredDocs.length}
            </span>
            <div
              role="group"
              aria-label="दस्तऐवज दृश्य प्रकार"
              className="inline-flex rounded-lg border border-gold-light bg-white p-0.5 shadow-sm"
            >
              <button
                type="button"
                onClick={() => setViewMode('icon')}
                aria-pressed={viewMode === 'icon'}
                title="लहान आयकॉन दृश्य"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                  viewMode === 'icon'
                    ? 'bg-maroon text-[#FFF9EC]'
                    : 'text-[#6B4E3B] hover:bg-cream'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">आयकॉन</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('card')}
                aria-pressed={viewMode === 'card'}
                title="तपशीलवार कार्ड दृश्य"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                  viewMode === 'card'
                    ? 'bg-maroon text-[#FFF9EC]'
                    : 'text-[#6B4E3B] hover:bg-cream'
                }`}
              >
                <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">कार्ड</span>
              </button>
            </div>
          </div>
        </div>

        {reorderScope === 'all' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            <span>क्रम बदलण्याची स्थिती सुरू आहे — भजन दाबून ड्रॅग करा किंवा ◀ / ▶ वापरा.</span>
            <button
              type="button"
              onClick={() => setReorderScope(null)}
              className="rounded-md bg-maroon px-2.5 py-1 text-[11px] font-semibold text-[#FFF9EC]"
            >
              पूर्ण झाले
            </button>
          </div>
        )}

        {!backendConnected && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Frontend Preview:</strong> 50 MB पर्यंतच्या PDF/Word फाइल्सची सुरक्षित साठवणूक व सर्व्हर-साइड Unicode मजकूर निष्कर्षणासाठी backend स्टोरेज API जोडणी प्रलंबित आहे.
            </p>
          </div>
        )}

        {notice && (
          <div
            role={notice.type === 'err' ? 'alert' : 'status'}
            className={`rounded-lg border px-3.5 py-2.5 text-sm ${
              notice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Search & Filters */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="शीर्षक, पहिली ओळ किंवा शब्दानुसार शोधा…"
              aria-label="भजन संग्रह शोधा"
              className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-maroon focus:outline-none"
            />
          </div>
          <select
            aria-label="भाषा निवडा"
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="sm:col-span-3 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">सर्व भाषा</option>
            {LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
          <select
            aria-label="वर्ग निवडा"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="sm:col-span-3 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">सर्व वर्ग</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Document Cards */}
        {loading ? (
          viewMode === 'icon' ? (
            <div
              role="status"
              aria-label="भजन संग्रह लोड होत आहे"
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
            >
              {Array.from({ length: 8 }, (_, index) => (
                <div
                  key={index}
                  aria-hidden="true"
                  className="overflow-hidden rounded-xl border border-gold-light/70 bg-white"
                >
                  <div className="h-20 w-full animate-pulse bg-amber-100/70" />
                  <div className="space-y-1.5 p-2.5">
                    <div className="h-3.5 w-4/5 animate-pulse rounded bg-stone-200" />
                    <div className="h-2.5 w-1/2 animate-pulse rounded bg-stone-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div role="status" aria-label="भजन संग्रह लोड होत आहे" className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} aria-hidden="true" className="space-y-3 rounded-xl border border-gold-light/70 bg-white p-4">
                  <div className="h-5 w-2/3 animate-pulse rounded bg-stone-200" />
                  <div className="h-4 w-full animate-pulse rounded bg-stone-100" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-stone-100" />
                  <div className="mt-4 h-8 w-24 animate-pulse rounded-lg bg-amber-100" />
                </div>
              ))}
            </div>
          )
        ) : filteredDocs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gold-light bg-white px-4 py-10 text-center space-y-1.5">
            <FileText className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
            <p className="text-sm font-medium text-stone-700">
              {documents.length === 0
                ? 'सध्या भजन संग्रहात कोणताही दस्तऐवज अपलोड केलेला नाही.'
                : 'या शोधाशी जुळणारे कोणतेही भजन आढळले नाही.'}
            </p>
            <p className="text-xs text-stone-500">
              {canManage
                ? 'वरील "नवीन भजन / फाइल जोडा" बटणावर क्लिक करून PDF/Word दस्तऐवज (कमाल 50 MB) तपासा.'
                : 'मंडळ प्रशासकांनी दस्तऐवज जोडल्यानंतर येथे वाचण्यासाठी व ऑफलाइन जतन करण्यासाठी उपलब्ध होतील.'}
            </p>
          </div>
        ) : viewMode === 'icon' ? (
          <div
            className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 ${
              draggingId && draggingRef.current?.scope === 'all' ? 'select-none' : ''
            }`}
          >
            {filteredDocs.map((doc, idx) => {
              const hasCoverImage = isSafeCoverImageUrl(doc.coverImageUrl);
              const themeMeta = getBhajanCoverThemeMeta(doc.coverTheme);
              const isFav = favoriteSet.has(doc.id);
              const isDragging = draggingId === doc.id && draggingRef.current?.scope === 'all';
              const CategoryIcon =
                doc.category === 'आरती'
                  ? Flame
                  : doc.category === 'स्तोत्र' || doc.category === 'चालिसा'
                    ? ScrollText
                    : doc.category === 'सुंदरकांड संदर्भ'
                      ? Sparkles
                      : BookOpen;

              return (
                <article
                  key={doc.id}
                  data-bhajan-order-id={doc.id}
                  data-order-scope="all"
                  onPointerDown={(e) => startLongPress('all', doc.id, e)}
                  onContextMenu={(e) => {
                    if (reorderScope === 'all' || draggingRef.current) {
                      e.preventDefault();
                    }
                  }}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition ${
                    isDragging
                      ? 'z-10 scale-[1.03] border-maroon ring-2 ring-maroon shadow-lg select-none touch-none'
                      : reorderScope === 'all'
                        ? 'border-amber-400/90 ring-1 ring-amber-200 select-none'
                        : 'border-gold-light/85 hover:border-maroon/45 hover:shadow-md'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleOpenDoc(doc, 'all')}
                    className="flex flex-1 flex-col text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-maroon"
                  >
                    <div
                      className={`relative flex h-20 w-full items-center justify-center overflow-hidden border-b border-gold-light/50 sm:h-24 ${
                        hasCoverImage
                          ? 'bg-[#3B1810]'
                          : `bg-gradient-to-br ${themeMeta.cardStripClass}`
                      }`}
                    >
                      {hasCoverImage ? (
                        <>
                          <img
                            src={doc.coverImageUrl}
                            alt={`${doc.title} मुखपृष्ठ`}
                            draggable={false}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/15"
                          />
                        </>
                      ) : (
                        <span
                          className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-sm transition duration-200 group-hover:scale-105 ${
                            !doc.coverTheme || doc.coverTheme === 'cream'
                              ? 'border-[#D7AD52]/70 bg-white/80 text-maroon'
                              : 'border-white/25 bg-white/15 text-[#FFE59A]'
                          }`}
                        >
                          <CategoryIcon className="h-5 w-5" aria-hidden="true" />
                        </span>
                      )}

                      <span
                        className={`absolute right-1.5 top-1.5 max-w-[75%] truncate rounded px-1.5 py-0.5 text-[9.5px] font-semibold leading-tight ${
                          hasCoverImage
                            ? 'bg-black/55 text-[#FFF9EC] backdrop-blur-sm'
                            : !doc.coverTheme || doc.coverTheme === 'cream'
                              ? 'bg-white/85 text-maroon'
                              : 'bg-black/25 text-[#FFF9EC]'
                        }`}
                      >
                        {doc.category}
                      </span>

                      {reorderScope === 'all' && (
                        <span
                          className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                            hasCoverImage
                              ? 'bg-black/60 text-[#FFE59A] backdrop-blur-sm'
                              : 'bg-amber-100 text-amber-950'
                          }`}
                        >
                          {idx + 1}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-2.5">
                      <h4 className="line-clamp-2 text-xs font-bold leading-snug text-maroon">
                        {doc.title}
                      </h4>
                      <p className="mt-1 truncate text-[10.5px] text-[#6B4E3B]">
                        {doc.language} · {doc.isBuiltIn ? 'वाचन' : doc.fileType}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center justify-between gap-1 border-t border-stone-100 bg-[#FFFCF5] px-1.5 py-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={() => toggleFavorite(doc)}
                        title={isFav ? 'आवडत्या यादीतून काढा' : 'आवडत्या फोल्डरमध्ये जोडा'}
                        aria-label={
                          isFav
                            ? `${doc.title} आवडत्या यादीतून काढा`
                            : `${doc.title} आवडत्या फोल्डरमध्ये जोडा`
                        }
                        aria-pressed={isFav}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition ${
                          isFav
                            ? 'border-rose-300 bg-rose-50 text-rose-600'
                            : 'border-stone-200 bg-white text-stone-400 hover:border-rose-200 hover:text-rose-500'
                        }`}
                      >
                        <Heart
                          className={`h-3.5 w-3.5 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={() => void handleToggleOffline(doc)}
                        hidden={doc.isRemote}
                        title={doc.offlineAvailable ? 'ऑफलाइन सज्ज' : 'ऑफलाइन जतन करा'}
                        aria-label={
                          doc.offlineAvailable
                            ? `${doc.title} ऑफलाइन सज्ज`
                            : `${doc.title} ऑफलाइन जतन करा`
                        }
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition ${
                          doc.offlineAvailable
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-100'
                        }`}
                      >
                        <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {reorderScope === 'all' ? (
                        <>
                          <button
                            type="button"
                            data-no-drag="true"
                            disabled={idx === 0}
                            onClick={() => handleShiftItem('all', doc.id, -1)}
                            title="आधी घ्या"
                            aria-label={`${doc.title} आधी घ्या`}
                            className="inline-flex h-7 w-6 items-center justify-center rounded border border-amber-300 bg-white text-amber-900 disabled:opacity-35"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            data-no-drag="true"
                            disabled={idx === filteredDocs.length - 1}
                            onClick={() => handleShiftItem('all', doc.id, 1)}
                            title="पुढे घ्या"
                            aria-label={`${doc.title} पुढे घ्या`}
                            className="inline-flex h-7 w-6 items-center justify-center rounded border border-amber-300 bg-white text-amber-900 disabled:opacity-35"
                          >
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </>
                      ) : (
                        <>
                          {canManage && (
                            <button
                              type="button"
                              data-no-drag="true"
                              onClick={() => openEditDoc(doc)}
                              title="संपादित करा"
                              aria-label={`${doc.title} संपादित करा`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#D7AD52] bg-[#FFFBF2] text-[#7A231D] transition hover:bg-amber-100"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          {canManage && !doc.isBuiltIn && (
                            <button
                              type="button"
                              data-no-drag="true"
                              onClick={() => void handleDelete(doc)}
                              title="हटवा"
                              aria-label={`${doc.title} हटवा`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-red-200 bg-red-50 text-red-700 transition hover:bg-red-100"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3 ${
              draggingId && draggingRef.current?.scope === 'all' ? 'select-none' : ''
            }`}
          >
            {filteredDocs.map((doc, idx) => {
              const hasCoverImage = isSafeCoverImageUrl(doc.coverImageUrl);
              const hasCustomTheme = Boolean(doc.coverTheme && doc.coverTheme !== 'cream');
              const themeMeta = getBhajanCoverThemeMeta(doc.coverTheme);
              const isFav = favoriteSet.has(doc.id);
              const isDragging = draggingId === doc.id && draggingRef.current?.scope === 'all';
              return (
                <article
                  key={doc.id}
                  data-bhajan-order-id={doc.id}
                  data-order-scope="all"
                  onPointerDown={(e) => startLongPress('all', doc.id, e)}
                  onContextMenu={(e) => {
                    if (reorderScope === 'all' || draggingRef.current) {
                      e.preventDefault();
                    }
                  }}
                  className={`flex flex-col justify-between overflow-hidden rounded-xl border bg-white shadow-sm transition ${
                    isDragging
                      ? 'z-10 scale-[1.02] border-maroon ring-2 ring-maroon shadow-lg select-none touch-none'
                      : reorderScope === 'all'
                        ? 'border-amber-400/90 ring-1 ring-amber-200 select-none'
                        : 'border-gold-light/80'
                  }`}
                >
                  {(hasCoverImage || hasCustomTheme) && (
                    <div
                      className={`relative h-28 w-full overflow-hidden border-b border-gold-light/60 ${
                        hasCoverImage
                          ? 'bg-[#3B1810]'
                          : `bg-gradient-to-r ${themeMeta.cardStripClass}`
                      }`}
                    >
                      {hasCoverImage ? (
                        <>
                          <img
                            src={doc.coverImageUrl}
                            alt={`${doc.title} मुखपृष्ठ`}
                            draggable={false}
                            className="h-full w-full object-cover"
                          />
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent"
                          />
                        </>
                      ) : null}
                      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 px-3.5 py-2.5">
                        <span
                          className={`truncate text-sm font-bold ${
                            hasCoverImage ? 'text-[#FFF9EC]' : ''
                          }`}
                        >
                          {doc.title}
                        </span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            hasCoverImage
                              ? 'bg-black/45 text-[#FFE59A] backdrop-blur-sm'
                              : 'bg-white/25 text-current'
                          }`}
                        >
                          {doc.category}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-bold text-maroon break-words">{doc.title}</h4>
                        <span className="shrink-0 rounded-md border border-stone-200 bg-cream px-2 py-0.5 text-[11px] font-semibold text-maroon">
                          {doc.isBuiltIn ? 'अंगभूत' : doc.fileType}
                        </span>
                      </div>
                      <p className="text-sm text-[#6B4E3B] line-clamp-2">&ldquo;{doc.firstLine}&rdquo;</p>
                      <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                        <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-900">
                          {doc.language}
                        </span>
                        <span className="rounded bg-stone-100 px-2 py-0.5 text-stone-700">
                          {doc.category}
                        </span>
                        {!doc.isBuiltIn && (
                          <span className="rounded bg-stone-50 px-2 py-0.5 text-stone-500 tabular-nums">
                            {formatBhajanFileSize(doc.fileSizeBytes)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2.5">
                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={() => setActiveDoc(doc)}
                        className="inline-flex items-center gap-1 rounded-lg bg-maroon px-3 py-1.5 text-xs font-medium text-[#FFF9EC] hover:bg-[#5c1618]"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>वाचा</span>
                      </button>
                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={() => toggleFavorite(doc)}
                        aria-pressed={isFav}
                        aria-label={
                          isFav
                            ? `${doc.title} आवडत्या यादीतून काढा`
                            : `${doc.title} आवडत्या फोल्डरमध्ये जोडा`
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                          isFav
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : 'border-stone-300 bg-white text-stone-700 hover:bg-rose-50'
                        }`}
                      >
                        <Heart
                          className={`h-3.5 w-3.5 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{isFav ? 'आवडते' : 'आवडते करा'}</span>
                      </button>
                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={() => void handleToggleOffline(doc)}
                        hidden={doc.isRemote}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                          doc.offlineAvailable
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        <DownloadCloud className="h-3.5 w-3.5" />
                        <span>{doc.offlineAvailable ? 'ऑफलाइन सज्ज' : 'ऑफलाइन'}</span>
                      </button>
                      {reorderScope === 'all' && (
                        <div className="ml-auto flex items-center gap-1">
                          <button
                            type="button"
                            data-no-drag="true"
                            disabled={idx === 0}
                            onClick={() => handleShiftItem('all', doc.id, -1)}
                            aria-label={`${doc.title} आधी घ्या`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-amber-300 bg-amber-50 text-amber-900 disabled:opacity-35"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            data-no-drag="true"
                            disabled={idx === filteredDocs.length - 1}
                            onClick={() => handleShiftItem('all', doc.id, 1)}
                            aria-label={`${doc.title} पुढे घ्या`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-amber-300 bg-amber-50 text-amber-900 disabled:opacity-35"
                          >
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      {reorderScope !== 'all' && canManage && (
                        <button
                          type="button"
                          data-no-drag="true"
                          onClick={() => openEditDoc(doc)}
                          aria-label={`${doc.title} संपादित करा`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D7AD52] bg-[#FFFBF2] px-2.5 py-1.5 text-xs font-medium text-[#7A231D] hover:bg-amber-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>संपादित करा</span>
                        </button>
                      )}
                      {reorderScope !== 'all' && canManage && !doc.isBuiltIn && (
                        <button
                          type="button"
                          data-no-drag="true"
                          onClick={() => void handleDelete(doc)}
                          aria-label={`${doc.title} हटवा`}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>हटवा</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Unicode Reader Modal */}
      <Modal
        isOpen={Boolean(activeDoc)}
        onClose={() => setActiveDoc(null)}
        title={activeDoc?.title ?? 'भजन वाचन'}
        maxWidthClass="max-w-3xl"
      >
        {activeDoc && (
          <div
            data-no-pull-refresh
            onTouchStart={handleReaderTouchStart}
            onTouchEnd={handleReaderTouchEnd}
            className="page-flip-stage space-y-4 overflow-x-hidden"
          >
            <div
              key={activeDoc.id}
              data-testid="bhajan-reader-page"
              className={`space-y-4 rounded-xl ${getFlipClassName(readerFlipDir, 'book')}`}
            >
            {(isSafeCoverImageUrl(activeDoc.coverImageUrl) ||
              (activeDoc.coverTheme && activeDoc.coverTheme !== 'cream')) && (
              <div
                className={`relative overflow-hidden rounded-xl border px-4 py-5 ${
                  isSafeCoverImageUrl(activeDoc.coverImageUrl)
                    ? 'border-[#D7AD52] bg-[#3B1810]'
                    : getBhajanCoverThemeMeta(activeDoc.coverTheme).bannerClass
                }`}
              >
                {isSafeCoverImageUrl(activeDoc.coverImageUrl) && (
                  <>
                    <img
                      src={activeDoc.coverImageUrl}
                      alt={`${activeDoc.title} मुखपृष्ठ`}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-r from-[#2D0E0E]/85 via-[#4A1A13]/60 to-transparent"
                    />
                  </>
                )}
                <div className="relative z-10">
                  <p
                    className={`text-lg font-bold ${
                      isSafeCoverImageUrl(activeDoc.coverImageUrl)
                        ? 'text-[#FFF9EC]'
                        : getBhajanCoverThemeMeta(activeDoc.coverTheme).textClass
                    }`}
                  >
                    {activeDoc.title}
                  </p>
                  <p
                    className={`mt-0.5 text-xs ${
                      isSafeCoverImageUrl(activeDoc.coverImageUrl)
                        ? 'text-[#FDECC8]'
                        : getBhajanCoverThemeMeta(activeDoc.coverTheme).subTextClass
                    }`}
                  >
                    {activeDoc.firstLine}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2 text-xs text-stone-600">
                <span className="rounded bg-cream border border-gold-light px-2 py-0.5 font-medium text-maroon">
                  {activeDoc.language}
                </span>
                <span className="rounded bg-stone-100 px-2 py-0.5">{activeDoc.category}</span>
                {!activeDoc.isBuiltIn && (
                  <span className="rounded bg-stone-100 px-2 py-0.5 tabular-nums">
                    {activeDoc.fileName} ({formatBhajanFileSize(activeDoc.fileSizeBytes)})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleFavorite(activeDoc)}
                  aria-pressed={favoriteSet.has(activeDoc.id)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    favoriteSet.has(activeDoc.id)
                      ? 'border-rose-300 bg-rose-50 text-rose-700'
                      : 'border-stone-300 bg-white text-stone-700 hover:border-rose-200 hover:bg-rose-50'
                  }`}
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${
                      favoriteSet.has(activeDoc.id) ? 'fill-rose-500 text-rose-500' : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span>{favoriteSet.has(activeDoc.id) ? 'आवडत्यात आहे' : 'आवडते करा'}</span>
                </button>
                {canManage && activeDoc.isRemote && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadDoc(activeDoc)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <DownloadCloud className="h-3.5 w-3.5" />
                    <span>Admin / Co-Admin डाउनलोड</span>
                  </button>
                )}
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openEditDoc(activeDoc)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D7AD52] bg-[#FFFBF2] px-3 py-1.5 text-xs font-semibold text-[#7A231D] hover:bg-amber-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>संपादित करा / मुखपृष्ठ</span>
                  </button>
                )}
              </div>
            </div>
            {activeDoc.unicodeText ? (
              <div className="rounded-xl border border-gold-light/70 bg-[#FFFCF5] p-4 whitespace-pre-line text-base leading-relaxed text-[#3B2111]">
                {activeDoc.unicodeText}
              </div>
            ) : activeDoc.isRemote ? (
              <BhajanDocumentViewer document={activeDoc} />
            ) : (
              <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center text-sm text-stone-600">
                या दस्तऐवजाची पहिली ओळ: <strong>&ldquo;{activeDoc.firstLine}&rdquo;</strong>
                <p className="mt-2 text-xs text-stone-500">
                  या स्थानिक नोंदीसाठी पूर्ण Unicode मजकूर जोडलेला नाही.
                </p>
              </div>
            )}
            </div>

            {readerList.length > 1 && activeDocIndex >= 0 && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#D7AD52]/70 bg-[#FFF7E7] px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => flipReaderTo('prev')}
                  disabled={activeDocIndex <= 0}
                  data-testid="bhajan-flip-prev-btn"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#D7AD52] bg-white px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-cream disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>मागील भजन</span>
                </button>
                <div className="text-center">
                  <span className="inline-block rounded-md bg-white/90 px-2.5 py-0.5 text-xs font-bold text-maroon tabular-nums border border-gold-light/70">
                    {toDevanagariDigits(activeDocIndex + 1)} / {toDevanagariDigits(readerList.length)}
                  </span>
                  <p className="mt-0.5 hidden text-[10.5px] text-[#6B4E3B] sm:block">
                    पान उलटण्यासाठी स्वाइप करा
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => flipReaderTo('next')}
                  disabled={activeDocIndex >= readerList.length - 1}
                  data-testid="bhajan-flip-next-btn"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-maroon px-3.5 py-1.5 text-xs font-semibold text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>पुढील भजन</span>
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Admin / Co-Admin Bhajan Sangrah Main Cover Page Edit Modal */}
      {canManage && (
        <Modal
          isOpen={coverModalOpen}
          onClose={() => setCoverModalOpen(false)}
          title="भजन संग्रह मुखपृष्ठ संपादित करा"
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleSaveCollectionCover} className="space-y-4">
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  मुखपृष्ठ शीर्षक
                </label>
                <input
                  type="text"
                  required
                  value={coverDraftTitle}
                  onChange={(e) => setCoverDraftTitle(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="भजन संग्रह"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  मुखपृष्ठ उपशीर्षक / माहिती
                </label>
                <textarea
                  rows={2}
                  value={coverDraftSubtitle}
                  onChange={(e) => setCoverDraftSubtitle(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="भजन, आरती, स्तोत्र आणि सुंदरकांड वाचन..."
                />
              </div>
            </div>

            <BhajanCoverEditor
              previewTitle={coverDraftTitle}
              previewSubtitle={coverDraftSubtitle}
              theme={coverDraftTheme}
              imageUrl={coverDraftImageUrl}
              onThemeChange={setCoverDraftTheme}
              onImageUrlChange={setCoverDraftImageUrl}
              onResetAll={handleResetCollectionCover}
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCoverModalOpen(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618]"
              >
                <Save className="h-4 w-4" />
                <span>मुखपृष्ठ जतन करा</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Admin / Co-Admin Edit Bhajan + Cover Modal */}
      {canManage && editingDoc && (
        <Modal
          isOpen={Boolean(editingDoc)}
          onClose={() => !savingEdit && setEditingDoc(null)}
          title={`संपादित करा: ${editingDoc.title}`}
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={(e) => void handleEditSubmit(e)} className="space-y-4">
            {editError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs sm:text-sm text-red-700">
                {editError}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  शीर्षक *
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  पहिली ओळ *
                </label>
                <input
                  type="text"
                  required
                  value={editFirstLine}
                  onChange={(e) => setEditFirstLine(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">भाषा</label>
                <select
                  value={editLanguage}
                  onChange={(e) => setEditLanguage(e.target.value as BhajanLanguage)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">वर्ग</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as BhajanCategory)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  संपूर्ण Unicode मजकूर
                </label>
                <textarea
                  rows={6}
                  value={editUnicodeText}
                  onChange={(e) => setEditUnicodeText(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm leading-relaxed"
                  placeholder="मंजूर मराठी/हिंदी/संस्कृत Unicode मजकूर..."
                />
              </div>
            </div>

            <BhajanCoverEditor
              previewTitle={editTitle}
              previewSubtitle={editFirstLine}
              theme={editCoverTheme}
              imageUrl={editCoverImageUrl}
              onThemeChange={setEditCoverTheme}
              onImageUrlChange={setEditCoverImageUrl}
              onResetAll={() => {
                setEditCoverTheme('cream');
                setEditCoverImageUrl(undefined);
              }}
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingDoc(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{savingEdit ? 'जतन होत आहे…' : 'बदल जतन करा'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Admin / Co-Admin Upload Modal */}
      {canManage && (
        <Modal
          isOpen={uploadOpen}
          onClose={() => !uploading && setUploadOpen(false)}
          title="नवीन भजन / दस्तऐवज जोडा (PDF / Word ≤ 50 MB)"
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={(e) => void handleUploadSubmit(e)} className="space-y-4">
            {uploadError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs sm:text-sm text-red-700">
                {uploadError}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  भजन / दस्तऐवजाचे शीर्षक *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="उदा. श्री हनुमान चालीसा"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  पहिली ओळ (शोधासाठी) *
                </label>
                <input
                  type="text"
                  required
                  value={firstLine}
                  onChange={(e) => setFirstLine(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="उदा. श्रीगुरु चरन सरोज रज..."
                />
              </div>

              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">भाषा</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as BhajanLanguage)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">वर्ग</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as BhajanCategory)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  फाइल निवडा (PDF, DOC किंवा DOCX · कमाल 50 MB) *
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (!file) {
                      setSelectedFile(null);
                      return;
                    }
                    const res = validateBhajanFile(file);
                    if (!res.valid) {
                      setUploadError(res.error ?? 'अवैध फाइल.');
                      setSelectedFile(null);
                      e.currentTarget.value = '';
                      return;
                    }
                    setUploadError('');
                    setSelectedFile(file);
                  }}
                  className="block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                />
                {selectedFile && (
                  <p className="mt-1 text-xs text-emerald-700 tabular-nums">
                    निवडलेली फाइल: {selectedFile.name} ({formatBhajanFileSize(selectedFile.size)})
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  Unicode मजकूर (वाचन व शोधासाठी — ऐच्छिक)
                </label>
                <textarea
                  rows={4}
                  value={unicodeText}
                  onChange={(e) => setUnicodeText(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="मंजूर मराठी/हिंदी/संस्कृत Unicode मजकूर येथे पेस्ट करा…"
                />
              </div>

              <div className="sm:col-span-2">
                <BhajanCoverEditor
                  previewTitle={title}
                  previewSubtitle={firstLine}
                  theme={uploadCoverTheme}
                  imageUrl={uploadCoverImageUrl}
                  onThemeChange={setUploadCoverTheme}
                  onImageUrlChange={setUploadCoverImageUrl}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadOpen(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                <span>{uploading ? 'जोडत आहे…' : 'संग्रहात जोडा'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default BhajanCollection;
