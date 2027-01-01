import React, { useEffect, useRef, useState } from 'react';
import { Heart, Play, Trash2, Volume2 } from 'lucide-react';
import {
  MUSIC_CATEGORY_LABELS,
  buildYouTubeThumbnailUrl,
  getDeityProfile,
  inferTrackDeity,
  type MusicTrack,
} from '../../utils/music';

interface SongGridCardProps {
  track: MusicTrack;
  index: number;
  isSelected: boolean;
  isFavorite?: boolean;
  canManage: boolean;
  onSelect: (track: MusicTrack) => void;
  onToggleFavorite?: (track: MusicTrack) => void;
  onRemove?: (track: MusicTrack) => void;
  showDeityLabel?: boolean;
}

export const SongGridCard: React.FC<SongGridCardProps> = ({
  track,
  index,
  isSelected,
  isFavorite = false,
  canManage,
  onSelect,
  onToggleFavorite,
  onRemove,
  showDeityLabel = false,
}) => {
  const [thumbFailed, setThumbFailed] = useState(false);
  const [heartBurstKey, setHeartBurstKey] = useState(0);
  const burstTimerRef = useRef<number | null>(null);
  const thumbUrl = buildYouTubeThumbnailUrl(track.youtubeVideoId);
  const deity = getDeityProfile(inferTrackDeity(track));

  useEffect(() => {
    return () => {
      if (burstTimerRef.current !== null) {
        window.clearTimeout(burstTimerRef.current);
      }
    };
  }, []);

  const handleDoubleTapFavorite = () => {
    if (!onToggleFavorite) return;
    if (!isFavorite) {
      onToggleFavorite(track);
    }
    setHeartBurstKey((k) => k + 1);
    if (burstTimerRef.current !== null) {
      window.clearTimeout(burstTimerRef.current);
    }
    burstTimerRef.current = window.setTimeout(() => {
      setHeartBurstKey(0);
    }, 700);
  };

  return (
    <article
      onDoubleClick={handleDoubleTapFavorite}
      className={`group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-white transition-all duration-150 ${
        isSelected
          ? 'border-maroon ring-1 ring-maroon/20'
          : 'border-[#EAE2D3] hover:border-maroon/40'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(track)}
        aria-pressed={isSelected}
        className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/50 focus-visible:ring-inset"
      >
        {/* Thumbnail / Fallback */}
        <div
          className={`relative aspect-video w-full overflow-hidden bg-gradient-to-br ${deity.fallbackGradient}`}
        >
          {thumbUrl && !thumbFailed ? (
            <img
              src={thumbUrl}
              alt={track.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setThumbFailed(true)}
              className="h-full w-full object-cover contrast-[0.9] saturate-[0.84] brightness-[1.03] transition-[filter,transform] duration-300 ease-out group-hover:scale-[1.03] group-hover:contrast-100 group-hover:saturate-100"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-3 text-center text-[#FFF8EA]">
              <span className="font-devanagari text-3xl font-bold opacity-95">{deity.monogram}</span>
              <span className="line-clamp-1 text-[11px] font-medium text-[#FFF8EA]/85">
                {deity.nameMarathi}
              </span>
            </div>
          )}

          {/* Subtle scrim so play icon & index always maintain crisp contrast */}
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent"
            aria-hidden="true"
          />

          {/* Instagram-style double-tap heart burst */}
          {heartBurstKey > 0 && (
            <div
              key={heartBurstKey}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <Heart className="ig-heart-pop h-14 w-14 fill-white text-white drop-shadow-lg" />
            </div>
          )}

          {/* Track number (quiet top-left) */}
          <span
            className="absolute left-2.5 top-2 rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-[2px]"
            aria-hidden="true"
          >
            {index + 1}
          </span>

          {/* Active or hover play affordance */}
          <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
            {isSelected ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-maroon px-2.5 py-1 text-[11px] font-semibold text-[#FFF9EC] shadow-sm">
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>सुरू</span>
              </span>
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-maroon shadow-md transition-transform duration-150 group-hover:scale-105">
                <Play className="h-4 w-4 translate-x-[1px] fill-current" aria-hidden="true" />
              </span>
            )}
          </div>
        </div>

        {/* Metadata Body */}
        <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
          <h4 className="line-clamp-2 text-sm font-semibold leading-snug text-[#241914] group-hover:text-maroon transition-colors">
            {track.title}
          </h4>

          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#7A6355]">
            {showDeityLabel && (
              <>
                <span className="font-semibold text-maroon">{deity.nameMarathi}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{MUSIC_CATEGORY_LABELS[track.category]}</span>
            {track.artist && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[180px]">{track.artist}</span>
              </>
            )}
            {track.durationLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{track.durationLabel}</span>
              </>
            )}
          </p>
        </div>
      </button>

      {/* Favorite Heart toggle overlaid outside main <button> to preserve valid HTML nesting */}
      {onToggleFavorite && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(track);
          }}
          aria-pressed={isFavorite}
          aria-label={
            isFavorite
              ? `${track.title} आवडत्या गाण्यांतून काढा`
              : `${track.title} आवडत्या गाण्यांत जोडा`
          }
          title={isFavorite ? 'आवडत्या गाण्यांतून काढा' : 'आवडत्या गाण्यांत जोडा'}
          className={`absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full shadow-sm backdrop-blur-[2px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
            isFavorite
              ? 'bg-rose-600 text-white hover:bg-rose-700'
              : 'bg-black/45 text-white/95 hover:bg-black/65'
          }`}
        >
          <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} aria-hidden="true" />
        </button>
      )}

      {canManage && !track.isBuiltIn && onRemove && (
        <div className="flex justify-end border-t border-[#EFE8DB] px-3 py-2">
          <button
            type="button"
            onClick={() => onRemove(track)}
            aria-label={`${track.title} हटवा`}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>हटवा</span>
          </button>
        </div>
      )}
    </article>
  );
};
