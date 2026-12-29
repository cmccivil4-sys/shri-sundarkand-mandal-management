import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_BHAJANS } from '../src/data/defaultBhajans.ts';
import {
  BHAJAN_COVER_THEMES,
  getBhajanCoverThemeMeta,
  isSafeCoverImageUrl,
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
});
