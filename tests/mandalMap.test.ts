import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MANDIR_COORDS,
  DEFAULT_MANDIR_MAP_URL,
  extractCoordsFromMapUrl,
  isValidGoogleMapsUrl,
  resolveMapPreviewTarget,
} from '../src/utils/mandalMap.ts';

describe('Mandal Google Maps URL and preview target helpers', () => {
  it('validates official Google Maps URLs and rejects unsafe or unrelated URLs', () => {
    assert.equal(isValidGoogleMapsUrl(DEFAULT_MANDIR_MAP_URL), true);
    assert.equal(
      isValidGoogleMapsUrl('https://www.google.com/maps/place/Hanuman+Mandir/@20.0181375,79.2841959,155m'),
      true
    );
    assert.equal(isValidGoogleMapsUrl('https://goo.gl/maps/abc123'), true);
    assert.equal(isValidGoogleMapsUrl('https://example.com/maps/place'), false);
    assert.equal(isValidGoogleMapsUrl('javascript:alert(1)'), false);
    assert.equal(isValidGoogleMapsUrl(''), false);
  });

  it('extracts coordinates from full Google Maps URLs', () => {
    assert.deepEqual(
      extractCoordsFromMapUrl(
        'https://www.google.com/maps/place/Hanuman+Mandir/@20.0181375,79.2841959,155m/data=!3m1!1e3!8m2!3d20.018071!4d79.283555'
      ),
      { lat: 20.018071, lng: 79.283555 }
    );
    assert.deepEqual(
      extractCoordsFromMapUrl('https://www.google.com/maps/@20.02,79.29,15z'),
      { lat: 20.02, lng: 79.29 }
    );
    assert.deepEqual(
      extractCoordsFromMapUrl('https://maps.google.com/?q=19.99,79.30'),
      { lat: 19.99, lng: 79.3 }
    );
    assert.equal(extractCoordsFromMapUrl(DEFAULT_MANDIR_MAP_URL), null);
  });

  it('resolves default Hanuman Mandir coordinates for the short link and custom coords for full URLs', () => {
    const defaultTarget = resolveMapPreviewTarget(DEFAULT_MANDIR_MAP_URL);
    assert.equal(defaultTarget.mapUrl, DEFAULT_MANDIR_MAP_URL);
    assert.deepEqual(defaultTarget.center, DEFAULT_MANDIR_COORDS);

    const customTarget = resolveMapPreviewTarget('https://maps.google.com/?q=20.05,79.32');
    assert.deepEqual(customTarget.center, { lat: 20.05, lng: 79.32 });

    const invalidFallback = resolveMapPreviewTarget('https://evil.example/phish');
    assert.equal(invalidFallback.mapUrl, DEFAULT_MANDIR_MAP_URL);
    assert.deepEqual(invalidFallback.center, DEFAULT_MANDIR_COORDS);
  });
});
