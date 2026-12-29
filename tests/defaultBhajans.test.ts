import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_BHAJANS } from '../src/data/defaultBhajans.ts';
import {
  BHAJAN_COVER_THEMES,
  applyBhajanOrder,
  getBhajanCoverThemeMeta,
  isSafeCoverImageUrl,
  moveItemId,
  shiftItemId,
  validateCoverImageFile,
} from '../src/utils/bhajan.ts';

describe('default bhajans collection', () => {
  it('provides 8 built-in devotional bhajans with full Unicode text', () => {
    assert.ok(DEFAULT_BHAJANS.length >= 8);
    for (const bhajan of DEFAULT_BHAJANS) {
      assert.ok(bhajan.title.trim().length > 0);
      assert.ok(bhajan.firstLine.trim().length > 0);
      assert.ok((bhajan.unicodeText ?? '').trim().length > 50);
      assert.equal(bhajan.isBuiltIn, true);
    }
  });

  it('does not include listen / audio player controls in BhajanCollection', () => {
    const src = fs.readFileSync(path.resolve('src/pages/BhajanCollection.tsx'), 'utf8');
    assert.equal(src.includes('BhajanAudioPlayer'), false);
    assert.equal(src.includes('handleListenTrack'), false);
    assert.equal(src.includes('भक्ती सूर ऐका'), false);
    assert.match(src, /मुखपृष्ठ संपादित करा/);
    assert.match(src, /BhajanCoverEditor/);
  });

  it('renders Favorites folder below SundarkandReader with long-press reordering', () => {
    const src = fs.readFileSync(path.resolve('src/pages/BhajanCollection.tsx'), 'utf8');
    const readerIdx = src.indexOf('<SundarkandReader');
    const favoritesIdx = src.indexOf('id="favorite-bhajans-heading"');
    const libraryIdx = src.indexOf('id="bhajan-library-heading"');
    assert.ok(readerIdx !== -1 && favoritesIdx !== -1 && libraryIdx !== -1);
    assert.ok(readerIdx < favoritesIdx && favoritesIdx < libraryIdx);
    assert.match(src, /आवडते भजन/);
    assert.match(src, /startLongPress/);
    assert.match(src, /data-bhajan-order-id/);
  });

  it('validates cover image URLs, file uploads, and devotional cover themes', () => {
    assert.ok(BHAJAN_COVER_THEMES.length >= 5);
    assert.equal(getBhajanCoverThemeMeta('maroon').id, 'maroon');
    assert.equal(getBhajanCoverThemeMeta(undefined).id, 'cream');

    assert.equal(isSafeCoverImageUrl('https://example.com/cover.jpg'), true);
    assert.equal(isSafeCoverImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
    assert.equal(isSafeCoverImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(isSafeCoverImageUrl('javascript:alert(1)'), false);

    assert.equal(validateCoverImageFile({ name: 'cover.jpg', size: 50000, type: 'image/jpeg' }).valid, true);
    assert.equal(validateCoverImageFile({ name: 'cover.webp', size: 50000, type: 'image/webp' }).valid, true);
    assert.equal(validateCoverImageFile({ name: 'vector.svg', size: 5000, type: 'image/svg+xml' }).valid, false);
    assert.equal(validateCoverImageFile({ name: 'huge.png', size: 5 * 1024 * 1024, type: 'image/png' }).valid, false);
  });

  it('applies custom order, moves items, and clamps shift bounds cleanly', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    assert.deepEqual(
      applyBhajanOrder(items, ['c', 'a']).map((x) => x.id),
      ['c', 'a', 'b', 'd'],
    );
    assert.deepEqual(
      applyBhajanOrder(items, []).map((x) => x.id),
      ['a', 'b', 'c', 'd'],
    );
    assert.deepEqual(
      applyBhajanOrder(items, ['missing', 'd']).map((x) => x.id),
      ['d', 'a', 'b', 'c'],
    );

    assert.deepEqual(moveItemId(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c']);
    assert.deepEqual(moveItemId(['a', 'b', 'c'], 'b', 'b'), ['a', 'b', 'c']);
    assert.deepEqual(moveItemId(['a', 'b', 'c'], 'x', 'b'), ['a', 'b', 'c']);

    assert.deepEqual(shiftItemId(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
    assert.deepEqual(shiftItemId(['a', 'b', 'c'], 'b', 1), ['a', 'c', 'b']);
    assert.deepEqual(shiftItemId(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
    assert.deepEqual(shiftItemId(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c']);
    assert.deepEqual(shiftItemId(['a', 'b', 'c'], 'missing', 1), ['a', 'b', 'c']);
  });
});
