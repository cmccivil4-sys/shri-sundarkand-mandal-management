export type MusicCategory = 'Bhajan' | 'Sundarkand' | 'Kirtan';

export const MUSIC_CATEGORY_LABELS: Record<MusicCategory, string> = {
  Bhajan: 'भजन',
  Sundarkand: 'सुंदरकांड',
  Kirtan: 'कीर्तन',
};

export interface MusicTrack {
  id: string;
  title: string;
  category: MusicCategory;
  youtubeVideoId: string;
  addedAt: string;
}

export interface MusicTrackInput {
  title: string;
  category: MusicCategory;
  youtubeUrl: string;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function extractYouTubeVideoId(raw: string): string | null {
  const value = raw.trim();
  if (YOUTUBE_ID_RE.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    let id: string | null = null;
    if (host === 'youtu.be') id = url.pathname.split('/').filter(Boolean)[0] ?? null;
    else if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else {
        const parts = url.pathname.split('/').filter(Boolean);
        if (parts.length >= 2 && ['embed', 'shorts', 'live'].includes(parts[0])) id = parts[1];
      }
    }
    return id && YOUTUBE_ID_RE.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function buildYouTubeEmbedUrl(videoId: string): string | null {
  return YOUTUBE_ID_RE.test(videoId)
    ? `https://www.youtube-nocookie.com/embed/${videoId}`
    : null;
}

export function buildYouTubeWatchUrl(videoId: string): string | null {
  return YOUTUBE_ID_RE.test(videoId)
    ? `https://www.youtube.com/watch?v=${videoId}`
    : null;
}

export function filterMusicTracksByCategory(
  tracks: MusicTrack[],
  category: 'ALL' | MusicCategory
): MusicTrack[] {
  return category === 'ALL' ? tracks : tracks.filter((track) => track.category === category);
}
