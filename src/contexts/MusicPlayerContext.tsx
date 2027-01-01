import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_PLAYBACK_PREFS,
  FAVORITE_TRACKS_STORAGE_KEY,
  MUSIC_PLAYBACK_PREFS_STORAGE_KEY,
  buildYouTubeEmbedUrl,
  buildYouTubePlaylistEmbedUrl,
  buildYouTubeThumbnailUrl,
  isTrustedYouTubePlayerMessage,
  cycleRepeatMode,
  getNextTrackIndex,
  parseFavoriteTrackIds,
  parsePlaybackPrefs,
  toggleFavoriteTrackId,
  type MusicPlaybackPrefs,
  type MusicTrack,
} from '../utils/music';

interface MusicPlayerContextValue {
  queue: MusicTrack[];
  queueLabel: string;
  activeTrack: MusicTrack | null;
  activeTrackIndex: number;
  activeEmbedUrl: string | null;
  isPlaying: boolean;
  isExpanded: boolean;
  replayNonce: number;
  playbackPrefs: MusicPlaybackPrefs;
  favoriteIds: string[];
  favoriteIdSet: Set<string>;
  iframeRef: React.MutableRefObject<HTMLIFrameElement | null>;
  playTrackInQueue: (track: MusicTrack, nextQueue: MusicTrack[], label?: string) => void;
  playShuffledQueue: (nextQueue: MusicTrack[], label?: string) => void;
  prevTrack: () => void;
  nextTrack: (isAutoEnd?: boolean) => void;
  togglePlayPause: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleAutoNext: () => void;
  toggleFavorite: (track: MusicTrack) => void;
  toggleExpanded: () => void;
  setExpanded: (expanded: boolean) => void;
  closePlayer: () => void;
  handleIframeLoad: () => void;
  syncTrackRemoved: (trackId: string) => void;
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

export const MusicPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [queueLabel, setQueueLabel] = useState('');
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [autoPlayRequested, setAutoPlayRequested] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);

  const [playbackPrefs, setPlaybackPrefs] = useState<MusicPlaybackPrefs>(() => {
    try {
      return parsePlaybackPrefs(window.localStorage.getItem(MUSIC_PLAYBACK_PREFS_STORAGE_KEY));
    } catch {
      return { ...DEFAULT_PLAYBACK_PREFS };
    }
  });

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      return parseFavoriteTrackIds(window.localStorage.getItem(FAVORITE_TRACKS_STORAGE_KEY));
    } catch {
      return [];
    }
  });

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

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

  const toggleFavorite = useCallback((track: MusicTrack) => {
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

  const activeTrackIndex = useMemo(() => {
    if (!activeTrackId || queue.length === 0) return -1;
    return queue.findIndex((t) => t.id === activeTrackId);
  }, [queue, activeTrackId]);

  const activeTrack = activeTrackIndex >= 0 ? queue[activeTrackIndex] : null;

  const activeEmbedUrl = useMemo(() => {
    if (!activeTrack) return null;
    if (activeTrack.isPlaylist && activeTrack.youtubePlaylistId) {
      return buildYouTubePlaylistEmbedUrl(activeTrack.youtubePlaylistId);
    }
    return buildYouTubeEmbedUrl(activeTrack.youtubeVideoId, {
      autoplay: autoPlayRequested,
      enableJsApi: true,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
  }, [activeTrack, autoPlayRequested]);

  const sendPlayerCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {
      // Safe no-op if iframe restricts cross-origin messaging
    }
  }, []);

  const handleIframeLoad = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: 'mandal-bg-music-player' }),
        '*'
      );
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'addEventListener',
          args: ['onStateChange'],
        }),
        '*'
      );
    } catch {
      // Safe no-op if iframe restricts cross-origin messaging
    }
  }, []);

  const playTrackInQueue = useCallback(
    (track: MusicTrack, nextQueue: MusicTrack[], label = '') => {
      const normalizedQueue = nextQueue.length > 0 ? nextQueue : [track];
      setQueue(normalizedQueue);
      setQueueLabel(label);
      setActiveTrackId(track.id);
      setAutoPlayRequested(true);
      setIsPlaying(true);
      if (track.id === activeTrackId) {
        setReplayNonce((n) => n + 1);
      }
    },
    [activeTrackId]
  );

  const playShuffledQueue = useCallback(
    (nextQueue: MusicTrack[], label = '') => {
      if (nextQueue.length === 0) return;
      updatePlaybackPrefs((prev) => ({ ...prev, shuffle: true, autoNext: true }));
      const randomIdx = Math.floor(Math.random() * nextQueue.length);
      setQueue(nextQueue);
      setQueueLabel(label);
      setActiveTrackId(nextQueue[randomIdx].id);
      setAutoPlayRequested(true);
      setIsPlaying(true);
    },
    [updatePlaybackPrefs]
  );

  const advanceTrack = useCallback(
    (delta: -1 | 1, isAutoEnd = false) => {
      if (queue.length === 0 || activeTrackIndex < 0) return;
      const nextIdx = getNextTrackIndex(activeTrackIndex, queue.length, delta, {
        shuffle: playbackPrefs.shuffle,
        repeatMode: playbackPrefs.repeatMode,
        isAutoEnd,
      });
      if (nextIdx === null) {
        setAutoPlayRequested(false);
        setIsPlaying(false);
        return;
      }
      setAutoPlayRequested(true);
      setIsPlaying(true);
      if (nextIdx === activeTrackIndex && isAutoEnd && playbackPrefs.repeatMode === 'one') {
        setReplayNonce((n) => n + 1);
      } else {
        setActiveTrackId(queue[nextIdx].id);
      }
    },
    [queue, activeTrackIndex, playbackPrefs.shuffle, playbackPrefs.repeatMode]
  );

  const prevTrack = useCallback(() => advanceTrack(-1, false), [advanceTrack]);
  const nextTrack = useCallback((isAutoEnd = false) => advanceTrack(1, isAutoEnd), [advanceTrack]);

  const togglePlayPause = useCallback(() => {
    if (!activeTrack) return;
    if (isPlaying) {
      sendPlayerCommand('pauseVideo');
      setIsPlaying(false);
    } else {
      sendPlayerCommand('playVideo');
      setIsPlaying(true);
    }
  }, [activeTrack, isPlaying, sendPlayerCommand]);

  const toggleShuffle = useCallback(
    () => updatePlaybackPrefs((p) => ({ ...p, shuffle: !p.shuffle })),
    [updatePlaybackPrefs]
  );

  const cycleRepeat = useCallback(
    () => updatePlaybackPrefs((p) => ({ ...p, repeatMode: cycleRepeatMode(p.repeatMode) })),
    [updatePlaybackPrefs]
  );

  const toggleAutoNext = useCallback(
    () => updatePlaybackPrefs((p) => ({ ...p, autoNext: !p.autoNext })),
    [updatePlaybackPrefs]
  );

  const toggleExpanded = useCallback(() => setIsExpanded((prev) => !prev), []);
  const setExpanded = useCallback((expanded: boolean) => setIsExpanded(expanded), []);

  const closePlayer = useCallback(() => {
    sendPlayerCommand('stopVideo');
    setActiveTrackId(null);
    setQueue([]);
    setQueueLabel('');
    setIsPlaying(false);
    setIsExpanded(false);
    setAutoPlayRequested(false);
  }, [sendPlayerCommand]);

  const syncTrackRemoved = useCallback((trackId: string) => {
    setQueue((prev) => prev.filter((t) => t.id !== trackId));
    setActiveTrackId((prev) => (prev === trackId ? null : prev));
  }, []);

  // Listen to YouTube IFrame API state changes across ALL pages so background auto-next keeps working
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedYouTubePlayerMessage(
        event.origin,
        event.source,
        iframeRef.current?.contentWindow ?? null
      )) {
        return;
      }
      if (!activeTrack || activeTrack.isPlaylist) return;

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

      if (payload?.event !== 'onStateChange') return;
      if (payload.info === 1) {
        setIsPlaying(true);
      } else if (payload.info === 2) {
        setIsPlaying(false);
      } else if (payload.info === 0) {
        if (playbackPrefs.autoNext || playbackPrefs.repeatMode === 'one') {
          advanceTrack(1, true);
        } else {
          setIsPlaying(false);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTrack, playbackPrefs.autoNext, playbackPrefs.repeatMode, advanceTrack]);

  // Wire OS / Android Media Session API controls when supported
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!activeTrack) {
      ms.metadata = null;
      return;
    }
    const thumbUrl = buildYouTubeThumbnailUrl(activeTrack.youtubeVideoId);
    try {
      ms.metadata = new MediaMetadata({
        title: activeTrack.title,
        artist: activeTrack.artist || 'श्री सुंदरकांड मंडळ',
        album: queueLabel || 'भक्ती संगीत',
        artwork: thumbUrl ? [{ src: thumbUrl, sizes: '320x180', type: 'image/jpeg' }] : [],
      });
      ms.playbackState = isPlaying ? 'playing' : 'paused';
      ms.setActionHandler('play', () => {
        sendPlayerCommand('playVideo');
        setIsPlaying(true);
      });
      ms.setActionHandler('pause', () => {
        sendPlayerCommand('pauseVideo');
        setIsPlaying(false);
      });
      ms.setActionHandler('previoustrack', () => advanceTrack(-1, false));
      ms.setActionHandler('nexttrack', () => advanceTrack(1, false));
    } catch {
      // Safe no-op on browsers with partial MediaSession support
    }
  }, [activeTrack, queueLabel, isPlaying, sendPlayerCommand, advanceTrack]);

  const value = useMemo<MusicPlayerContextValue>(
    () => ({
      queue,
      queueLabel,
      activeTrack,
      activeTrackIndex,
      activeEmbedUrl,
      isPlaying,
      isExpanded,
      replayNonce,
      playbackPrefs,
      favoriteIds,
      favoriteIdSet,
      iframeRef,
      playTrackInQueue,
      playShuffledQueue,
      prevTrack,
      nextTrack,
      togglePlayPause,
      toggleShuffle,
      cycleRepeat,
      toggleAutoNext,
      toggleFavorite,
      toggleExpanded,
      setExpanded,
      closePlayer,
      handleIframeLoad,
      syncTrackRemoved,
    }),
    [
      queue,
      queueLabel,
      activeTrack,
      activeTrackIndex,
      activeEmbedUrl,
      isPlaying,
      isExpanded,
      replayNonce,
      playbackPrefs,
      favoriteIds,
      favoriteIdSet,
      playTrackInQueue,
      playShuffledQueue,
      prevTrack,
      nextTrack,
      togglePlayPause,
      toggleShuffle,
      cycleRepeat,
      toggleAutoNext,
      toggleFavorite,
      toggleExpanded,
      setExpanded,
      closePlayer,
      handleIframeLoad,
      syncTrackRemoved,
    ]
  );

  return (
    <MusicPlayerContext.Provider value={value}>{children}</MusicPlayerContext.Provider>
  );
};

export function useMusicPlayer(): MusicPlayerContextValue {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) {
    throw new Error('useMusicPlayer must be used within a MusicPlayerProvider');
  }
  return ctx;
}
