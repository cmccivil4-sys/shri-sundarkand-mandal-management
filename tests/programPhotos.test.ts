import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getProgramPhotoDimensions,
  getProgramPhotoExtension,
  getProgramPhotoObjectPath,
  validateProgramPhotoFile,
  PROGRAM_PHOTO_MAX_DIMENSION,
} from '../src/utils/programPhotos.ts';

describe('Program photo optimization helpers', () => {
  it('validates supported image types and the existing 5 MB limit', () => {
    assert.equal(validateProgramPhotoFile({ type: 'image/jpeg', size: 1000 }).valid, true);
    assert.equal(validateProgramPhotoFile({ type: 'image/png', size: 1000 }).valid, true);
    assert.equal(validateProgramPhotoFile({ type: 'image/webp', size: 1000 }).valid, true);
    assert.equal(validateProgramPhotoFile({ type: 'image/gif', size: 1000 }).valid, false);
    assert.equal(validateProgramPhotoFile({ type: 'image/jpeg', size: 5 * 1024 * 1024 + 1 }).valid, false);
  });

  it('keeps aspect ratio and caps the longest dimension at 1600px', () => {
    assert.deepEqual(getProgramPhotoDimensions(4000, 2000), { width: 1600, height: 800 });
    assert.deepEqual(getProgramPhotoDimensions(800, 600), { width: 800, height: 600 });
    assert.deepEqual(getProgramPhotoDimensions(1200, 2400), { width: 800, height: 1600 });
    assert.equal(PROGRAM_PHOTO_MAX_DIMENSION, 1600);
  });

  it('rejects invalid dimensions instead of producing broken canvas sizes', () => {
    assert.throws(() => getProgramPhotoDimensions(0, 100));
    assert.throws(() => getProgramPhotoDimensions(100, Number.NaN));
  });

  it('extracts only same-project photo paths inside the active Mandal folder', () => {
    const prefix = 'https://example.supabase.co/storage/v1/object/public/program-event-photos/';
    assert.equal(getProgramPhotoObjectPath(`${prefix}mandal-1/photo.webp`, prefix, 'mandal-1'), 'mandal-1/photo.webp');
    assert.equal(getProgramPhotoObjectPath('https://other.example/photo.webp', prefix, 'mandal-1'), null);
    assert.equal(getProgramPhotoObjectPath(`${prefix}mandal-2/photo.webp`, prefix, 'mandal-1'), null);
    assert.equal(getProgramPhotoObjectPath(`${prefix}mandal-1/%2E%2E/other.webp`, prefix, 'mandal-1'), null);
    assert.equal(getProgramPhotoObjectPath(`${prefix}mandal-1/`, prefix, 'mandal-1'), null);
  });

  it('chooses a storage extension that matches the uploaded MIME type', () => {
    assert.equal(getProgramPhotoExtension('image/webp'), 'webp');
    assert.equal(getProgramPhotoExtension('image/png'), 'png');
    assert.equal(getProgramPhotoExtension('image/jpeg'), 'jpg');
  });
});
