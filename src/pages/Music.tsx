import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  Info,
  ListMusic,
  Music as MusicIcon,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SlidersHorizontal,
} from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { DeityAvatar } from '../components/music/DeityAvatar';
import { SongGridCard } from '../components/music/SongGridCard';
import { musicPlaylistService } from '../services/musicPlaylistService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { getRolePermissions } from '../utils/rolePermissions';
import {
  BUILT_IN_MUSIC_PLAYLISTS,
  BUILT_IN_MUSIC_TRACKS,
} from '../data/musicPlaylists';
import {
  DEFAULT_PLAYBACK_PREFS,
  FAVORITE_TRACKS_STORAGE_KEY,
  MUSIC_CATEGORY_LABELS,
  MUSIC_PLAYBACK_PREFS_STORAGE_KEY,
  buildYouTubeEmbedUrl,
  buildYouTubeMusicPlaylistUrl,
  buildYouTubePlaylistEmbedUrl,
  buildYouTubeWatchUrl,
  cycleRepeatMode,
  dedupeMusicTracks,
  filterMusicTracks,
  getDeityProfile,
  getNextTrackIndex,
  groupTracksByDeity,
  inferTrackDeity,
  parseFavoriteTrackIds,
  parsePlaybackPrefs,
  toggleFavoriteTrackId,
  type DeityId,
  type MusicCategory,
  type MusicPlaybackPrefs,
  type MusicTrack,
} from '../utils/music';

