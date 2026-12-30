import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Image as ImageIcon,
  Info,
  Maximize2,
  Minimize2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sun,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { BhajanCoverEditor } from './BhajanCoverEditor';
import { getFlipClassName, getFlipDirection, type FlipDirection } from '../../utils/pageFlip';
import {
  clampReaderFontSize,
  filterSundarkandVerses,
  getBhajanCoverThemeMeta,
  isSafeCoverImageUrl,
  toggleBookmarkList,
  type BhajanCoverTheme,
  type SundarkandSourcePackage,
  type SundarkandVerse,
} from '../../utils/bhajan';
import {
  DEFAULT_SUNDARKAND_COVER,
  sundarkandReaderService,
  type SundarkandCoverMeta,
  type SundarkandReaderPreferences,
  type SundarkandVerseOverrideMap,
} from '../../services/sundarkandReaderService';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

const SECTION_LABELS: Record<'ALL' | SundarkandVerse['section'], string> = {
  ALL: 'सर्व',
  SHLOKA: 'श्लोक',
  DOHA: 'दोहा / सोरठा',
  SORATHA: 'सोरठा',
  CHAUPAI: 'चौपाई',
  CHHAND: 'छंद',
};

const SHORT_SECTION_LABELS: Record<SundarkandVerse['section'], string> = {
  SHLOKA: 'श्लोक',
  DOHA: 'दोहा',
  SORATHA: 'सोरठा',
  CHAUPAI: 'चौपाई',
  CHHAND: 'छंद',
};

interface SundarkandReaderProps {
  canManageSource: boolean;
}

