export type MusicCategory = 'Bhajan' | 'Sundarkand' | 'Kirtan';

export const MUSIC_CATEGORY_LABELS: Record<MusicCategory, string> = {
  Bhajan: 'भजन',
  Sundarkand: 'सुंदरकांड',
  Kirtan: 'कीर्तन',
};

export interface MusicTrack {
  id: string;
  title: string;
  artist?: string;
  category: MusicCategory;
  youtubeUrl: string;
  youtubeVideoId: string;
  durationLabel?: string;
  addedAt: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts and validates an 11-character YouTube video ID from standard
 * youtube.com, youtu.be, or youtube-nocookie.com URLs.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

  let candidate: string | null = null;
  if (host === 'youtu.be') {
    candidate = parsed.pathname.replace(/^\//, '').split('/')[0] || null;
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    if (parsed.pathname === '/watch') {
      candidate = parsed.searchParams.get('v');
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')) {
        candidate = parts[1];
      }
    }
  }

  return candidate && YOUTUBE_ID_RE.test(candidate) ? candidate : null;
}

export function buildYouTubeEmbedUrl(videoId: string): string | null {
  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
}

export function buildYouTubeWatchUrl(videoId: string): string | null {
  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function filterMusicTracksByCategory(
  tracks: MusicTrack[],
  category: 'ALL' | MusicCategory
): MusicTrack[] {
  if (category === 'ALL') return tracks;
  return tracks.filter((t) => t.category === category);
}
