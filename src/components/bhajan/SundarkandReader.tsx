import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  DownloadCloud,
  Info,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Search,
  Sun,
} from 'lucide-react';
import {
  clampReaderFontSize,
  filterSundarkandVerses,
  toggleBookmarkList,
  type SundarkandSourcePackage,
  type SundarkandVerse,
} from '../../utils/bhajan';
import {
  sundarkandReaderService,
  type SundarkandReaderPreferences,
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
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | SundarkandVerse['section']>('ALL');
  const [currentPage, setCurrentPage] = useState(0);
  const pageTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockStatus, setWakeLockStatus] = useState('');
  const [showBookmarks, setShowBookmarks] = useState(false);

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

  const versesPerPage = 5;
  const totalPages = Math.max(1, Math.ceil(filteredVerses.length / versesPerPage));
  const paginatedVerses = filteredVerses.slice(
    currentPage * versesPerPage,
    (currentPage + 1) * versesPerPage
  );

  useEffect(() => {
    setCurrentPage(0);
  }, [query, sectionFilter]);

  useEffect(() => {
    if (currentPage >= totalPages) setCurrentPage(Math.max(0, totalPages - 1));
  }, [currentPage, totalPages]);

  const goToPage = (nextPage: number) => {
    setCurrentPage(Math.max(0, Math.min(totalPages - 1, nextPage)));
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

  return (
    <section
      ref={containerRef}
      id="sundarkand-reader"
      aria-labelledby="sundarkand-reader-heading"
      className={`rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-br from-[#FFF9EC] via-[#FFFDF7] to-[#F8EBD0] shadow-md transition ${
        isFullscreen ? 'fixed inset-0 z-50 overflow-y-auto rounded-none p-4 sm:p-6' : 'p-4 sm:p-5'
      }`}
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-gold-light/80 pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <BookOpen className="h-5 w-5 shrink-0 text-maroon" aria-hidden="true" />
              <h3 id="sundarkand-reader-heading" className="text-lg font-bold text-maroon sm:text-xl">
                सुंदरकांड वाचक (Sundarkand Reader)
              </h3>
              {source && (
                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  मूळ पाठ • ऑफलाइन उपलब्ध
                </span>
              )}
            </div>
            <p className="mt-1 text-xs sm:text-[13px] text-[#6B4E3B] leading-relaxed">
              गोस्वामी तुलसीदास रचित अवधी मूलपाठ — मंगलाचरण, चौपाई, दोहा / सोरठा व छंद. शोध, बुकमार्क, अक्षर आकार नियंत्रण आणि ऑफलाइन वाचन.
            </p>
            {source && (
              <p className="mt-1 text-[11px] text-stone-500">
                पाठस्रोत: IIT Kanpur Ramcharitmanas संग्रह. पाठभेद व वर्तनी आवृत्तीनुसार बदलू शकतात.
                {' '}<a href="https://www.ramcharitmanas.iitk.ac.in/" target="_blank" rel="noreferrer" className="underline underline-offset-2">IIT Kanpur स्रोत</a>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                updatePrefs((prev) => ({
                  ...prev,
                  fontSize: clampReaderFontSize(prev.fontSize - 2),
                }))
              }
              aria-label="अक्षर आकार लहान करा"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-gold-light bg-white px-2.5 text-xs font-semibold text-maroon hover:bg-cream-deep"
            >
              <Minus className="h-3.5 w-3.5" />
              <span>A-</span>
            </button>
            <span className="px-1.5 text-xs font-semibold text-[#6B4E3B] tabular-nums">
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
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-gold-light bg-white px-2.5 text-xs font-semibold text-maroon hover:bg-cream-deep"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>A+</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleWakeLock()}
              aria-pressed={wakeLockActive}
              title="पठणादरम्यान स्क्रीन जागी ठेवा"
              className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition ${
                wakeLockActive
                  ? 'border-amber-500 bg-amber-100 text-amber-950'
                  : 'border-gold-light bg-white text-maroon hover:bg-cream-deep'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{wakeLockActive ? 'स्क्रीन सुरू' : 'स्क्रीन जागी ठेवा'}</span>
            </button>

            <button
              type="button"
              disabled
              aria-pressed={true}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-400 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-900"
            >
              <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">ऑफलाइन उपलब्ध</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBookmarks((prev) => !prev)}
              aria-pressed={showBookmarks}
              className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition ${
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
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-gold-light bg-white px-2.5 text-xs font-medium text-maroon hover:bg-cream-deep"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{isFullscreen ? 'बंद करा' : 'पूर्ण स्क्रीन'}</span>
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
                  <li
                    key={bm.verseId}
                    className="flex items-start justify-between gap-2 rounded-lg border border-gold-light/60 bg-cream/60 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-maroon">
                        {SECTION_LABELS[bm.section]} {bm.number}
                      </span>
                      <p className="mt-0.5 text-stone-700">{bm.excerpt}</p>
                    </div>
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
        ) : filteredVerses.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gold-light bg-white px-4 py-6 text-center text-sm text-stone-500">
            या शोधाशी जुळणारे दोहा किंवा चौपाई आढळले नाहीत.
          </p>
        ) : (
          <div className="space-y-3" onTouchStart={handlePageTouchStart} onTouchEnd={handlePageTouchEnd}>
            <style>{`@keyframes sundarkandPageIn { from { opacity: .55; transform: translateX(22px) rotateY(-2deg); } to { opacity: 1; transform: translateX(0) rotateY(0); } } .sundarkand-page-in { animation: sundarkandPageIn 280ms ease-out; } @media (prefers-reduced-motion: reduce) { .sundarkand-page-in { animation: none; } }`}</style>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#D7AD52]/70 bg-[#FFF7E7] px-3 py-2">
              <button type="button" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 0} className="inline-flex items-center gap-1 rounded-lg border border-[#D7AD52] bg-white px-2.5 py-1.5 text-xs font-semibold text-maroon disabled:cursor-not-allowed disabled:opacity-40" aria-label="मागील पान">
                <ChevronLeft className="h-4 w-4" /> मागील
              </button>
              <span className="text-xs font-bold tabular-nums text-[#6B4E3B]">पान {currentPage + 1} / {totalPages}</span>
              <button type="button" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= totalPages - 1} className="inline-flex items-center gap-1 rounded-lg border border-[#D7AD52] bg-white px-2.5 py-1.5 text-xs font-semibold text-maroon disabled:cursor-not-allowed disabled:opacity-40" aria-label="पुढील पान">
                पुढील <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div key={currentPage} className="sundarkand-page-in space-y-3 rounded-2xl border-2 border-[#D7AD52] bg-[#FFFCF4] p-2.5 shadow-inner sm:p-4">
            {paginatedVerses.map((verse) => {
              const isBookmarked = prefs.bookmarks.some((b) => b.verseId === verse.id);
              const isLastRead = prefs.lastVerseId === verse.id;
              return (
                <article
                  key={verse.id}
                  onClick={() => updatePrefs((prev) => ({ ...prev, lastVerseId: verse.id }))}
                  className={`rounded-xl border bg-white p-4 shadow-sm transition ${
                    isLastRead ? 'border-maroon ring-1 ring-maroon/20' : 'border-gold-light/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="rounded-md bg-cream px-2 py-0.5 text-xs font-semibold text-maroon">
                      {SECTION_LABELS[verse.section]} {verse.number}
                    </span>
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
                  <p
                    className="whitespace-pre-line font-medium text-[#3B2111] leading-relaxed"
                    style={{ fontSize: `${prefs.fontSize}px` }}
                  >
                    {verse.text}
                  </p>
                  {verse.meaning && (
                    <p className="mt-2 border-t border-stone-100 pt-2 text-xs sm:text-sm text-[#6B4E3B] leading-relaxed">
                      {verse.meaning}
                    </p>
                  )}
                </article>
              );
            })}
            </div>
            <div className="flex items-center justify-center gap-3 rounded-xl border border-[#D7AD52]/70 bg-[#FFF7E7] px-3 py-2">
              <button type="button" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 0} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-maroon disabled:opacity-40">← मागील पान</button>
              <span className="text-[11px] text-[#6B4E3B]">स्वाइप करा किंवा बटण वापरा</span>
              <button type="button" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= totalPages - 1} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-maroon disabled:opacity-40">पुढील पान →</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
