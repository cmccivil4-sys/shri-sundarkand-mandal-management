import React from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Heart,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  X,
} from 'lucide-react';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext';
import {
  buildYouTubeMusicPlaylistUrl,
  buildYouTubeThumbnailUrl,
  buildYouTubeWatchUrl,
  getDeityProfile,
  inferTrackDeity,
} from '../../utils/music';

/**
 * Persistent background YouTube audio/video player docked outside route views.
 * Keeps playback alive seamlessly while browsing Dashboard, Programs, Bhajans, Reports, etc.
 */
export const BackgroundMusicPlayer: React.FC = () => {
  const {
    queue,
    queueLabel,
    activeTrack,
    activeTrackIndex,
    activeEmbedUrl,
    isPlaying,
    isExpanded,
    replayNonce,
    playbackPrefs,
    favoriteIdSet,
    iframeRef,
    prevTrack,
    nextTrack,
    togglePlayPause,
    toggleShuffle,
    cycleRepeat,
    toggleFavorite,
    toggleExpanded,
    closePlayer,
    handleIframeLoad,
  } = useMusicPlayer();

  if (!activeTrack || !activeEmbedUrl) return null;

  const isFavorite = favoriteIdSet.has(activeTrack.youtubeVideoId);
  const thumbUrl = buildYouTubeThumbnailUrl(activeTrack.youtubeVideoId);
  const deity = getDeityProfile(inferTrackDeity(activeTrack));
  const watchUrl =
    activeTrack.isPlaylist && activeTrack.youtubePlaylistId
      ? activeTrack.youtubeUrl || buildYouTubeMusicPlaylistUrl(activeTrack.youtubePlaylistId)
      : buildYouTubeWatchUrl(activeTrack.youtubeVideoId);

  return (
    <div
      data-testid="background-music-player"
      data-no-translate
      className="fixed inset-x-3 bottom-[calc(82px+env(safe-area-inset-bottom))] z-30 md:inset-x-auto md:bottom-4 md:right-5 md:w-[390px]"
    >
      {/* Floating video container (stays mounted even when collapsed so audio keeps playing seamlessly) */}
      <div
        className={
          isExpanded
            ? 'mb-2 overflow-hidden rounded-2xl border border-[#EAE2D3] bg-white shadow-xl'
            : 'pointer-events-none fixed -bottom-10 right-0 h-1 w-1 overflow-hidden opacity-0'
        }
        aria-hidden={!isExpanded}
      >
        <div className="aspect-video w-full bg-stone-950">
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

        {isExpanded && (
          <div className="flex items-center justify-between gap-2 border-t border-[#EFE8DB] bg-[#FCFAF6] px-3 py-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleShuffle}
                aria-pressed={playbackPrefs.shuffle}
                aria-label="शफल टॉगल"
                className={`inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-full border transition ${
                  playbackPrefs.shuffle
                    ? 'border-maroon bg-maroon text-[#FFF9EC]'
                    : 'border-[#E6DCCB] bg-white text-[#5E4431] hover:bg-[#F5EFE4]'
                }`}
              >
                <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={cycleRepeat}
                aria-pressed={playbackPrefs.repeatMode !== 'off'}
                aria-label="पुन्हा वाजवा मोड बदला"
                className={`inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-full border transition ${
                  playbackPrefs.repeatMode !== 'off'
                    ? 'border-maroon bg-maroon text-[#FFF9EC]'
                    : 'border-[#E6DCCB] bg-white text-[#5E4431] hover:bg-[#F5EFE4]'
                }`}
              >
                {playbackPrefs.repeatMode === 'one' ? (
                  <Repeat1 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {watchUrl && (
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[#E6DCCB] bg-white px-3 py-1 text-[11px] font-semibold text-maroon hover:bg-[#F5EFE4]"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                <span>YouTube</span>
              </a>
            )}
          </div>
        )}
      </div>

      {/* Sleek Instagram/Spotify-style Persistent Mini Player Bar */}
      <div className="flex items-center gap-2.5 rounded-2xl border border-[#EAE2D3] bg-white/95 px-2.5 py-2 shadow-[0_8px_28px_-12px_rgba(36,25,20,0.28)] backdrop-blur-lg">
        {/* Thumbnail / Expand trigger */}
        <button
          type="button"
          onClick={toggleExpanded}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? 'व्हिडिओ लपवा' : 'व्हिडिओ दाखवा'}
          className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-maroon to-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/50"
        >
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={activeTrack.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center font-devanagari text-lg font-bold text-[#FFF9EC]">
              {deity.monogram}
            </span>
          )}
        </button>

        {/* Track info */}
        <button
          type="button"
          onClick={toggleExpanded}
          className="min-w-0 flex-1 text-left focus-visible:outline-none"
        >
          <p className="truncate text-[13px] font-bold leading-tight text-[#241914]">
            {activeTrack.title}
          </p>
          <p className="mt-0.5 truncate text-[11px] leading-tight text-[#7A6355]">
            {activeTrack.artist || queueLabel || deity.nameMarathi}
            {queue.length > 1 && (
              <span className="tabular-nums">
                {' '}· {activeTrackIndex + 1}/{queue.length}
              </span>
            )}
          </p>
        </button>

        {/* Quick Controls */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => toggleFavorite(activeTrack)}
            aria-pressed={isFavorite}
            aria-label={
              isFavorite ? 'आवडत्या गाण्यांतून काढा' : 'आवडत्या गाण्यांत जोडा'
            }
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-[#FAF3E6] ${
              isFavorite ? 'text-rose-600' : 'text-[#6B5446]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>

          {queue.length > 1 && (
            <button
              type="button"
              onClick={prevTrack}
              aria-label="मागील गाणे"
              className="hidden h-9 w-9 items-center justify-center rounded-full text-[#241914] transition hover:bg-[#FAF3E6] sm:inline-flex"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            data-testid="mini-player-play-pause"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'थांबवा' : 'सुरू करा'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-maroon text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618]"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px] fill-current" aria-hidden="true" />
            )}
          </button>

          {queue.length > 1 && (
            <button
              type="button"
              data-testid="mini-player-next"
              onClick={() => nextTrack(false)}
              aria-label="पुढील गाणे"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#241914] transition hover:bg-[#FAF3E6]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            data-testid="mini-player-expand"
            onClick={toggleExpanded}
            aria-label={isExpanded ? 'व्हिडिओ लपवा' : 'व्हिडिओ दाखवा'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#6B5446] transition hover:bg-[#FAF3E6]"
          >
            {isExpanded ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            data-testid="mini-player-close"
            onClick={closePlayer}
            aria-label="म्युझिक प्लेयर बंद करा"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#6B5446] transition hover:bg-red-50 hover:text-red-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
