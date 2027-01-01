import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';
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

type PlaylistRow = {
  id: string;
  title: string;
  is_published: boolean;
  sort_order: number;
  created_at: string;
  mandal_music_playlist_items: Array<{
    id: string;
    youtube_video_id: string;
    title: string;
    artist: string | null;
    duration_label: string | null;
    sort_order: number;
    is_active: boolean;
    created_at: string;
  }> | null;
};

const CATEGORY_TITLES: Record<MusicCategory, string> = {
  Bhajan: 'Bhajan',
  Sundarkand: 'Sundarkand',
  Kirtan: 'Kirtan',
};

function db() {
  if (!supabase) throw new Error('Supabase configuration missing.');
  return supabase;
}

function categoryFromTitle(title: string): MusicCategory | null {
  const value = title.trim().toLowerCase();
  if (value === 'bhajan') return 'Bhajan';
  if (value === 'sundarkand') return 'Sundarkand';
  if (value === 'kirtan') return 'Kirtan';
  return null;
}

function requireManager(role: string) {
  if (role !== 'admin' && role !== 'sub_admin') {
    throw new Error('फक्त Admin आणि Co-Admin संगीत प्लेलिस्ट व्यवस्थापित करू शकतात.');
  }
}

export const musicPlaylistService: MusicPlaylistAdapter = {
  async listTracks() {
    const { mandalId } = await getActiveMandalContext();
    const { data, error } = await db()
      .from('mandal_music_playlists')
      .select('id,title,is_published,sort_order,created_at,mandal_music_playlist_items(id,youtube_video_id,title,artist,duration_label,sort_order,is_active,created_at)')
      .eq('mandal_id', mandalId)
      .eq('is_published', true)
      .order('sort_order', { ascending: true });
    if (error) throw error;

    const playlists = (data ?? []) as unknown as PlaylistRow[];
    const items = playlists.flatMap((playlist) => {
      const category = categoryFromTitle(playlist.title);
      if (!category) return [];
      return (playlist.mandal_music_playlist_items ?? [])
        .filter((item) => item.is_active)
        .map((item) => ({
          id: item.id,
          title: item.title,
          artist: item.artist?.trim() || undefined,
          category,
          youtubeUrl: buildYouTubeWatchUrl(item.youtube_video_id) ?? '',
          youtubeVideoId: item.youtube_video_id,
          durationLabel: item.duration_label?.trim() || undefined,
          addedAt: item.created_at,
          playlistSort: playlist.sort_order,
          itemSort: item.sort_order,
        }));
    }).sort((a, b) => a.playlistSort - b.playlistSort || a.itemSort - b.itemSort)
      .map(({ playlistSort: _playlistSort, itemSort: _itemSort, ...track }) => track);

    return { items, backendConnected: true };
  },

  async addTrack(input) {
    const context = await getActiveMandalContext();
    requireManager(context.role);

    const title = input.title.trim();
    const artist = input.artist?.trim() || null;
    const durationLabel = input.durationLabel?.trim() || null;
    if (!title) throw new Error('ट्रॅकचे शीर्षक आवश्यक आहे.');
    if (title.length > 200) throw new Error('ट्रॅकचे शीर्षक 200 अक्षरांपेक्षा कमी असावे.');
    if (artist && artist.length > 160) throw new Error('कलाकाराचे नाव 160 अक्षरांपेक्षा कमी असावे.');
    if (durationLabel && durationLabel.length > 40) throw new Error('कालावधी 40 अक्षरांपेक्षा कमी असावा.');

    const videoId = extractYouTubeVideoId(input.youtubeUrl);
    if (!videoId) throw new Error('कृपया वैध YouTube लिंक किंवा 11-अक्षरी व्हिडिओ ID द्या.');

    const client = db();
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) throw new Error('Please sign in again.');

    const playlistTitle = CATEGORY_TITLES[input.category];
    const { data: existing, error: lookupError } = await client
      .from('mandal_music_playlists')
      .select('id,is_published')
      .eq('mandal_id', context.mandalId)
      .eq('title', playlistTitle)
      .order('sort_order', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (lookupError) throw lookupError;

    let playlistId = existing?.id as string | undefined;
    if (!playlistId) {
      const { data: createdPlaylist, error: createPlaylistError } = await client
        .from('mandal_music_playlists')
        .insert({
          mandal_id: context.mandalId,
          title: playlistTitle,
          description: `${playlistTitle} playlist`,
          is_published: true,
          created_by: authData.user.id,
          updated_by: authData.user.id,
        })
        .select('id')
        .single();
      if (createPlaylistError?.code === '23505') {
        // Another manager may have created this category playlist after our lookup.
        const { data: concurrentPlaylist, error: concurrentLookupError } = await client
          .from('mandal_music_playlists')
          .select('id,is_published')
          .eq('mandal_id', context.mandalId)
          .ilike('title', playlistTitle)
          .limit(1)
          .maybeSingle();
        if (concurrentLookupError) throw concurrentLookupError;
        if (!concurrentPlaylist) throw createPlaylistError;
        playlistId = concurrentPlaylist.id;
        if (concurrentPlaylist.is_published === false) {
          const { error: republishError } = await client
            .from('mandal_music_playlists')
            .update({ is_published: true, updated_by: authData.user.id })
            .eq('id', playlistId);
          if (republishError) throw republishError;
        }
      } else if (createPlaylistError) {
        throw createPlaylistError;
      } else {
        playlistId = createdPlaylist.id;
      }
    } else if (existing?.is_published === false && playlistId) {
      const { error: publishError } = await client
        .from('mandal_music_playlists')
        .update({ is_published: true, updated_by: authData.user.id })
        .eq('id', playlistId);
      if (publishError) throw publishError;
    }

    const { data: lastItem, error: orderError } = await client
      .from('mandal_music_playlist_items')
      .select('sort_order')
      .eq('playlist_id', playlistId)
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (orderError) throw orderError;

    const { data: created, error: insertError } = await client
      .from('mandal_music_playlist_items')
      .insert({
        playlist_id: playlistId,
        youtube_video_id: videoId,
        title,
        artist,
        duration_label: durationLabel,
        sort_order: (lastItem?.sort_order ?? 0) + 1,
        is_active: true,
      })
      .select('id,title,youtube_video_id,artist,duration_label,created_at')
      .single();
    if (insertError) {
      if (insertError.code === '23505') throw new Error('हा YouTube ट्रॅक या प्लेलिस्टमध्ये आधीपासून आहे.');
      throw insertError;
    }

    return {
      id: created.id,
      title: created.title,
      artist: created.artist?.trim() || undefined,
      category: input.category,
      youtubeUrl: buildYouTubeWatchUrl(created.youtube_video_id) ?? '',
      youtubeVideoId: created.youtube_video_id,
      durationLabel: created.duration_label?.trim() || undefined,
      addedAt: created.created_at,
    };
  },

  async removeTrack(id) {
    const context = await getActiveMandalContext();
    requireManager(context.role);
    const { error } = await db()
      .from('mandal_music_playlist_items')
      .delete()
      .eq('id', id);
    if (error) throw error;
  },
};
