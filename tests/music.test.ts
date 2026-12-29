import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  extractYouTubeVideoId,
  filterMusicTracksByCategory,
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

  it('builds safe YouTube embed and watch URLs', () => {
    assert.equal(buildYouTubeEmbedUrl('abcdefghijk'), 'https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0');
    assert.equal(buildYouTubeWatchUrl('abcdefghijk'), 'https://www.youtube.com/watch?v=abcdefghijk');
    assert.equal(buildYouTubeEmbedUrl('invalid'), null);
    assert.equal(buildYouTubeWatchUrl('invalid'), null);
  });
});

describe('Music category filtering', () => {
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
});
