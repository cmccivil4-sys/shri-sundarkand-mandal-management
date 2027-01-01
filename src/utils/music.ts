export type MusicCategory = 'Bhajan' | 'Sundarkand' | 'Kirtan';

export const MUSIC_CATEGORY_LABELS: Record<MusicCategory, string> = {
  Bhajan: 'भजन',
  Sundarkand: 'सुंदरकांड',
  Kirtan: 'कीर्तन',
};

export type DeityId =
  | 'hanuman'
  | 'ram'
  | 'vitthal'
  | 'shiv'
  | 'ganesh'
  | 'krishna'
  | 'datta'
  | 'devi'
  | 'other';

export interface DeityProfile {
  id: DeityId;
  nameMarathi: string;
  nameEnglish: string;
  subtitle: string;
  monogram: string;
  fallbackGradient: string;
  accentText: string;
}

export const DEITY_PROFILES: DeityProfile[] = [
  {
    id: 'hanuman',
    nameMarathi: 'श्री हनुमान',
    nameEnglish: 'Shri Hanuman',
    subtitle: 'चालीसा, सुंदरकांड व मारुती स्तोत्र',
    monogram: 'ह',
    fallbackGradient: 'from-[#8B3A1E] via-[#B45309] to-[#6E1A1D]',
    accentText: 'text-[#8B3A1E]',
  },
  {
    id: 'ram',
    nameMarathi: 'श्री राम',
    nameEnglish: 'Shri Ram',
    subtitle: 'रामरक्षा, रामधुन व रामायण स्तुती',
    monogram: 'रा',
    fallbackGradient: 'from-[#6E1A1D] via-[#92400E] to-[#3B1517]',
    accentText: 'text-[#6E1A1D]',
  },
  {
    id: 'vitthal',
    nameMarathi: 'श्री विठ्ठल-पांडुरंग',
    nameEnglish: 'Shri Vitthal',
    subtitle: 'अभंग, वारी, हरीपाठ व पंढरी गीत',
    monogram: 'वि',
    fallbackGradient: 'from-[#3D2B1F] via-[#6B4423] to-[#1F4533]',
    accentText: 'text-[#4A321F]',
  },
  {
    id: 'shiv',
    nameMarathi: 'श्री शिव महाकाल',
    nameEnglish: 'Shri Shiv Mahakal',
    subtitle: 'शिवस्तुती, महाकाल व भोलेनाथ भजन',
    monogram: 'शि',
    fallbackGradient: 'from-[#283845] via-[#3B4E5E] to-[#5C4033]',
    accentText: 'text-[#283845]',
  },
  {
    id: 'ganesh',
    nameMarathi: 'श्री गणेश',
    nameEnglish: 'Shri Ganesh',
    subtitle: 'गणराय, मोरया व आरंभ स्तुती',
    monogram: 'ग',
    fallbackGradient: 'from-[#9A2A1D] via-[#B45309] to-[#6E1A1D]',
    accentText: 'text-[#9A2A1D]',
  },
  {
    id: 'krishna',
    nameMarathi: 'श्री कृष्ण',
    nameEnglish: 'Shri Krishna',
    subtitle: 'मुरलीधर, राधाकृष्ण व जगन्नाथ भजन',
    monogram: 'कृ',
    fallbackGradient: 'from-[#1F4533] via-[#2C5E46] to-[#6E1A1D]',
    accentText: 'text-[#1F4533]',
  },
  {
    id: 'datta',
    nameMarathi: 'श्री दत्तगुरु',
    nameEnglish: 'Shri Dattatreya',
    subtitle: 'दत्त स्तुती, दिगंबरा व गुरुमंत्र',
    monogram: 'द',
    fallbackGradient: 'from-[#7C4A15] via-[#A16207] to-[#4A2C11]',
    accentText: 'text-[#7C4A15]',
  },
  {
    id: 'devi',
    nameMarathi: 'आई अंबाबाई / देवी',
    nameEnglish: 'Devi Ambabai',
    subtitle: 'गोंधळ, देवी आरती व अंबाबाई भजन',
    monogram: 'दे',
    fallbackGradient: 'from-[#7F1D1D] via-[#991B1B] to-[#6B3A2A]',
    accentText: 'text-[#7F1D1D]',
  },
  {
    id: 'other',
    nameMarathi: 'इतर भक्ती व संत गीत',
    nameEnglish: 'Other Devotional',
    subtitle: 'शास्त्रीय भक्ती, नाट्यगीते व प्रेरक गीत',
    monogram: 'ॐ',
    fallbackGradient: 'from-[#4A3B32] via-[#6B4E3B] to-[#2C3E35]',
    accentText: 'text-[#4A3B32]',
  },
];

