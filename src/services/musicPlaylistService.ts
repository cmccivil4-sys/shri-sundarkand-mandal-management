import {
  buildYouTubeWatchUrl,
  extractYouTubeVideoId,
  type MusicCategory,
  type MusicTrack,
} from '../utils/music';

export interface MusicTrackInput {
  title: string;
  artist?: string;
  category: MusicCategory;
  youtubeUrl: string;
  durationLabel?: string;
}

export interface MusicPlaylistAdapter {
  listTracks(): Promise<{ items: MusicTrack[]; backendConnected: boolean }>;
  addTrack(input: MusicTrackInput): Promise<MusicTrack>;
  removeTrack(id: string): Promise<void>;
}

/**
 * Isolated frontend-only adapter for YouTube-backed playlists (Bhajan, Sundarkand, Kirtan).
 * Live persistence will connect to the approved backend API contract once supplied.
 */
const memoryTracks: MusicTrack[] = [];

export const musicPlaylistService: MusicPlaylistAdapter = {
  async listTracks() {
    return {
      items: [...memoryTracks],
      backendConnected: false,
    };
  },

  async addTrack(input: MusicTrackInput) {
    if (!input.title.trim()) {
      throw new Error('भजन / कीर्तनाचे शीर्षक आवश्यक आहे.');
    }
    const videoId = extractYouTubeVideoId(input.youtubeUrl);
    if (!videoId) {
      throw new Error('कृपया वैध YouTube लिंक किंवा ११-अक्षरी व्हिडिओ ID प्रविष्ट करा.');
    }
    const canonicalUrl = buildYouTubeWatchUrl(videoId) ?? input.youtubeUrl.trim();
    const track: MusicTrack = {
      id: `music-preview-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: input.title.trim(),
      artist: input.artist?.trim() || undefined,
      category: input.category,
      youtubeUrl: canonicalUrl,
      youtubeVideoId: videoId,
      durationLabel: input.durationLabel?.trim() || undefined,
      addedAt: new Date().toISOString(),
    };
    memoryTracks.unshift(track);
    return track;
  },

  async removeTrack(id: string) {
    const idx = memoryTracks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('निवडलेला ट्रॅक आढळला नाही.');
    memoryTracks.splice(idx, 1);
  },
};
