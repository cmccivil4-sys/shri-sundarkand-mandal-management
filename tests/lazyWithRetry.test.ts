import test from 'node:test';
import assert from 'node:assert/strict';
import { isDynamicImportError, retryDynamicImport } from '../src/utils/lazyWithRetry.ts';

test('isDynamicImportError detects Vite and browser dynamic import failures', () => {
  assert.equal(
    isDynamicImportError(new TypeError('Failed to fetch dynamically imported module: https://example.com/src/contexts/PinVerificationContext.tsx')),
    true
  );
  assert.equal(isDynamicImportError(new Error('Importing a module script failed.')), true);
  assert.equal(isDynamicImportError(new Error('Loading chunk 42 failed.')), true);
  assert.equal(isDynamicImportError(new Error('Regular render error')), false);
});

test('retryDynamicImport succeeds after a transient dynamic import failure', async () => {
  let attempts = 0;
  const result = await retryDynamicImport(async () => {
    attempts += 1;
    if (attempts < 2) {
      throw new TypeError('Failed to fetch dynamically imported module: /src/contexts/PinVerificationContext.tsx');
    }
    return { ok: true };
  }, 2, 1);

  assert.equal(attempts, 2);
  assert.deepEqual(result, { ok: true });
});

test('retryDynamicImport does not retry non-chunk errors', async () => {
  let attempts = 0;
  await assert.rejects(
    retryDynamicImport(async () => {
      attempts += 1;
      throw new Error('Unexpected bug');
    }, 2, 1),
    /Unexpected bug/
  );
  assert.equal(attempts, 1);
});

test('retryDynamicImport invokes reload hook once after retries are exhausted on chunk error', async () => {
  let attempts = 0;
  let reloads = 0;
  await assert.rejects(
    retryDynamicImport(
      async () => {
        attempts += 1;
        throw new TypeError('Failed to fetch dynamically imported module: /src/contexts/PinVerificationContext.tsx');
      },
      1,
      1,
      () => {
        reloads += 1;
        return false; // Simulate cooldown already used so promise rejects instead of hanging forever.
      }
    ),
    /Failed to fetch dynamically imported module/
  );
  assert.equal(attempts, 2);
  assert.equal(reloads, 1);
});
