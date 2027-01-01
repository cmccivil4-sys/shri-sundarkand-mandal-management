import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldInvalidateOfflineIdentity, type CachedMandalContext } from '../src/utils/offlineCache';

const cached: CachedMandalContext = {
  userId: 'user-a',
  mandalId: 'mandal-a',
  role: 'admin',
};

test('offline identity remains valid for the same user, Mandal, and role', () => {
  assert.equal(
    shouldInvalidateOfflineIdentity(cached, {
      userId: 'user-a',
      mandalId: 'mandal-a',
      role: 'admin',
    }),
    false
  );
});

test('offline identity is invalidated when the authenticated user changes', () => {
  assert.equal(shouldInvalidateOfflineIdentity(cached, { userId: 'user-b' }), true);
});

test('offline identity is invalidated when the active Mandal changes', () => {
  assert.equal(
    shouldInvalidateOfflineIdentity(cached, {
      userId: 'user-a',
      mandalId: 'mandal-b',
    }),
    true
  );
});

test('offline identity is invalidated when the role changes or is downgraded', () => {
  assert.equal(
    shouldInvalidateOfflineIdentity(cached, {
      userId: 'user-a',
      mandalId: 'mandal-a',
      role: 'member',
    }),
    true
  );
});

test('missing legacy context and signed-out identity fail closed', () => {
  assert.equal(shouldInvalidateOfflineIdentity(null, { userId: 'user-a' }), true);
  assert.equal(shouldInvalidateOfflineIdentity(cached, { userId: null }), true);
});

test('forced session replacement invalidates cached identity even for the same user', () => {
  assert.equal(
    shouldInvalidateOfflineIdentity(cached, {
      userId: 'user-a',
      force: true,
    }),
    true
  );
});
