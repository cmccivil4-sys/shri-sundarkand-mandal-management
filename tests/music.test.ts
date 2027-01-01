import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_MUSIC_PLAYLISTS,
  BUILT_IN_MUSIC_TRACKS,
} from '../src/data/musicPlaylists.ts';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeMusicPlaylistUrl,
  buildYouTubePlaylistEmbedUrl,
  buildYouTubeThumbnailUrl,
  buildYouTubeWatchUrl,
  cycleRepeatMode,
  dedupeMusicTracks,
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  filterMusicTracks,
  filterMusicTracksByCategory,
  getNextTrackIndex,
  groupTracksByDeity,
  inferTrackDeity,
  isTrustedYouTubePlayerMessage,
  parseFavoriteTrackIds,
  parsePlaybackPrefs,
  toggleFavoriteTrackId,
  type MusicTrack,
} from '../src/utils/music.ts';

describe('Music YouTube link validation', () => {
  it('extracts valid IDs from watch, short, embed and shorts URLs', () => {
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=abcdefghijk'), 'abcdefghijk');
    assert.equal(extractYouTubeVideoId('https://youtu.be/abcdefghijk'), 'abcdefghijk');
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/embed/abcdefghijk'), 'abcdefghijk');
    assert.equal(extractYouTubeVideoId('https://youtube.com/shorts/abcdefghijk'), 'abcdefghijk');
    assert.equal(extractYouTubeVideoId('abcdefghijk'), 'abcdefghijk');
  });

  it('rejects malformed IDs, unsupported hosts and non-web protocols', () => {
    assert.equal(extractYouTubeVideoId('https://example.com/watch?v=abcdefghijk'), null);
    assert.equal(extractYouTubeVideoId('javascript:alert(1)'), null);
    assert.equal(extractYouTubeVideoId('abcdefghij'), null);
    assert.equal(extractYouTubeVideoId('https://youtube.com/watch?v=invalid!'), null);
  });

  it('builds safe YouTube embed, thumbnail and watch URLs', () => {
    assert.equal(buildYouTubeEmbedUrl('abcdefghijk'), 'https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0');
    assert.equal(buildYouTubeWatchUrl('abcdefghijk'), 'https://www.youtube.com/watch?v=abcdefghijk');
    assert.equal(buildYouTubeThumbnailUrl('abcdefghijk'), 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg');
    assert.equal(buildYouTubeEmbedUrl('invalid'), null);
    assert.equal(buildYouTubeWatchUrl('invalid'), null);
    assert.equal(buildYouTubeThumbnailUrl('invalid'), null);
  });

  it('extracts YouTube Music playlist IDs and builds safe playlist embed and watch URLs', () => {
    const sampleUrl = 'https://music.youtube.com/playlist?list=PLbN9z8L3KlEQ&si=ZNGCnlMkwJaV8rNo&drli=1';
    assert.equal(extractYouTubePlaylistId(sampleUrl), 'PLbN9z8L3KlEQ');
    assert.equal(
      buildYouTubePlaylistEmbedUrl('PLbN9z8L3KlEQ'),
      'https://www.youtube-nocookie.com/embed/videoseries?list=PLbN9z8L3KlEQ&rel=0'
    );
    assert.equal(
      buildYouTubeMusicPlaylistUrl('PLbN9z8L3KlEQ'),
      'https://music.youtube.com/playlist?list=PLbN9z8L3KlEQ'
    );
    assert.equal(extractYouTubePlaylistId('https://example.com/playlist?list=PLbN9z8L3KlEQ'), null);
    assert.equal(extractYouTubePlaylistId('javascript:alert(1)'), null);
    assert.equal(BUILT_IN_MUSIC_PLAYLISTS.length, 3);
    assert.equal(
      BUILT_IN_MUSIC_TRACKS.filter((p) => p.youtubePlaylistId === 'PLbN9z8L3KlEQ').length,
      17
    );
    assert.equal(
      BUILT_IN_MUSIC_TRACKS.filter((p) => p.youtubePlaylistId === 'PLZfMYuGQRUZo').length,
      94
    );
    assert.equal(
      BUILT_IN_MUSIC_TRACKS.filter((p) => p.youtubePlaylistId === 'PLLzM9TGJBvCY').length,
      19
    );
    // Excluded duplicate recordings and non-song math lecture
    const builtInIds = new Set(BUILT_IN_MUSIC_TRACKS.map((t) => t.youtubeVideoId));
    assert.equal(builtInIds.has('GccQdbAzkYI'), false); // MPSC Math 3h lecture
    assert.equal(builtInIds.has('gCXIUgHPdaM'), false); // duplicate Nama Ramayana (M.S. Subbulakshmi)
    assert.equal(builtInIds.has('MbEL5O1-yQQ'), false); // duplicate Buddhi De Moraya (Ninad S. Mhaisalkar)
    // Built-in playlist data itself has zero duplicate YouTube video IDs
    assert.equal(BUILT_IN_MUSIC_TRACKS.length, builtInIds.size);
    assert.equal(BUILT_IN_MUSIC_TRACKS.length, 130);
    assert.ok(
      BUILT_IN_MUSIC_TRACKS.every((p) => extractYouTubeVideoId(p.youtubeVideoId) === p.youtubeVideoId)
    );
    assert.ok(BUILT_IN_MUSIC_TRACKS.every((p) => p.title.length > 0));
    const uniqueAll = filterMusicTracks(BUILT_IN_MUSIC_TRACKS, { playlistId: 'ALL' });
    assert.equal(uniqueAll.length, 130);
    const chalisaMatches = filterMusicTracks(BUILT_IN_MUSIC_TRACKS, { query: 'chalisa' });
    assert.ok(chalisaMatches.length >= 2);
  });
});

describe('Music category filtering and God Profiles', () => {
  const tracks: MusicTrack[] = [
    { id: '1', title: 'Bhajan 1', category: 'Bhajan', youtubeUrl: 'https://www.youtube.com/watch?v=abcdefghijk', youtubeVideoId: 'abcdefghijk', addedAt: '2026-12-29T10:00:00Z' },
    { id: '2', title: 'Sundarkand 1', category: 'Sundarkand', youtubeUrl: 'https://www.youtube.com/watch?v=bcdefghijkl', youtubeVideoId: 'bcdefghijkl', addedAt: '2026-12-29T10:00:00Z' },
    { id: '3', title: 'Kirtan 1', category: 'Kirtan', youtubeUrl: 'https://www.youtube.com/watch?v=cdefghijklm', youtubeVideoId: 'cdefghijklm', addedAt: '2026-12-29T10:00:00Z' },
  ];

  it('filters by category and returns all tracks for ALL', () => {
    assert.deepEqual(filterMusicTracksByCategory(tracks, 'ALL').map((track) => track.id), ['1', '2', '3']);
    assert.deepEqual(filterMusicTracksByCategory(tracks, 'Bhajan').map((track) => track.id), ['1']);
    assert.deepEqual(filterMusicTracksByCategory(tracks, 'Sundarkand').map((track) => track.id), ['2']);
    assert.deepEqual(filterMusicTracksByCategory(tracks, 'Kirtan').map((track) => track.id), ['3']);
  });

  it('classifies songs accurately into deity profiles without singer-name false positives', () => {
    assert.equal(inferTrackDeity({ title: 'Hanuman Chalisa', artist: 'Mahendra Kapoor', category: 'Sundarkand' }), 'hanuman');
    assert.equal(inferTrackDeity({ title: 'Shri Ram Raksha Stotra', artist: 'Aditya Gadhvi', category: 'Sundarkand' }), 'ram');
    assert.equal(inferTrackDeity({ title: 'Vithu Mauli', artist: 'K Kshitij', category: 'Kirtan' }), 'vitthal');
    assert.equal(inferTrackDeity({ title: 'Dnyanoba Mauli Tukaram', artist: 'Shankar Mahadevan', category: 'Kirtan' }), 'vitthal');
    assert.equal(inferTrackDeity({ title: 'Jaikal Mahakal', artist: 'Amit Trivedi', category: 'Bhajan' }), 'shiv');
    assert.equal(inferTrackDeity({ title: 'Amacha Ganaraya', category: 'Bhajan' }), 'ganesh');
    assert.equal(inferTrackDeity({ title: 'Radha Gori Gori', artist: 'Indresh Upadhyay', category: 'Bhajan' }), 'krishna');
    assert.equal(inferTrackDeity({ title: 'Datta Digambara Ye Re', category: 'Bhajan' }), 'datta');
    assert.equal(inferTrackDeity({ title: 'Ambabai Chhand Tujha Lagla', category: 'Bhajan' }), 'devi');
    // Guards against false positives
    assert.equal(inferTrackDeity({ title: 'Shivba Raja Chhatrapati Zala Ra', category: 'Bhajan' }), 'other');
    assert.equal(inferTrackDeity({ title: 'Man Mandira', artist: 'Shankar Mahadevan', category: 'Bhajan' }), 'other');
    assert.equal(inferTrackDeity({ title: 'Samadhiche Sukh Sanda Ovaluni', category: 'Kirtan' }), 'vitthal');
    assert.equal(inferTrackDeity({ title: 'Achyutam Keshavam (Acoustic Version)', category: 'Bhajan' }), 'krishna');
    assert.equal(inferTrackDeity({ title: 'Guruvashtakam', category: 'Bhajan' }), 'datta');
    assert.equal(inferTrackDeity({ title: 'Aarti Of Lalbaugcha Raja', category: 'Bhajan' }), 'ganesh');
    assert.equal(inferTrackDeity({ title: 'San Gauri Ganpaticha Aala', category: 'Bhajan' }), 'ganesh');
    assert.equal(inferTrackDeity({ title: 'Deewana Hu Mahakal Ka', category: 'Bhajan' }), 'shiv');
  });

  it('groups all 130 unique built-in tracks across God Profiles without dropping any song', () => {
    const uniqueAll = filterMusicTracks(BUILT_IN_MUSIC_TRACKS, { playlistId: 'ALL' });
    const groups = groupTracksByDeity(uniqueAll);
    const totalGrouped = groups.reduce((sum, g) => sum + g.tracks.length, 0);
    assert.equal(totalGrouped, uniqueAll.length);
    const hanumanOnly = filterMusicTracks(BUILT_IN_MUSIC_TRACKS, { playlistId: 'ALL', deity: 'hanuman' });
    assert.equal(hanumanOnly.length, 7);
    const shivOnly = filterMusicTracks(BUILT_IN_MUSIC_TRACKS, { playlistId: 'ALL', deity: 'shiv' });
    assert.equal(shivOnly.length, 11);
    const ganeshOnly = filterMusicTracks(BUILT_IN_MUSIC_TRACKS, { playlistId: 'ALL', deity: 'ganesh' });
    assert.equal(ganeshOnly.length, 14);
    const krishnaOnly = filterMusicTracks(BUILT_IN_MUSIC_TRACKS, { playlistId: 'ALL', deity: 'krishna' });
    assert.equal(krishnaOnly.length, 19);
    const dattaOnly = filterMusicTracks(BUILT_IN_MUSIC_TRACKS, { playlistId: 'ALL', deity: 'datta' });
    assert.equal(dattaOnly.length, 7);
  });

  it('deduplicates tracks by YouTube video ID and manages favorite song IDs safely', () => {
    const duplicated = [tracks[0], { ...tracks[0], id: 'dup-1' }, tracks[1]];
    assert.deepEqual(dedupeMusicTracks(duplicated).map((t) => t.id), ['1', '2']);

    assert.deepEqual(parseFavoriteTrackIds(null), []);
    assert.deepEqual(parseFavoriteTrackIds('{bad json'), []);
    assert.deepEqual(
      parseFavoriteTrackIds(JSON.stringify(['abcdefghijk', 'invalid', 'abcdefghijk', 'bcdefghijkl'])),
      ['abcdefghijk', 'bcdefghijkl']
    );

    const added = toggleFavoriteTrackId([], 'abcdefghijk');
    assert.deepEqual(added, ['abcdefghijk']);
    assert.deepEqual(toggleFavoriteTrackId(added, 'invalid'), ['abcdefghijk']);
    assert.deepEqual(toggleFavoriteTrackId(added, 'abcdefghijk'), []);

    const favFiltered = filterMusicTracks(tracks, {
      favoritesOnly: true,
      favoriteIds: new Set(['bcdefghijkl']),
    });
    assert.deepEqual(favFiltered.map((t) => t.id), ['2']);
  });

  it('handles shuffle, repeat, auto-next index logic and embed JS API options', () => {
    assert.equal(cycleRepeatMode('off'), 'all');
    assert.equal(cycleRepeatMode('all'), 'one');
    assert.equal(cycleRepeatMode('one'), 'off');

    assert.deepEqual(parsePlaybackPrefs(null), {
      shuffle: false,
      repeatMode: 'all',
      autoNext: true,
    });
    assert.deepEqual(
      parsePlaybackPrefs(JSON.stringify({ shuffle: true, repeatMode: 'one', autoNext: false })),
      { shuffle: true, repeatMode: 'one', autoNext: false }
    );
    assert.deepEqual(parsePlaybackPrefs('{invalid'), {
      shuffle: false,
      repeatMode: 'all',
      autoNext: true,
    });

    // Sequential wrap / stop
    assert.equal(getNextTrackIndex(2, 3, 1, { repeatMode: 'all', isAutoEnd: true }), 0);
    assert.equal(getNextTrackIndex(2, 3, 1, { repeatMode: 'off', isAutoEnd: true }), null);
    assert.equal(getNextTrackIndex(0, 3, -1, { repeatMode: 'all' }), 2);

    // Repeat one stays on the current index on auto-end
    assert.equal(getNextTrackIndex(1, 3, 1, { repeatMode: 'one', isAutoEnd: true }), 1);

    // Shuffle avoids repeating the current track when multiple tracks exist
    assert.equal(
      getNextTrackIndex(1, 4, 1, { shuffle: true, random: () => 0.4 }),
      2
    );
    assert.equal(
      getNextTrackIndex(1, 4, 1, { shuffle: true, random: () => 0 }),
      0
    );

    // Embed URL supports autoplay & enablejsapi safely
    assert.equal(
      buildYouTubeEmbedUrl('abcdefghijk', {
        autoplay: true,
        enableJsApi: true,
        origin: 'https://example.com',
      }),
      'https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0&autoplay=1&enablejsapi=1&origin=https%3A%2F%2Fexample.com'
    );
  });
});


describe('YouTube player message source validation', () => {
  it('accepts messages only from the active iframe and exact allowed origins', () => {
    const iframeWindow = {} as MessageEventSource;
    assert.equal(
      isTrustedYouTubePlayerMessage('https://www.youtube-nocookie.com', iframeWindow, iframeWindow),
      true
    );
    assert.equal(
      isTrustedYouTubePlayerMessage('https://www.youtube.com', iframeWindow, iframeWindow),
      true
    );
  });

  it('rejects messages from other frames, lookalike origins and missing iframe references', () => {
    const iframeWindow = {} as MessageEventSource;
    const otherWindow = {} as MessageEventSource;
    assert.equal(
      isTrustedYouTubePlayerMessage('https://www.youtube.com', otherWindow, iframeWindow),
      false
    );
    assert.equal(
      isTrustedYouTubePlayerMessage('https://youtube.com.attacker.example', iframeWindow, iframeWindow),
      false
    );
    assert.equal(
      isTrustedYouTubePlayerMessage('https://www.youtube-nocookie.com.attacker.example', iframeWindow, iframeWindow),
      false
    );
    assert.equal(
      isTrustedYouTubePlayerMessage('https://www.youtube.com', iframeWindow, null),
      false
    );
  });
});