const DEITY_PROFILE_MAP: Record<DeityId, DeityProfile> = DEITY_PROFILES.reduce(
  (acc, profile) => {
    acc[profile.id] = profile;
    return acc;
  },
  {} as Record<DeityId, DeityProfile>
);

export function getDeityProfile(id: DeityId): DeityProfile {
  return DEITY_PROFILE_MAP[id] ?? DEITY_PROFILE_MAP.other;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist?: string;
  category: MusicCategory;
  deity?: DeityId;
  youtubeUrl: string;
  youtubeVideoId: string;
  youtubePlaylistId?: string;
  isPlaylist?: boolean;
  isBuiltIn?: boolean;
  durationLabel?: string;
  addedAt: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const YOUTUBE_PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{10,64}$/;

/**
 * Classifies a devotional track into a God Profile using explicit deity tag
 * or carefully scoped keyword matching (avoiding false positives like Shivaji Maharaj).
 */
export function inferTrackDeity(
  track: Pick<MusicTrack, 'title' | 'artist' | 'category' | 'deity'>
): DeityId {
  if (track.deity && DEITY_PROFILE_MAP[track.deity]) return track.deity;

  const text = track.title.toLowerCase();

  // Explicit guard: Chhatrapati Shivaji Maharaj songs are NOT Lord Shiva tracks.
  if (/\b(shivba|shivaray|shivaji|chhatrapati)\b/.test(text)) {
    return 'other';
  }

  // Shri Hanuman
  if (
    /\b(hanuman|maruti|sunderkand|sundarkand|sankat\s*mochan|more\s*sankat|balaji|bajrang|anjani|pawan\s*putra|chalisa)\b/.test(
      text
    )
  ) {
    return 'hanuman';
  }

  // Shri Ram (avoid matching "bhramara" or "ramdev")
  if (
    /\b(shri\s*ram|sri\s*ram|ram\s*raksha|ram\s*dhun|ram\s*anthem|ram\s*ram|rama\s*rama|sita\s*ram|ramayan|ramayana|raghunath|raghupati|ayodhya|bhay\s*pragat\s*kripala|mangal\s*bhavan|jai\s*shri\s*ram|shri\s*ram\s*chandra)\b/.test(
      text
    )
  ) {
    return 'ram';
  }

  // Shri Ganesh
  if (
    /\b(ganesh|ganeshu|ganeshgalli|ganaraya|ganpati|ganpaticha|ganapati|gajavadan|gajanan|gajananaa|ganadhyaksh|moraya|morya|vinayak|vighnaharta|bappa|devbappa|siddhivinayak|lalbaug|lalbaugcha|ekdant|gaja\s*vaja)\b/.test(
      text
    ) ||
    text.includes('लालबागच्या')
  ) {
    return 'ganesh';
  }

  // Shri Dattatreya / Guru
  if (
    /\b(datta|dattatreya|digambara|anusuya\s*atri|gurubrahma|guru\s*murti|guruvashtakam|gurvashtakam|dhyan\s*mulam|satchit\s*swarupa|saibaba|swami\s*samarth|kakad\s*arati|vasantgadkar)\b/.test(
      text
    )
  ) {
    return 'datta';
  }

  // Devi / Ambabai
  if (
    /\b(ambabai|ambabaicha|tulja|bhavani|durga|kali|mahalaxmi|lakshmi|devi|maai|mata|navratri|gondhal|saraswati)\b/.test(
      text
    )
  ) {
    return 'devi';
  }

  // Shri Shiv / Mahakal
  if (
    /\b(shiv|shiva|shivaay|shivstuti|shankar|shankara|mahakal|mahadev|bhola|bholenath|namami\s*shamishan|kailash|kailasho|rudra|neelkanth|umapatim)\b/.test(
      text
    )
  ) {
    return 'shiv';
  }

  // Shri Krishna / Radha / Jagannath
  if (
    /\b(krishna|krishnaya|radha|radhadhar|radhakrishna|radharaman|hare\s*krishna|hare\s*murari|achyutam|keshavam|keshav|palanhaare|dhenu\s*charaye|maakhan\s*chori|muraliwala|murlidhar|mohan|kanha|govind|gopal|hari\s*aala|vasudev|vasudevaya|vasu\s*dev|jagannath|neelachal|vrindavan|banke\s*bihari|shyama)\b/.test(
      text
    )
  ) {
    return 'krishna';
  }

  // Shri Vitthal / Pandurang / Wari / Sant Abhang
  if (
    /\b(vithu|vitthal|vitthalla|vithal|pandurang|pandhari|pandhri|pandharpur|pandharpuricha|rakhumaai|rakhumai|mauli|dnyanoba|gnyanoba|dnyaneshwari|tukaram|haripath|abhang|vaari|wari|aalndi|alandi|samadhi|samadhiche|kanoba|bhramara|vaikunth|abir\s*gulal|taal\s*bole|chipalila|tribhuvaniche|savale\s*sundar|anandacha\s*kand|ata\s*kothe\s*dhaawe|maza\s*bhav\s*tujhe|majhe\s*jivichi|santanche|aga\s*nirguna|lahan\s*lahan\s*mule)\b/.test(
      text
    ) ||
    text.includes('वैष्णवांची') ||
    text.includes('विठ्ठल') ||
    text.includes('पांडुरंग')
  ) {
    return 'vitthal';
  }

  return 'other';
}

/**
 * Extracts and validates an 11-character YouTube video ID from standard
 * youtube.com, youtu.be, music.youtube.com, or youtube-nocookie.com URLs.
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
    host === 'music.youtube.com' ||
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

/**
 * Extracts and validates a YouTube or YouTube Music playlist ID from ?list=... URLs.
 */
export function extractYouTubePlaylistId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (
    host !== 'youtube.com' &&
    host !== 'm.youtube.com' &&
    host !== 'music.youtube.com' &&
    host !== 'youtube-nocookie.com'
  ) {
    return null;
  }

  const candidate = parsed.searchParams.get('list');
  return candidate && YOUTUBE_PLAYLIST_ID_RE.test(candidate) ? candidate : null;
}

