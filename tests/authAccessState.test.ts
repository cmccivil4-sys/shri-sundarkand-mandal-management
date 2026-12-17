import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePostAuthGateState } from '../src/utils/authAccessState';

test('grants immediate app access when active mandal membership exists', () => {
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: true,
      checkingAccessStatus: false,
      mandalInitialized: true,
    }),
    'app'
  );
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: true,
      checkingAccessStatus: true,
      mandalInitialized: null,
    }),
    'app'
  );
});

test('shows loading while access status check is in flight without membership', () => {
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: false,
      checkingAccessStatus: true,
      mandalInitialized: null,
    }),
    'loading'
  );
});

test('allows primary mandal bootstrap only when verified uninitialized (hasMandal === false)', () => {
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: false,
      checkingAccessStatus: false,
      mandalInitialized: false,
    }),
    'bootstrap'
  );
});

test('shows pending designation approval screen for User when mandal already exists or status is indeterminate', () => {
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: false,
      checkingAccessStatus: false,
      mandalInitialized: true,
    }),
    'pending_approval'
  );
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: false,
      checkingAccessStatus: false,
      mandalInitialized: null,
    }),
    'pending_approval'
  );
});
