import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateBhajanFile } from '../src/utils/bhajan.ts';
import { canDownloadBhajan } from '../supabase/functions/bhajan-library/authorization.ts';

describe('Bhajan Library file validation', () => {
  it('accepts PDF, DOC and DOCX files', () => {
    const files = [
      new File(['pdf'], 'aarti.pdf', { type: 'application/pdf' }),
      new File(['doc'], 'aarti.doc', { type: 'application/msword' }),
      new File(['docx'], 'aarti.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
    ];
    for (const file of files) {
      const result = validateBhajanFile(file);
      assert.equal(result.valid, true, result.error);
    }
  });

  it('rejects unsupported formats and files larger than 50 MiB', () => {
    const unsupported = new File(['script'], 'malware.exe', { type: 'application/octet-stream' });
    assert.equal(validateBhajanFile(unsupported).valid, false);

    const oversized = {
      name: 'too-large.pdf',
      type: 'application/pdf',
      size: 52_428_801,
    } as File;
    assert.equal(validateBhajanFile(oversized).valid, false);
  });
});

describe('Bhajan download authorization', () => {
  it('allows only Admin and Co-Admin downloads', () => {
    assert.equal(canDownloadBhajan('admin'), true);
    assert.equal(canDownloadBhajan('sub_admin'), true);
    assert.equal(canDownloadBhajan('member'), false);
    assert.equal(canDownloadBhajan('user'), false);
    assert.equal(canDownloadBhajan(null), false);
  });
});