export const SundarkandReader: React.FC<SundarkandReaderProps> = ({ canManageSource }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const [source, setSource] = useState<SundarkandSourcePackage | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<SundarkandReaderPreferences>(() =>
    sundarkandReaderService.loadPreferences()
  );
  const [isExpanded, setIsExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | SundarkandVerse['section']>('ALL');
  const [currentPage, setCurrentPage] = useState(0);
  const prevPageRef = useRef(0);
  const pageFlipDirRef = useRef<FlipDirection>('none');
  if (prevPageRef.current !== currentPage) {
    pageFlipDirRef.current = getFlipDirection(prevPageRef.current, currentPage);
    prevPageRef.current = currentPage;
  }
  const [pendingJumpVerseId, setPendingJumpVerseId] = useState<string | null>(null);
  const pageTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockStatus, setWakeLockStatus] = useState('');
  const [showBookmarks, setShowBookmarks] = useState(false);

  // Editable cover photo / metadata (Admin / Co-Admin)
  const [cover, setCover] = useState<SundarkandCoverMeta>(() => sundarkandReaderService.loadCover());
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [coverDraftTitle, setCoverDraftTitle] = useState('');
  const [coverDraftSubtitle, setCoverDraftSubtitle] = useState('');
  const [coverDraftTheme, setCoverDraftTheme] = useState<BhajanCoverTheme>('cream');
  const [coverDraftImageUrl, setCoverDraftImageUrl] = useState<string | undefined>(undefined);

  // Editable verse text / meaning (Admin / Co-Admin)
  const [verseOverrides, setVerseOverrides] = useState<SundarkandVerseOverrideMap>(() =>
    sundarkandReaderService.loadVerseOverrides(),
  );
  const [editingVerse, setEditingVerse] = useState<SundarkandVerse | null>(null);
  const [editVerseText, setEditVerseText] = useState('');
  const [editVerseMeaning, setEditVerseMeaning] = useState('');
  const [editNotice, setEditNotice] = useState('');

  const updatePrefs = useCallback((updater: (prev: SundarkandReaderPreferences) => SundarkandReaderPreferences) => {
    setPrefs((prev) => {
      const next = updater(prev);
      sundarkandReaderService.savePreferences(next);
      return next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    sundarkandReaderService
      .loadApprovedSource()
      .then((res) => {
        if (!active) return;
        setSource(res.source);
        setBackendConnected(res.backendConnected);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // Ignore release errors.
      }
      wakeLockRef.current = null;
    }
    setWakeLockActive(false);
  }, []);

  const toggleWakeLock = async () => {
    if (wakeLockActive) {
      await releaseWakeLock();
      setWakeLockStatus('स्क्रीन जागी ठेवणे बंद केले.');
      return;
    }
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) {
      setWakeLockStatus('या ब्राउझरमध्ये स्क्रीन जागी ठेवण्याची सुविधा उपलब्ध नाही.');
      return;
    }
    try {
      wakeLockRef.current = await nav.wakeLock.request('screen');
      setWakeLockActive(true);
      setWakeLockStatus('पठणादरम्यान स्क्रीन जागी राहील.');
    } catch {
      setWakeLockActive(false);
      setWakeLockStatus('स्क्रीन जागी ठेवता आली नाही.');
    }
  };

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && wakeLockRef.current) {
        void releaseWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void releaseWakeLock();
    };
  }, [releaseWakeLock]);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Fallback CSS state still toggles below.
      }
      setIsFullscreen(false);
      return;
    }
    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen();
        setIsFullscreen(true);
        return;
      } catch {
        // Fallback to overlay fullscreen mode.
      }
    }
    setIsFullscreen((prev) => !prev);
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const filteredVerses = useMemo(() => {
    if (!source) return [];
    return filterSundarkandVerses(source.verses, query, sectionFilter);
  }, [source, query, sectionFilter]);

  const versesPerPage = 1;
  const totalPages = Math.max(1, Math.ceil(filteredVerses.length / versesPerPage));
  const currentVerse = filteredVerses[currentPage] ?? null;
  const prevVerse = currentPage > 0 ? filteredVerses[currentPage - 1] ?? null : null;
  const nextVerse = currentPage < filteredVerses.length - 1 ? filteredVerses[currentPage + 1] ?? null : null;
  const prevLabel =
    sectionFilter === 'DOHA' || prevVerse?.section === 'DOHA'
      ? 'मागील दोहा'
      : prevVerse
        ? `मागील ${SHORT_SECTION_LABELS[prevVerse.section]}`
        : 'मागील';
  const nextLabel =
    sectionFilter === 'DOHA' || nextVerse?.section === 'DOHA'
      ? 'पुढील दोहा'
      : nextVerse
        ? `पुढील ${SHORT_SECTION_LABELS[nextVerse.section]}`
        : 'पुढील';

  useEffect(() => {
    if (pendingJumpVerseId) return;
    setCurrentPage(0);
  }, [query, sectionFilter, pendingJumpVerseId]);

  useEffect(() => {
    if (!pendingJumpVerseId) return;
    const idx = filteredVerses.findIndex((v) => v.id === pendingJumpVerseId);
    if (idx >= 0) {
      setCurrentPage(idx);
    }
    setPendingJumpVerseId(null);
  }, [filteredVerses, pendingJumpVerseId]);

  useEffect(() => {
    if (currentPage >= totalPages) setCurrentPage(Math.max(0, totalPages - 1));
  }, [currentPage, totalPages]);

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
    setCurrentPage(clamped);
    const target = filteredVerses[clamped];
    if (target) {
      updatePrefs((prev) => ({ ...prev, lastVerseId: target.id }));
    }
  };

  const handleExpandToggle = async () => {
    if (isExpanded) {
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore fullscreen exit errors.
        }
      }
      setIsFullscreen(false);
      await releaseWakeLock();
      setIsExpanded(false);
      return;
    }
    setIsExpanded(true);
    if (prefs.lastVerseId && source?.verses.some((v) => v.id === prefs.lastVerseId)) {
      const idx = filteredVerses.findIndex((v) => v.id === prefs.lastVerseId);
      if (idx >= 0) setCurrentPage(idx);
    }
  };

  const handleJumpToBookmark = (verseId: string) => {
    const directIdx = filteredVerses.findIndex((v) => v.id === verseId);
    if (directIdx >= 0) {
      setCurrentPage(directIdx);
    } else {
      setSectionFilter('ALL');
      setQuery('');
      setPendingJumpVerseId(verseId);
    }
    updatePrefs((prev) => ({ ...prev, lastVerseId: verseId }));
    setShowBookmarks(false);
  };

  const handlePageTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (touch) pageTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handlePageTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = pageTouchStartRef.current;
    pageTouchStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      goToPage(currentPage + (dx < 0 ? 1 : -1));
    }
  };

  const handleToggleBookmark = (verse: SundarkandVerse) => {
    updatePrefs((prev) => ({
      ...prev,
      bookmarks: toggleBookmarkList(prev.bookmarks, verse),
      lastVerseId: verse.id,
    }));
  };

  const openCoverEditor = () => {
    if (!canManageSource) return;
    setCoverDraftTitle(cover.title);
    setCoverDraftSubtitle(cover.subtitle);
    setCoverDraftTheme(cover.theme);
    setCoverDraftImageUrl(cover.imageUrl);
    setCoverModalOpen(true);
  };

  const handleSaveCover = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSource) return;
    const saved = sundarkandReaderService.saveCover({
      title: coverDraftTitle,
      subtitle: coverDraftSubtitle,
      theme: coverDraftTheme,
      imageUrl: coverDraftImageUrl,
    });
    setCover(saved);
    setCoverModalOpen(false);
    setEditNotice('सुंदरकांड वाचकाचे मुखपृष्ठ अद्ययावत केले.');
    window.setTimeout(() => setEditNotice(''), 3000);
  };

  const handleResetCoverDraft = () => {
    setCoverDraftTitle(DEFAULT_SUNDARKAND_COVER.title);
    setCoverDraftSubtitle(DEFAULT_SUNDARKAND_COVER.subtitle);
    setCoverDraftTheme(DEFAULT_SUNDARKAND_COVER.theme);
    setCoverDraftImageUrl(undefined);
  };

  const openVerseEditor = (verse: SundarkandVerse) => {
    if (!canManageSource) return;
    setEditingVerse(verse);
    setEditVerseText(verse.text);
    setEditVerseMeaning(verse.meaning ?? '');
  };

  const reloadSource = async () => {
    const res = await sundarkandReaderService.loadApprovedSource();
    setSource(res.source);
    setBackendConnected(res.backendConnected);
  };

  const handleSaveVerse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSource || !editingVerse || !editVerseText.trim()) return;
    const nextOverrides = sundarkandReaderService.saveVerseOverride(editingVerse.id, {
      text: editVerseText,
      meaning: editVerseMeaning,
    });
    setVerseOverrides(nextOverrides);
    await reloadSource();
    setEditingVerse(null);
    setEditNotice(`${SHORT_SECTION_LABELS[editingVerse.section]} ${editingVerse.number} अद्ययावत केले.`);
    window.setTimeout(() => setEditNotice(''), 3000);
  };

  const handleResetVerse = async () => {
    if (!canManageSource || !editingVerse) return;
    const nextOverrides = sundarkandReaderService.clearVerseOverride(editingVerse.id);
    setVerseOverrides(nextOverrides);
    await reloadSource();
    setEditingVerse(null);
    setEditNotice('मूळ पाठ पूर्ववत केला.');
    window.setTimeout(() => setEditNotice(''), 3000);
  };

  const coverThemeMeta = getBhajanCoverThemeMeta(cover.theme);
  const hasCoverImage = isSafeCoverImageUrl(cover.imageUrl);
  const isCustomDarkCover = hasCoverImage || cover.theme !== 'cream';

  return (
    <section
      ref={containerRef}
      id="sundarkand-reader"
      aria-labelledby="sundarkand-reader-heading"
      className={`rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-br from-[#FFF9EC] via-[#FFFDF7] to-[#F8EBD0] shadow-sm transition overflow-hidden ${
        isFullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto rounded-none p-4 sm:p-6'
          : ''
      }`}
    >
      {/* Header / Cover Strip — compact single row when collapsed */}
      <div
        className={`relative overflow-hidden ${
          hasCoverImage
            ? 'bg-[#3B1810]'
            : cover.theme !== 'cream'
              ? coverThemeMeta.bannerClass.replace(/border-[^\s]+/g, '')
              : ''
        } ${
          isExpanded
            ? 'border-b border-gold-light/70 px-3.5 py-3 sm:px-4'
            : 'px-3 py-2.5 sm:px-4 sm:py-3'
        }`}
      >
        {hasCoverImage && (
          <>
            <img
              src={cover.imageUrl}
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

        <div className="relative z-10 flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-sm ${
                isCustomDarkCover
                  ? 'border border-[#F5D37A]/70 bg-white/15 text-[#FFE59A]'
                  : 'bg-maroon text-[#FFF9EC]'
              }`}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3
                  id="sundarkand-reader-heading"
                  className={`truncate text-sm font-bold leading-tight sm:text-base ${
                    isCustomDarkCover ? 'text-[#FFF9EC]' : 'text-maroon'
                  }`}
                >
                  {cover.title}
                </h3>
                {source && (
                  <span
                    className={`hidden shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold sm:inline-block ${
                      isCustomDarkCover
                        ? 'border-emerald-300/60 bg-emerald-950/60 text-emerald-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    ऑफलाइन उपलब्ध
                  </span>
                )}
              </div>
              <p
                className={`mt-0.5 truncate text-[11px] leading-tight sm:text-xs ${
                  isCustomDarkCover ? 'text-[#FDECC8]' : 'text-[#6B4E3B]'
                }`}
              >
                {cover.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!isExpanded && prefs.bookmarks.length > 0 && (
              <span
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-semibold tabular-nums ${
                  isCustomDarkCover
                    ? 'border-[#F5D37A]/60 bg-black/25 text-[#FFF9EC]'
                    : 'border-gold-light bg-white text-maroon'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                {prefs.bookmarks.length}
              </span>
            )}

            {canManageSource && (
              <button
                type="button"
                onClick={openCoverEditor}
                title="मुखपृष्ठ व कव्हर फोटो संपादित करा"
                aria-label="सुंदरकांड मुखपृष्ठ संपादित करा"
                className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition ${
                  isCustomDarkCover
                    ? 'border-[#F5D37A]/70 bg-white/15 text-[#FFF9EC] hover:bg-white/25'
                    : 'border-[#D7AD52] bg-[#FFFBF2] text-[#7A231D] hover:bg-amber-100'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">संपादित करा</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleExpandToggle()}
              aria-expanded={isExpanded}
              className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-3 text-xs font-semibold shadow-sm transition ${
                isCustomDarkCover
                  ? 'bg-[#FFE59A] text-[#5C1618] hover:bg-[#F7D774]'
                  : 'bg-maroon text-[#FFF9EC] hover:bg-[#5c1618]'
              }`}
            >
              <span>
                {isExpanded
                  ? 'लपवा'
                  : prefs.lastVerseId
                    ? 'सुरू ठेवा'
                    : 'वाचन करा'}
              </span>
              {isExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      <div className={isExpanded ? 'space-y-3 p-3.5 sm:p-4' : ''}>
        {editNotice && (
          <p
            role="status"
            className={`${isExpanded ? '' : 'mx-3 my-2'} rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900`}
          >
            {editNotice}
          </p>
        )}

        {isExpanded && (
          <>
            {/* Compact Controls Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-light/70 bg-white/80 px-2.5 py-1.5">
              <div className="inline-flex items-center overflow-hidden rounded-lg border border-gold-light bg-white">
                <button
                  type="button"
                  onClick={() =>
                    updatePrefs((prev) => ({
                      ...prev,
                      fontSize: clampReaderFontSize(prev.fontSize - 2),
                    }))
                  }
                  aria-label="अक्षर आकार लहान करा"
                  className="inline-flex h-7 items-center gap-0.5 px-2 text-xs font-semibold text-maroon hover:bg-cream-deep"
                >
                  <Minus className="h-3 w-3" />
                  <span>A-</span>
                </button>
                <span className="border-x border-gold-light/70 px-2 text-[11px] font-semibold text-[#6B4E3B] tabular-nums">
                  {prefs.fontSize}px
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updatePrefs((prev) => ({
                      ...prev,
                      fontSize: clampReaderFontSize(prev.fontSize + 2),
                    }))
                  }
                  aria-label="अक्षर आकार मोठा करा"
                  className="inline-flex h-7 items-center gap-0.5 px-2 text-xs font-semibold text-maroon hover:bg-cream-deep"
                >
                  <Plus className="h-3 w-3" />
                  <span>A+</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void toggleWakeLock()}
                  aria-pressed={wakeLockActive}
                  title="पठणादरम्यान स्क्रीन जागी ठेवा"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition ${
                    wakeLockActive
                      ? 'border-amber-500 bg-amber-100 text-amber-950'
                      : 'border-gold-light bg-white text-maroon hover:bg-cream-deep'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{wakeLockActive ? 'स्क्रीन सुरू' : 'स्क्रीन जागी'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowBookmarks((prev) => !prev)}
                  aria-pressed={showBookmarks}
                  title="जतन केलेले बुकमार्क्स"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition ${
                    showBookmarks
                      ? 'border-maroon bg-maroon text-[#FFF9EC]'
                      : 'border-gold-light bg-white text-maroon hover:bg-cream-deep'
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="tabular-nums">{prefs.bookmarks.length}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? 'पूर्ण स्क्रीन बंद करा' : 'पूर्ण स्क्रीन वाचन'}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-gold-light bg-white px-2 text-[11px] font-medium text-maroon hover:bg-cream-deep"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">{isFullscreen ? 'बंद' : 'पूर्ण स्क्रीन'}</span>
                </button>
              </div>
            </div>
        {wakeLockStatus && (
          <p role="status" className="text-xs text-[#6B4E3B]">
            {wakeLockStatus}
          </p>
        )}

        {/* Search & Section Nav */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-700" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="दोहा / चौपाई क्रमांक किंवा शब्द शोधा…"
              aria-label="सुंदरकांड शोधा"
              className="w-full rounded-lg border border-gold-light bg-white pl-9 pr-3 py-2 text-sm focus:border-maroon focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'SHLOKA', 'DOHA', 'CHAUPAI', 'CHHAND'] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSectionFilter(sec)}
                aria-pressed={sectionFilter === sec}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  sectionFilter === sec
                    ? 'bg-maroon text-[#FFF9EC]'
                    : 'border border-gold-light bg-white text-maroon hover:bg-cream-deep'
                }`}
              >
                {SECTION_LABELS[sec]}
              </button>
            ))}
          </div>
        </div>

        {/* Bookmarks Drawer */}
        {showBookmarks && (
          <div className="rounded-xl border border-gold-light bg-white p-3.5 space-y-2">
            <h4 className="text-sm font-bold text-maroon">जतन केलेले बुकमार्क्स</h4>
            {prefs.bookmarks.length === 0 ? (
              <p className="text-xs text-stone-500">अद्याप कोणताही दोहा किंवा चौपाई बुकमार्क केलेला नाही.</p>
            ) : (
              <ul className="space-y-2">
                {prefs.bookmarks.map((bm) => (
                  <li key={bm.verseId}>
                    <button
                      type="button"
                      onClick={() => handleJumpToBookmark(bm.verseId)}
                      className="flex w-full items-start justify-between gap-2 rounded-lg border border-gold-light/60 bg-cream/60 px-3 py-2 text-left text-xs transition hover:border-maroon/40 hover:bg-cream"
                    >
                      <div>
                        <span className="font-semibold text-maroon">
                          {SECTION_LABELS[bm.section]} {bm.number}
                        </span>
                        <p className="mt-0.5 text-stone-700">{bm.excerpt}</p>
                      </div>
                      <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-maroon" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Content Area */}
        {loading ? (
          <p className="py-6 text-center text-sm text-[#6B4E3B]">सुंदरकांड वाचक लोड होत आहे…</p>
        ) : !source || source.verses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D7AD52] bg-white/90 px-4 py-8 text-center space-y-2.5">
            <Info className="mx-auto h-8 w-8 text-amber-700" aria-hidden="true" />
            <h4 className="text-base font-bold text-maroon">
              मंडळ-मंजूर सुंदरकांड मूळ संहिता प्रलंबित आहे
            </h4>
            <p className="mx-auto max-w-2xl text-xs sm:text-sm text-[#6B4E3B] leading-relaxed">
ऑफलाइन मूलपाठ उपलब्ध नाही. कृपया अॅप अद्ययावत करा.
            </p>
            {!backendConnected && (
              <p className="text-[11.5px] text-stone-500">
                वाचन प्राधान्ये (अक्षर आकार: {prefs.fontSize}px, ऑफलाइन स्थिती:{' '}
                सक्रिय) या उपकरणावर सुरक्षितपणे जतन राहतात.
                {canManageSource && ' प्रशासक / Co-Admin मंजूर संहिता backend जोडणीनंतर अद्यतनित करू शकतील.'}
              </p>
            )}
          </div>
        ) : !currentVerse ? (
          <p className="rounded-xl border border-dashed border-gold-light bg-white px-4 py-6 text-center text-sm text-stone-500">
            या शोधाशी जुळणारे दोहा किंवा चौपाई आढळले नाहीत.
          </p>
        ) : (
          <div className="space-y-3" onTouchStart={handlePageTouchStart} onTouchEnd={handlePageTouchEnd}>
            <style>{`@keyframes sundarkandPageIn { from { opacity: .55; transform: translateX(18px); } to { opacity: 1; transform: translateX(0); } } .sundarkand-page-in { animation: sundarkandPageIn 240ms ease-out; } @media (prefers-reduced-motion: reduce) { .sundarkand-page-in { animation: none; } }`}</style>

            {/* Compact Progress & Jump Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D7AD52]/70 bg-[#FFF7E7] px-3 py-2">
              <span className="text-xs font-bold tabular-nums text-[#6B4E3B]">
                {SHORT_SECTION_LABELS[currentVerse.section]} {currentVerse.number} · {currentPage + 1} / {totalPages}
              </span>

              <select
                value={currentPage}
                onChange={(e) => goToPage(Number(e.target.value))}
                aria-label="दोहा किंवा चौपाई निवडा"
                className="h-8 max-w-[190px] rounded-lg border border-[#D7AD52] bg-white px-2 text-xs font-medium text-maroon focus:border-maroon focus:outline-none"
              >
                {filteredVerses.map((v, idx) => (
                  <option key={v.id} value={idx}>
                    {SHORT_SECTION_LABELS[v.section]} {v.number} ({idx + 1}/{totalPages})
                  </option>
                ))}
              </select>
            </div>

            {/* Single Doha / Verse Card */}
            {(() => {
              const verse = currentVerse;
              const isBookmarked = prefs.bookmarks.some((b) => b.verseId === verse.id);
              const isLastRead = prefs.lastVerseId === verse.id;
              return (
                <div className="page-flip-stage overflow-x-hidden" data-no-pull-refresh>
                <div
                  key={verse.id}
                  className={`${getFlipClassName(pageFlipDirRef.current, 'book')} rounded-2xl border-2 border-[#D7AD52] bg-[#FFFCF4] p-2.5 shadow-inner sm:p-4`}
                >
                  <article
                    onClick={() => updatePrefs((prev) => ({ ...prev, lastVerseId: verse.id }))}
                    className={`rounded-xl border bg-white p-4 sm:p-5 shadow-sm transition ${
                      isLastRead ? 'border-maroon ring-1 ring-maroon/20' : 'border-gold-light/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="rounded-md bg-cream px-2.5 py-0.5 text-xs font-semibold text-maroon">
                        {SECTION_LABELS[verse.section]} {verse.number}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {canManageSource && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openVerseEditor(verse);
                            }}
                            aria-label={`${SHORT_SECTION_LABELS[verse.section]} ${verse.number} संपादित करा`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D7AD52] bg-[#FFFBF2] px-2 py-1 text-xs font-medium text-[#7A231D] hover:bg-amber-100"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            <span>संपादित करा</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleBookmark(verse);
                          }}
                          aria-label="बुकमार्क करा"
                          aria-pressed={isBookmarked}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium ${
                            isBookmarked
                              ? 'border-amber-400 bg-amber-50 text-amber-900'
                              : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isBookmarked ? 'बुकमार्क केले' : 'बुकमार्क'}</span>
                        </button>
                      </div>
                    </div>
                    <p
                      className="whitespace-pre-line font-medium text-[#3B2111] leading-relaxed"
                      style={{ fontSize: `${prefs.fontSize}px` }}
                    >
                      {verse.text}
                    </p>
                    {verse.meaning && (
                      <p className="mt-3 border-t border-stone-100 pt-2.5 text-xs sm:text-sm text-[#6B4E3B] leading-relaxed">
                        {verse.meaning}
                      </p>
                    )}
                  </article>
                </div>
                </div>
              );
            })()}

            {/* Previous / Next Doha Controls */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#D7AD52]/70 bg-[#FFF7E7] px-3 py-2.5">
              <button
                type="button"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage === 0}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#D7AD52] bg-white px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-cream disabled:cursor-not-allowed disabled:opacity-40"
                aria-label={prevLabel}
              >
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{prevLabel}</span>
              </button>

              <span className="hidden text-[11px] text-[#6B4E3B] sm:inline">
                स्वाइप करा किंवा बटण वापरा
              </span>

              <button
                type="button"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage >= totalPages - 1}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-maroon px-3.5 py-1.5 text-xs font-semibold text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618] disabled:cursor-not-allowed disabled:opacity-40"
                aria-label={nextLabel}
              >
                <span>{nextLabel}</span>
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
            {source && (
              <p className="text-center text-[10.5px] text-stone-500">
                पाठस्रोत:{' '}
                <a
                  href="https://www.ramcharitmanas.iitk.ac.in/"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  IIT Kanpur Ramcharitmanas संग्रह
                </a>
                .
              </p>
            )}
          </>
        )}
      </div>

      {/* Admin / Co-Admin Sundarkand Cover Photo & Header Edit Modal */}
      {canManageSource && (
        <Modal
          isOpen={coverModalOpen}
          onClose={() => setCoverModalOpen(false)}
          title="सुंदरकांड मुखपृष्ठ व कव्हर फोटो संपादित करा"
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleSaveCover} className="space-y-4">
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  शीर्षक
                </label>
                <input
                  type="text"
                  required
                  value={coverDraftTitle}
                  onChange={(e) => setCoverDraftTitle(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="सुंदरकांड वाचक"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  उपशीर्षक
                </label>
                <input
                  type="text"
                  value={coverDraftSubtitle}
                  onChange={(e) => setCoverDraftSubtitle(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="गोस्वामी तुलसीदास • एका वेळी एक दोहा"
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
              onResetAll={handleResetCoverDraft}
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
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>मुखपृष्ठ जतन करा</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Admin / Co-Admin Edit Current Verse Modal */}
      {canManageSource && editingVerse && (
        <Modal
          isOpen={Boolean(editingVerse)}
          onClose={() => setEditingVerse(null)}
          title={`${SHORT_SECTION_LABELS[editingVerse.section]} ${editingVerse.number} संपादित करा`}
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={(e) => void handleSaveVerse(e)} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                पाठ मजकूर *
              </label>
              <textarea
                rows={5}
                required
                value={editVerseText}
                onChange={(e) => setEditVerseText(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm leading-relaxed"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                अर्थ / टीप (ऐच्छिक)
              </label>
              <textarea
                rows={3}
                value={editVerseMeaning}
                onChange={(e) => setEditVerseMeaning(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm leading-relaxed"
                placeholder="मराठी किंवा हिंदी अर्थ येथे जोडा…"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {verseOverrides[editingVerse.id] ? (
                <button
                  type="button"
                  onClick={() => void handleResetVerse()}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>मूळ पाठ पूर्ववत करा</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingVerse(null)}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
                >
                  रद्द करा
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618]"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>जतन करा</span>
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
};