export interface YouTubeEmbedOptions {
  autoplay?: boolean;
  enableJsApi?: boolean;
  origin?: string;
}

export function buildYouTubeEmbedUrl(
  videoId: string,
  options: YouTubeEmbedOptions = {}
): string | null {
  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  const params = new URLSearchParams({ rel: '0' });
  if (options.autoplay) params.set('autoplay', '1');
  if (options.enableJsApi) {
    params.set('enablejsapi', '1');
    if (options.origin && /^https?:\/\/[^/\s]+$/i.test(options.origin)) {
      params.set('origin', options.origin);
    }
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function buildYouTubeWatchUrl(videoId: string): string | null {
  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function buildYouTubeThumbnailUrl(videoId: string): string | null {
  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
}

export function buildYouTubePlaylistEmbedUrl(playlistId: string): string | null {
  if (!YOUTUBE_PLAYLIST_ID_RE.test(playlistId)) return null;
  return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(playlistId)}&rel=0`;
}

export function buildYouTubeMusicPlaylistUrl(playlistId: string): string | null {
  if (!YOUTUBE_PLAYLIST_ID_RE.test(playlistId)) return null;
  return `https://music.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
}

export function filterMusicTracksByCategory(
  tracks: MusicTrack[],
  category: 'ALL' | MusicCategory
): MusicTrack[] {
  if (category === 'ALL') return tracks;
  return tracks.filter((t) => t.category === category);
}

export const FAVORITE_TRACKS_STORAGE_KEY = 'sundarkand_music_favorites_v1';

/**
 * Removes duplicate tracks by YouTube video ID (keeping the first occurrence),
 * falling back to track ID when no video ID is present.
 */
export function dedupeMusicTracks(tracks: MusicTrack[]): MusicTrack[] {
  const seen = new Set<string>();
  const result: MusicTrack[] = [];
  for (const track of tracks) {
    const key = track.youtubeVideoId ? `vid:${track.youtubeVideoId}` : `id:${track.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(track);
  }
  return result;
}

/**
 * Safely parses stored favorite YouTube video IDs from localStorage JSON.
 */
export function parseFavoriteTrackIds(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const valid: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!YOUTUBE_ID_RE.test(trimmed) || seen.has(trimmed)) continue;
      seen.add(trimmed);
      valid.push(trimmed);
    }
    return valid;
  } catch {
    return [];
  }
}

/**
 * Toggles a YouTube video ID inside a favorites list, returning a new deduplicated array.
 */
export function toggleFavoriteTrackId(currentIds: string[], videoId: string): string[] {
  const trimmed = videoId.trim();
  if (!YOUTUBE_ID_RE.test(trimmed)) return currentIds;
  if (currentIds.includes(trimmed)) {
    return currentIds.filter((id) => id !== trimmed);
  }
  return [...currentIds, trimmed];
}

/**
 * Filters tracks by playlist, deity, category, favorites, and search query,
 * always deduplicating identical YouTube video IDs.
 */
export function filterMusicTracks(
  tracks: MusicTrack[],
  options: {
    playlistId?: 'ALL' | string;
    category?: 'ALL' | MusicCategory;
    deity?: 'ALL' | DeityId;
    query?: string;
    favoritesOnly?: boolean;
    favoriteIds?: ReadonlySet<string> | string[];
  } = {}
): MusicTrack[] {
  const playlistId = options.playlistId ?? 'ALL';
  const category = options.category ?? 'ALL';
  const deity = options.deity ?? 'ALL';
  const q = (options.query ?? '').trim().toLowerCase();
  const favoritesOnly = options.favoritesOnly ?? false;
  const favSet = options.favoriteIds
    ? options.favoriteIds instanceof Set
      ? options.favoriteIds
      : new Set(options.favoriteIds)
    : null;

  const seenVideoIds = new Set<string>();
  const result: MusicTrack[] = [];

  for (const track of tracks) {
    if (playlistId !== 'ALL' && track.youtubePlaylistId !== playlistId) continue;
    if (category !== 'ALL' && track.category !== category) continue;
    if (favoritesOnly && (!favSet || !favSet.has(track.youtubeVideoId))) continue;
    const trackDeity = inferTrackDeity(track);
    if (deity !== 'ALL' && trackDeity !== deity) continue;
    if (q) {
      const profile = getDeityProfile(trackDeity);
      const hay =
        `${track.title} ${track.artist ?? ''} ${MUSIC_CATEGORY_LABELS[track.category]} ${profile.nameMarathi} ${profile.nameEnglish}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    if (track.youtubeVideoId) {
      if (seenVideoIds.has(track.youtubeVideoId)) continue;
      seenVideoIds.add(track.youtubeVideoId);
    }
    result.push(track);
  }

  return result;
}

export interface DeityProfileGroup {
  profile: DeityProfile;
  tracks: MusicTrack[];
}

/**
 * Groups deduplicated tracks into curated God Profiles preserving profile order.
 */
export function groupTracksByDeity(tracks: MusicTrack[]): DeityProfileGroup[] {
  const buckets = new Map<DeityId, MusicTrack[]>();
  for (const profile of DEITY_PROFILES) {
    buckets.set(profile.id, []);
  }

  for (const track of tracks) {
    const id = inferTrackDeity(track);
    const list = buckets.get(id);
    if (list) list.push(track);
  }

  return DEITY_PROFILES.map((profile) => ({
    profile,
    tracks: buckets.get(profile.id) ?? [],
  }));
}

export type MusicRepeatMode = 'off' | 'all' | 'one';

export interface MusicPlaybackPrefs {
  shuffle: boolean;
  repeatMode: MusicRepeatMode;
  autoNext: boolean;
}

export const MUSIC_PLAYBACK_PREFS_STORAGE_KEY = 'sundarkand_music_playback_prefs_v1';

export const DEFAULT_PLAYBACK_PREFS: MusicPlaybackPrefs = {
  shuffle: false,
  repeatMode: 'all',
  autoNext: true,
};

export function parsePlaybackPrefs(raw: string | null): MusicPlaybackPrefs {
  if (!raw) return { ...DEFAULT_PLAYBACK_PREFS };
  try {
    const parsed = JSON.parse(raw) as Partial<MusicPlaybackPrefs>;
    const repeatMode: MusicRepeatMode =
      parsed.repeatMode === 'off' || parsed.repeatMode === 'all' || parsed.repeatMode === 'one'
        ? parsed.repeatMode
        : DEFAULT_PLAYBACK_PREFS.repeatMode;
    return {
      shuffle: typeof parsed.shuffle === 'boolean' ? parsed.shuffle : DEFAULT_PLAYBACK_PREFS.shuffle,
      repeatMode,
      autoNext: typeof parsed.autoNext === 'boolean' ? parsed.autoNext : DEFAULT_PLAYBACK_PREFS.autoNext,
    };
  } catch {
    return { ...DEFAULT_PLAYBACK_PREFS };
  }
}

export function cycleRepeatMode(mode: MusicRepeatMode): MusicRepeatMode {
  if (mode === 'off') return 'all';
  if (mode === 'all') return 'one';
  return 'off';
}

/**
 * Computes the next track index for manual prev/next clicks or automatic end-of-track transitions.
 * Returns null when playback should stop (e.g., auto-end on the last track with repeat='off').
 */
export function getNextTrackIndex(
  currentIndex: number,
  total: number,
  delta: -1 | 1,
  options: {
    shuffle?: boolean;
    repeatMode?: MusicRepeatMode;
    isAutoEnd?: boolean;
    random?: () => number;
  } = {}
): number | null {
  if (total <= 0) return null;
  const safeIndex = Math.max(0, Math.min(currentIndex, total - 1));
  const repeatMode = options.repeatMode ?? 'all';
  const shuffle = Boolean(options.shuffle);
  const isAutoEnd = Boolean(options.isAutoEnd);

  if (isAutoEnd && repeatMode === 'one') {
    return safeIndex;
  }

  if (total === 1) {
    if (isAutoEnd && repeatMode === 'off') return null;
    return 0;
  }

  if (shuffle) {
    const rng = options.random ?? Math.random;
    const raw = Math.floor(rng() * (total - 1));
    const clamped = Math.max(0, Math.min(raw, total - 2));
    return clamped >= safeIndex ? clamped + 1 : clamped;
  }

  const candidate = safeIndex + delta;
  if (candidate < 0) {
    return repeatMode === 'off' && isAutoEnd ? null : total - 1;
  }
  if (candidate >= total) {
    return repeatMode === 'off' && isAutoEnd ? null : 0;
  }
  return candidate;
}

/**
 * Accept player state messages only from the exact YouTube iframe currently mounted.
 * Origin checks use exact host matches; substring checks can trust attacker-controlled
 * lookalike domains such as youtube.com.attacker.example.
 */
export function isTrustedYouTubePlayerMessage(
  origin: string,
  source: MessageEventSource | null,
  expectedSource: MessageEventSource | null
): boolean {
  return (
    expectedSource !== null &&
    source === expectedSource &&
    (origin === 'https://www.youtube-nocookie.com' || origin === 'https://www.youtube.com')
  );
}