const Music: React.FC = () => {
  const [canManage, setCanManage] = useState(false);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [backendConnected, setBackendConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [playlistFilter, setPlaylistFilter] = useState<'ALL' | string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | MusicCategory>('ALL');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      return parseFavoriteTrackIds(window.localStorage.getItem(FAVORITE_TRACKS_STORAGE_KEY));
    } catch {
      return [];
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedDeity, setSelectedDeity] = useState<DeityId | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [playbackPrefs, setPlaybackPrefs] = useState<MusicPlaybackPrefs>(() => {
    try {
      return parsePlaybackPrefs(window.localStorage.getItem(MUSIC_PLAYBACK_PREFS_STORAGE_KEY));
    } catch {
      return { ...DEFAULT_PLAYBACK_PREFS };
    }
  });
  const [autoPlayNext, setAutoPlayNext] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const playerRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const updatePlaybackPrefs = useCallback(
    (updater: (prev: MusicPlaybackPrefs) => MusicPlaybackPrefs) => {
      setPlaybackPrefs((prev) => {
        const next = updater(prev);
        try {
          window.localStorage.setItem(MUSIC_PLAYBACK_PREFS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors in restricted browsers
        }
        return next;
      });
    },
    []
  );

  // Add track modal (Admin / Co-Admin only)
  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [category, setCategory] = useState<MusicCategory>('Bhajan');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [durationLabel, setDurationLabel] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ctx, res] = await Promise.all([
        getActiveMandalContext().catch(() => null),
        musicPlaylistService
          .listTracks()
          .catch(() => ({ items: [] as MusicTrack[], backendConnected: false })),
      ]);
      setCanManage(ctx ? getRolePermissions(ctx.role).canManageMusic : false);
      const mergedTracks = dedupeMusicTracks([...BUILT_IN_MUSIC_TRACKS, ...res.items]);
      setTracks(mergedTracks);
      setBackendConnected(res.backendConnected);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const handleToggleFavorite = useCallback((track: MusicTrack) => {
    setFavoriteIds((prev) => {
      const next = toggleFavoriteTrackId(prev, track.youtubeVideoId);
      try {
        window.localStorage.setItem(FAVORITE_TRACKS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors in restricted browsers
      }
      return next;
    });
  }, []);

  // All favorite tracks matching current category & search (across all playlists)
  const favoriteTracks = useMemo(
    () =>
      filterMusicTracks(tracks, {
        playlistId: 'ALL',
        category: categoryFilter,
        query: searchQuery,
        favoritesOnly: true,
        favoriteIds: favoriteIdSet,
      }),
    [tracks, categoryFilter, searchQuery, favoriteIdSet]
  );

  // Total favorite count matching currently loaded tracks
  const totalFavoriteCount = useMemo(
    () => tracks.filter((t) => favoriteIdSet.has(t.youtubeVideoId)).length,
    [tracks, favoriteIdSet]
  );

  // All tracks after playlist + category + search filters (deduplicated)
  const filteredAllTracks = useMemo(
    () =>
      filterMusicTracks(tracks, {
        playlistId: playlistFilter,
        category: categoryFilter,
        query: searchQuery,
      }),
    [tracks, playlistFilter, categoryFilter, searchQuery]
  );

  // Base tracks for deity cards (filtered by playlist + category, NOT search, so users see all deity profiles cleanly)
  const baseDeityTracks = useMemo(
    () =>
      filterMusicTracks(tracks, {
        playlistId: playlistFilter,
        category: categoryFilter,
      }),
    [tracks, playlistFilter, categoryFilter]
  );

  const deityGroups = useMemo(
    () => groupTracksByDeity(baseDeityTracks).filter((g) => g.tracks.length > 0),
    [baseDeityTracks]
  );

  const activeDeityProfile = useMemo(
    () => (!favoritesOnly && selectedDeity ? getDeityProfile(selectedDeity) : null),
    [favoritesOnly, selectedDeity]
  );

  const activeProfileTracks = useMemo(() => {
    if (favoritesOnly) return favoriteTracks;
    if (!selectedDeity) return [];
    return filterMusicTracks(tracks, {
      playlistId: playlistFilter,
      category: categoryFilter,
      deity: selectedDeity,
      query: searchQuery,
    });
  }, [tracks, playlistFilter, categoryFilter, selectedDeity, searchQuery, favoritesOnly, favoriteTracks]);

  const activePlaylistMeta = useMemo(
    () =>
      playlistFilter === 'ALL'
        ? null
        : BUILT_IN_MUSIC_PLAYLISTS.find((p) => p.id === playlistFilter) ?? null,
    [playlistFilter]
  );

  const activeTrackIndex = useMemo(() => {
    if (!activeProfileTracks.length) return -1;
    const found = activeProfileTracks.findIndex((t) => t.id === selectedTrackId);
    return found >= 0 ? found : 0;
  }, [activeProfileTracks, selectedTrackId]);

  const activeTrack = activeTrackIndex >= 0 ? activeProfileTracks[activeTrackIndex] : null;
  const isActiveTrackFavorite = activeTrack ? favoriteIdSet.has(activeTrack.youtubeVideoId) : false;

  const activeEmbedUrl = activeTrack
    ? activeTrack.isPlaylist && activeTrack.youtubePlaylistId
      ? buildYouTubePlaylistEmbedUrl(activeTrack.youtubePlaylistId)
      : buildYouTubeEmbedUrl(activeTrack.youtubeVideoId, {
          autoplay: autoPlayNext,
          enableJsApi: true,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        })
    : null;
  const activeWatchUrl = activeTrack
    ? activeTrack.isPlaylist && activeTrack.youtubePlaylistId
      ? activeTrack.youtubeUrl || buildYouTubeMusicPlaylistUrl(activeTrack.youtubePlaylistId)
      : buildYouTubeWatchUrl(activeTrack.youtubeVideoId)
    : null;

  const isSearching = searchQuery.trim().length > 0;

  const openDeityProfile = (deityId: DeityId, trackId?: string) => {
    setFavoritesOnly(false);
    setSelectedDeity(deityId);
    setSelectedTrackId(trackId ?? null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openFavoritesView = () => {
    setFavoritesOnly(true);
    setSelectedDeity(null);
    setSelectedTrackId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectSong = (track: MusicTrack) => {
    if (!favoritesOnly && !selectedDeity) {
      setSelectedDeity(inferTrackDeity(track));
    }
    setSelectedTrackId(track.id);
    // Bring the video player comfortably into view
    requestAnimationFrame(() => {
      playerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const handlePrevNext = useCallback(
    (delta: -1 | 1, isAutoEnd = false) => {
      if (activeProfileTracks.length === 0 || activeTrackIndex < 0) return;
      const nextIdx = getNextTrackIndex(activeTrackIndex, activeProfileTracks.length, delta, {
        shuffle: playbackPrefs.shuffle,
        repeatMode: playbackPrefs.repeatMode,
        isAutoEnd,
      });
      if (nextIdx === null) {
        setAutoPlayNext(false);
        return;
      }
      setAutoPlayNext(true);
      if (nextIdx === activeTrackIndex && isAutoEnd && playbackPrefs.repeatMode === 'one') {
        setReplayNonce((n) => n + 1);
      } else {
        setSelectedTrackId(activeProfileTracks[nextIdx].id);
      }
    },
    [activeProfileTracks, activeTrackIndex, playbackPrefs.shuffle, playbackPrefs.repeatMode]
  );

  // Listen for YouTube iframe end-of-track postMessage events to power Auto-Next & Repeat
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        !event.origin.includes('youtube-nocookie.com') &&
        !event.origin.includes('youtube.com')
      ) {
        return;
      }
      if (!activeTrack || activeTrack.isPlaylist) return;
      if (!playbackPrefs.autoNext && playbackPrefs.repeatMode !== 'one') return;

      let payload: { event?: string; info?: number } | null = null;
      if (typeof event.data === 'string') {
        try {
          payload = JSON.parse(event.data) as { event?: string; info?: number };
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        payload = event.data as { event?: string; info?: number };
      }

      if (payload?.event === 'onStateChange' && payload.info === 0) {
        handlePrevNext(1, true);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTrack, playbackPrefs.autoNext, playbackPrefs.repeatMode, handlePrevNext]);

  const handleIframeLoad = useCallback(() => {
    const target = iframeRef.current?.contentWindow;
    if (!target) return;
    try {
      target.postMessage(
        JSON.stringify({ event: 'listening', id: 'mandal-music-player' }),
        '*'
      );
      target.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'addEventListener',
          args: ['onStateChange'],
        }),
        '*'
      );
    } catch {
      // Safe no-op if iframe restricts cross-origin messages
    }
  }, []);

  const resetForm = () => {
    setTitle('');
    setArtist('');
    setCategory('Bhajan');
    setYoutubeUrl('');
    setDurationLabel('');
    setFormError('');
  };

  const handleAddTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFormError('');
    setSaving(true);
    try {
      const created = await musicPlaylistService.addTrack({
        title,
        artist,
        category,
        youtubeUrl,
        durationLabel,
      });
      const targetDeity = inferTrackDeity(created);
      setSelectedDeity(targetDeity);
      setSelectedTrackId(created.id);
      setNotice({ type: 'ok', text: `"${created.title}" प्लेलिस्टमध्ये जोडले गेले.` });
      resetForm();
      setAddOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ट्रॅक जोडता आला नाही.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveTrack = async (track: MusicTrack) => {
    if (!canManage) return;
    setNotice(null);
    try {
      await musicPlaylistService.removeTrack(track.id);
      if (selectedTrackId === track.id) setSelectedTrackId(null);
      setNotice({ type: 'ok', text: `"${track.title}" प्लेलिस्टमधून काढले.` });
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ट्रॅक काढता आला नाही.',
      });
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div className="min-w-0">
          <h2 className="page-title flex items-center gap-2 text-maroon">
            <MusicIcon className="h-5 w-5 shrink-0 text-forest sm:h-6 sm:w-6" aria-hidden="true" />
            <span>संगीत</span>
          </h2>
          <p className="body-copy mt-1 text-[#6B4E3B]">
            देवांनुसार भजन, सुंदरकांड, अभंग आणि कीर्तन प्रोफाइल ({baseDeityTracks.length} गाणी).
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setAddOpen(true);
            }}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>YouTube ट्रॅक जोडा</span>
          </button>
        )}
      </div>

      {!backendConnected && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>Frontend Preview:</strong> संगीत प्लेलिस्टसाठी backend API जोडणी प्रलंबित आहे. लाईव्ह YouTube iframe प्लेबॅकसाठी डिप्लॉयमेंट CSP मध्ये <code>frame-src https://www.youtube-nocookie.com https://www.youtube.com</code> परवानगी आवश्यक आहे; अडथळा आल्यास &ldquo;YouTube वर उघडा&rdquo; दुवा वापरा.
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

      {/* Unified Search + Collapsible Main Filter Tab */}
      {(() => {
        const activeFilterLabels: string[] = [];
        if (favoritesOnly) {
          activeFilterLabels.push('आवडती गाणी');
        } else if (playlistFilter !== 'ALL') {
          const pl = BUILT_IN_MUSIC_PLAYLISTS.find((p) => p.id === playlistFilter);
          if (pl) activeFilterLabels.push(pl.title);
        }
        if (categoryFilter !== 'ALL') {
          activeFilterLabels.push(MUSIC_CATEGORY_LABELS[categoryFilter]);
        }
        const activeFilterCount = activeFilterLabels.length;
        const resetFilters = () => {
          setFavoritesOnly(false);
          setPlaylistFilter('ALL');
          setCategoryFilter('ALL');
        };

        return (
          <div className="space-y-2.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B4E3B]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeDeityProfile
                      ? `${activeDeityProfile.nameMarathi} ची गाणी शोधा…`
                      : 'देव, गाणे किंवा गायक शोधा…'
                  }
                  aria-label="देव, गाणे किंवा गायक शोधा"
                  className="min-h-[44px] w-full rounded-xl border border-gold-light bg-white py-2 pl-9 pr-3 text-sm text-[#2C1810] placeholder:text-[#8A6D57] focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
                />
              </div>

              <button
                type="button"
                onClick={() => setFiltersOpen((prev) => !prev)}
                aria-expanded={filtersOpen}
                aria-controls="music-filters-panel"
                className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                  filtersOpen || activeFilterCount > 0
                    ? 'border-maroon bg-maroon text-[#FFF9EC] shadow-sm'
                    : 'border-gold-light bg-white text-maroon hover:bg-cream-deep'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span>फिल्टर</span>
                {activeFilterCount > 0 && (
                  <span className="text-xs tabular-nums opacity-95">({activeFilterCount})</span>
                )}
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${
                    filtersOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {!filtersOpen && activeFilterCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#6B4E3B]">
                <p>
                  सक्रिय फिल्टर:{' '}
                  <span className="font-semibold text-maroon">
                    {activeFilterLabels.join(' · ')}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-semibold text-forest underline-offset-2 hover:text-maroon hover:underline"
                >
                  सर्व काढा
                </button>
              </div>
            )}

            {filtersOpen && (
              <div
                id="music-filters-panel"
                className="space-y-4 rounded-xl border border-gold-light bg-[#FFFDF8] p-4 shadow-sm"
              >
                {/* Playlist & Favorites Section */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#6B4E3B]">प्लेलिस्ट आणि आवडती</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFavoritesOnly(false);
                        setPlaylistFilter('ALL');
                      }}
                      aria-pressed={!favoritesOnly && playlistFilter === 'ALL'}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                        !favoritesOnly && playlistFilter === 'ALL'
                          ? 'bg-forest text-white shadow-sm'
                          : 'border border-gold-light bg-white text-maroon hover:bg-cream-deep'
                      }`}
                    >
                      <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>सर्व प्लेलिस्ट</span>
                    </button>
                    {BUILT_IN_MUSIC_PLAYLISTS.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          setFavoritesOnly(false);
                          setPlaylistFilter(pl.id);
                        }}
                        aria-pressed={!favoritesOnly && playlistFilter === pl.id}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                          !favoritesOnly && playlistFilter === pl.id
                            ? 'bg-forest text-white shadow-sm'
                            : 'border border-gold-light bg-white text-maroon hover:bg-cream-deep'
                        }`}
                      >
                        <span>{pl.title}</span>
                        <span
                          className={`text-[11px] tabular-nums ${
                            !favoritesOnly && playlistFilter === pl.id
                              ? 'text-white/90'
                              : 'text-[#7A5B47]'
                          }`}
                        >
                          ({pl.trackCount})
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={openFavoritesView}
                      aria-pressed={favoritesOnly}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                        favoritesOnly
                          ? 'bg-rose-700 text-white shadow-sm'
                          : 'border border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-100'
                      }`}
                    >
                      <Heart
                        className={`h-3.5 w-3.5 ${
                          favoritesOnly || totalFavoriteCount > 0 ? 'fill-current' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span>आवडती गाणी</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          favoritesOnly ? 'text-white/90' : 'text-rose-700'
                        }`}
                      >
                        ({totalFavoriteCount})
                      </span>
                    </button>
                  </div>
                </div>

                {/* Category Section */}
                <div className="space-y-2 border-t border-gold-light/60 pt-3">
                  <p className="text-xs font-semibold text-[#6B4E3B]">गाण्याचा प्रकार</p>
                  <div className="flex flex-wrap gap-2">
                    {(['ALL', 'Bhajan', 'Sundarkand', 'Kirtan'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        aria-pressed={categoryFilter === cat}
                        className={`min-h-[40px] whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition sm:text-sm ${
                          categoryFilter === cat
                            ? 'bg-maroon text-[#FFF9EC]'
                            : 'border border-gold-light bg-white text-maroon hover:bg-cream-deep'
                        }`}
                      >
                        {cat === 'ALL' ? 'सर्व प्रकार' : MUSIC_CATEGORY_LABELS[cat]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Panel Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gold-light/60 pt-3">
                  <button
                    type="button"
                    onClick={resetFilters}
                    disabled={activeFilterCount === 0}
                    className="text-xs font-semibold text-forest transition hover:text-maroon disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    सर्व फिल्टर काढा
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltersOpen(false)}
                    className="min-h-[38px] rounded-lg border border-gold-light bg-cream px-3.5 py-1.5 text-xs font-semibold text-maroon transition hover:bg-cream-deep"
                  >
                    पूर्ण
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Main Content */}
      {loading ? (
        <p className="py-10 text-center text-sm text-stone-500">संगीत प्लेलिस्ट लोड होत आहे…</p>
      ) : favoritesOnly || (selectedDeity && activeDeityProfile) ? (
        /* ==================== FAVORITES OR SELECTED GOD PROFILE VIEW ==================== */
        <div className="space-y-5">
          {/* Back button + Banner */}
          <div className="flex flex-col gap-3 rounded-2xl border border-gold-light bg-[#FFF8EA] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-center gap-4 min-w-0">
              {favoritesOnly ? (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-2 border-rose-200 bg-gradient-to-br from-rose-600 to-maroon text-white shadow-sm sm:h-24 sm:w-24">
                  <Heart className="h-9 w-9 fill-current sm:h-10 sm:w-10" aria-hidden="true" />
                </div>
              ) : (
                activeDeityProfile && (
                  <div className="h-20 w-20 shrink-0 rounded-full bg-[#FFFDF8] p-1.5 ring-1 ring-[#C9A96E]/60 shadow-[0_2px_10px_rgba(74,46,32,0.08)] sm:h-24 sm:w-24">
                    <DeityAvatar
                      deityId={activeDeityProfile.id}
                      className="h-full w-full rounded-full"
                    />
                  </div>
                )
              )}
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly(false);
                    setSelectedDeity(null);
                    setSelectedTrackId(null);
                  }}
                  className="mb-1.5 inline-flex min-h-[36px] items-center gap-1 rounded-md text-xs font-semibold text-forest transition hover:text-maroon focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>सर्व देव प्रोफाइल</span>
                </button>
                <h3 className="text-xl font-bold text-maroon sm:text-2xl truncate">
                  {favoritesOnly ? 'आवडती गाणी' : activeDeityProfile?.nameMarathi}
                </h3>
                <p className="mt-0.5 text-xs text-[#6B4E3B] sm:text-sm">
                  {favoritesOnly
                    ? 'तुमच्या पसंतीची जतन केलेली भजने, सुंदरकांड आणि अभंग'
                    : activeDeityProfile?.subtitle}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold tabular-nums text-maroon">
                    {activeProfileTracks.length} गाणी
                  </span>
                </p>
              </div>
            </div>

            {!favoritesOnly && activePlaylistMeta && (
              <a
                href={activePlaylistMeta.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-gold-light bg-white px-3.5 py-2 text-xs font-semibold text-maroon transition hover:bg-cream"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>YouTube Music</span>
              </a>
            )}
          </div>

          {activeProfileTracks.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-dashed border-gold-light bg-white px-4 py-12 text-center">
              {favoritesOnly ? (
                <Heart className="mx-auto h-9 w-9 text-rose-300" aria-hidden="true" />
              ) : (
                <MusicIcon className="mx-auto h-9 w-9 text-stone-400" aria-hidden="true" />
              )}
              <p className="text-sm font-semibold text-stone-700">
                {favoritesOnly
                  ? 'अद्याप कोणतेही आवडते गाणे जोडलेले नाही.'
                  : `या फिल्टरमध्ये ${activeDeityProfile?.nameMarathi ?? ''} ची कोणतीही गाणी सापडली नाहीत.`}
              </p>
              <p className="text-xs text-stone-500">
                {favoritesOnly
                  ? 'कोणत्याही गाण्यावरील हृदय (♥) चिन्हावर क्लिक करून ते येथे जतन करा.'
                  : 'कृपया इतर वर्ग किंवा प्लेलिस्ट निवडून पहा.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (favoritesOnly) {
                    setFavoritesOnly(false);
                    setSearchQuery('');
                    setCategoryFilter('ALL');
                  } else {
                    setCategoryFilter('ALL');
                    setPlaylistFilter('ALL');
                    setSearchQuery('');
                  }
                }}
                className="mt-2 inline-flex min-h-[40px] items-center rounded-lg border border-gold-light bg-cream px-4 py-1.5 text-xs font-semibold text-maroon hover:bg-cream-deep"
              >
                {favoritesOnly ? 'सर्व देव प्रोफाइल पहा' : 'सर्व फिल्टर काढा'}
              </button>
            </div>
          ) : (
            <>
              {/* Active Track Embedded Player */}
              {activeTrack && activeEmbedUrl && (
                <div
                  ref={playerRef}
                  className="overflow-hidden rounded-2xl border border-gold-light bg-white shadow-sm"
                >
                  <div className="mx-auto grid grid-cols-1 lg:grid-cols-12">
                    <div className="aspect-video w-full bg-stone-900 lg:col-span-8">
                      <iframe
                        key={`${activeTrack.id}-${replayNonce}`}
                        ref={iframeRef}
                        onLoad={handleIframeLoad}
                        src={activeEmbedUrl}
                        title={activeTrack.title}
                        className="h-full w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                      />
                    </div>
                    <div className="flex flex-col justify-between gap-4 p-4 sm:p-5 lg:col-span-4">
                      <div className="space-y-1.5 min-w-0">
                        <p className="text-xs font-medium text-[#7A5B47] tabular-nums">
                          आता सुरू · {activeTrackIndex + 1} / {activeProfileTracks.length}
                        </p>
                        <h4 className="text-base font-bold leading-snug text-maroon break-words sm:text-lg">
                          {activeTrack.title}
                        </h4>
                        <p className="text-xs text-[#6B4E3B] sm:text-sm">
                          {MUSIC_CATEGORY_LABELS[activeTrack.category]}
                          {activeTrack.artist ? ` · ${activeTrack.artist}` : ''}
                          {activeTrack.durationLabel ? ` · ${activeTrack.durationLabel}` : ''}
                        </p>
                      </div>

                      <div className="space-y-2.5">
                        {activeProfileTracks.length > 1 && (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handlePrevNext(-1)}
                              className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-lg border border-gold-light bg-cream px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-cream-deep"
                            >
                              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                              <span>मागील</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrevNext(1)}
                              className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-lg border border-gold-light bg-cream px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-cream-deep"
                            >
                              <span>पुढील</span>
                              <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}

                        {/* Playback Mode Controls: Shuffle, Repeat, Auto-Next */}
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            data-testid="music-shuffle-toggle"
                            aria-pressed={playbackPrefs.shuffle}
                            onClick={() =>
                              updatePlaybackPrefs((p) => ({ ...p, shuffle: !p.shuffle }))
                            }
                            className={`inline-flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[11px] font-semibold transition ${
                              playbackPrefs.shuffle
                                ? 'border-maroon bg-maroon text-[#FFF9EC]'
                                : 'border-gold-light bg-white text-[#5E4431] hover:bg-cream'
                            }`}
                          >
                            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>शफल</span>
                          </button>

                          <button
                            type="button"
                            data-testid="music-repeat-toggle"
                            aria-pressed={playbackPrefs.repeatMode !== 'off'}
                            onClick={() =>
                              updatePlaybackPrefs((p) => ({
                                ...p,
                                repeatMode: cycleRepeatMode(p.repeatMode),
                              }))
                            }
                            className={`inline-flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[11px] font-semibold transition ${
                              playbackPrefs.repeatMode !== 'off'
                                ? 'border-maroon bg-maroon text-[#FFF9EC]'
                                : 'border-gold-light bg-white text-[#5E4431] hover:bg-cream'
                            }`}
                          >
                            {playbackPrefs.repeatMode === 'one' ? (
                              <Repeat1 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {playbackPrefs.repeatMode === 'one'
                                ? '१ पुन्हा'
                                : playbackPrefs.repeatMode === 'all'
                                  ? 'सर्व पुन्हा'
                                  : 'पुन्हा बंद'}
                            </span>
                          </button>

                          <button
                            type="button"
                            data-testid="music-autonext-toggle"
                            aria-pressed={playbackPrefs.autoNext}
                            onClick={() =>
                              updatePlaybackPrefs((p) => ({ ...p, autoNext: !p.autoNext }))
                            }
                            className={`inline-flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[11px] font-semibold transition ${
                              playbackPrefs.autoNext
                                ? 'border-emerald-700 bg-emerald-700 text-white'
                                : 'border-gold-light bg-white text-[#5E4431] hover:bg-cream'
                            }`}
                          >
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>ऑटो-नेक्स्ट</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(activeTrack)}
                          aria-pressed={isActiveTrackFavorite}
                          className={`inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                            isActiveTrackFavorite
                              ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                              : 'border-gold-light bg-white text-maroon hover:bg-cream'
                          }`}
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${isActiveTrackFavorite ? 'fill-current text-rose-600' : ''}`}
                            aria-hidden="true"
                          />
                          <span>
                            {isActiveTrackFavorite
                              ? 'आवडत्या गाण्यांतून काढा'
                              : 'आवडत्या गाण्यांत जोडा'}
                          </span>
                        </button>

                        {activeWatchUrl && (
                          <a
                            href={activeWatchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-maroon px-3.5 py-2 text-xs font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {activeTrack.isPlaylist
                                ? 'YouTube Music वर उघडा'
                                : 'YouTube वर उघडा'}
                            </span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Grid View of Songs in this God's Profile or Favorites */}
              <section aria-labelledby="god-profile-songs-heading" className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gold-light/70 pb-2">
                  <h4
                    id="god-profile-songs-heading"
                    className="text-base font-bold text-maroon sm:text-lg"
                  >
                    {favoritesOnly
                      ? 'आवडती गाणी — ग्रिड यादी'
                      : `${activeDeityProfile?.nameMarathi ?? ''} — गाण्यांची यादी`}
                  </h4>
                  <p className="text-xs text-[#6B4E3B] tabular-nums">
                    {activeProfileTracks.length} गाणी · ग्रिड दृश्य
                  </p>
                </div>

                <div
                  data-testid="god-songs-grid"
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {activeProfileTracks.map((track, idx) => (
                    <SongGridCard
                      key={track.id}
                      track={track}
                      index={idx}
                      isSelected={activeTrack?.id === track.id}
                      isFavorite={favoriteIdSet.has(track.youtubeVideoId)}
                      canManage={canManage}
                      showDeityLabel={favoritesOnly}
                      onSelect={handleSelectSong}
                      onToggleFavorite={handleToggleFavorite}
                      onRemove={(t) => void handleRemoveTrack(t)}
                    />
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      ) : (
        /* ==================== GOD PROFILES OVERVIEW GRID ==================== */
        <div className="space-y-6">
          {/* Quick Search Results Grid when searching from the main Profiles screen */}
          {isSearching && (
            <section aria-labelledby="music-search-results-heading" className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gold-light/70 pb-2">
                <h3
                  id="music-search-results-heading"
                  className="text-base font-bold text-maroon sm:text-lg"
                >
                  शोध निकाल
                </h3>
                <p className="text-xs text-[#6B4E3B] tabular-nums">
                  {filteredAllTracks.length} गाणी सापडली
                </p>
              </div>
              {filteredAllTracks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gold-light bg-white px-4 py-10 text-center text-sm text-stone-600">
                  &ldquo;{searchQuery}&rdquo; साठी कोणतेही गाणे सापडले नाही.
                </div>
              ) : (
                <div
                  data-testid="search-songs-grid"
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {filteredAllTracks.map((track, idx) => (
                    <SongGridCard
                      key={track.id}
                      track={track}
                      index={idx}
                      isSelected={false}
                      isFavorite={favoriteIdSet.has(track.youtubeVideoId)}
                      canManage={canManage}
                      showDeityLabel
                      onSelect={handleSelectSong}
                      onToggleFavorite={handleToggleFavorite}
                      onRemove={(t) => void handleRemoveTrack(t)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* God Profiles Cards Grid */}
          <section aria-labelledby="god-profiles-heading" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gold-light/70 pb-2">
              <h3
                id="god-profiles-heading"
                className="text-base font-bold text-maroon sm:text-lg"
              >
                देवांनुसार संगीत प्रोफाइल
              </h3>
              <p className="text-xs text-[#6B4E3B] tabular-nums">
                {deityGroups.length} प्रोफाइल · {baseDeityTracks.length} गाणी
              </p>
            </div>

            {deityGroups.length === 0 ? (
              <div className="space-y-2 rounded-xl border border-dashed border-gold-light bg-white px-4 py-12 text-center">
                <MusicIcon className="mx-auto h-9 w-9 text-stone-400" aria-hidden="true" />
                <p className="text-sm font-semibold text-stone-700">
                  या फिल्टरमध्ये कोणतीही गाणी उपलब्ध नाहीत.
                </p>
              </div>
            ) : (
              <div
                data-testid="god-profiles-grid"
                className="grid grid-cols-2 gap-x-4 gap-y-7 py-2 sm:grid-cols-3 sm:gap-x-8 sm:gap-y-10"
              >
                {deityGroups.map(({ profile, tracks: godTracks }) => (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => openDeityProfile(profile.id)}
                    className="group flex flex-col items-center rounded-2xl px-2 py-2 text-center transition-colors hover:bg-cream/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/50"
                  >
                    <div className="relative h-28 w-28 shrink-0 rounded-full bg-[#FFFDF8] p-1.5 ring-1 ring-[#C9A96E]/55 shadow-[0_2px_12px_rgba(74,46,32,0.07)] transition-all duration-300 ease-out group-hover:scale-[1.025] group-hover:ring-[#6E1A1D]/45 group-hover:shadow-[0_6px_18px_rgba(74,46,32,0.12)] sm:h-36 sm:w-36 md:h-40 md:w-40">
                      <DeityAvatar
                        deityId={profile.id}
                        className="h-full w-full rounded-full"
                      />
                    </div>

                    <h4 className="mt-3 text-sm font-bold leading-snug text-maroon transition-colors group-hover:text-[#5c1618] sm:text-base">
                      {profile.nameMarathi}
                    </h4>
                    <p className="mt-0.5 line-clamp-1 max-w-[180px] text-[11px] text-[#6B4E3B] sm:max-w-[220px] sm:text-xs">
                      {profile.subtitle}
                    </p>
                    <p className="mt-1 text-[11px] font-medium tabular-nums text-forest sm:text-xs">
                      {godTracks.length} गाणी
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Admin / Co-Admin Add Track Modal */}
      {canManage && (
        <Modal
          isOpen={addOpen}
          onClose={() => !saving && setAddOpen(false)}
          title="नवीन YouTube ट्रॅक जोडा"
        >
          <form onSubmit={(e) => void handleAddTrack(e)} className="space-y-3.5">
            {formError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 sm:text-sm"
              >
                {formError}
              </p>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700 sm:text-sm">
                शीर्षक *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="उदा. संपूर्ण सुंदरकांड पाठ"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700 sm:text-sm">
                  वर्ग
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MusicCategory)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="Bhajan">भजन</option>
                  <option value="Sundarkand">सुंदरकांड</option>
                  <option value="Kirtan">कीर्तन</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700 sm:text-sm">
                  गायक / मंडळ (ऐच्छिक)
                </label>
                <input
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="उदा. मंडळ भजनी मंडळी"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700 sm:text-sm">
                YouTube लिंक किंवा व्हिडिओ ID *
              </label>
              <input
                type="text"
                required
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700 sm:text-sm">
                कालावधी (ऐच्छिक)
              </label>
              <input
                type="text"
                value={durationLabel}
                onChange={(e) => setDurationLabel(e.target.value)}
                placeholder="उदा. 42:15"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setAddOpen(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50"
              >
                {saving ? 'जोडत आहे…' : 'प्लेलिस्टमध्ये जोडा'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default Music;
