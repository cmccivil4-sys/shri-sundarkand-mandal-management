import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_PULL_DISTANCE,
  PULL_TRIGGER_THRESHOLD,
  computePullDistance,
  getPullRefreshProgress,
  getPullRefreshStrings,
  shouldIgnorePullStart,
  shouldTriggerPullRefresh,
} from '../src/utils/pullToRefresh.ts';

test('computePullDistance applies elastic damping and clamps bounds cleanly', () => {
  assert.equal(computePullDistance(0), 0);
  assert.equal(computePullDistance(-40), 0);
  assert.equal(computePullDistance(Number.NaN), 0);

  const mid = computePullDistance(100);
  assert.ok(mid > 0 && mid < 100);
  assert.equal(computePullDistance(500), MAX_PULL_DISTANCE);
});

test('shouldTriggerPullRefresh and progress follow threshold strictly', () => {
  assert.equal(shouldTriggerPullRefresh(0), false);
  assert.equal(shouldTriggerPullRefresh(PULL_TRIGGER_THRESHOLD - 1), false);
  assert.equal(shouldTriggerPullRefresh(PULL_TRIGGER_THRESHOLD), true);
  assert.equal(shouldTriggerPullRefresh(PULL_TRIGGER_THRESHOLD + 20), true);

  assert.equal(getPullRefreshProgress(0), 0);
  assert.equal(getPullRefreshProgress(PULL_TRIGGER_THRESHOLD / 2), 0.5);
  assert.equal(getPullRefreshProgress(PULL_TRIGGER_THRESHOLD * 2), 1);
});

test('shouldIgnorePullStart protects form fields, dialogs, drag zones, and scrolled containers', () => {
  const base = {
    isFormControl: false,
    insideDialog: false,
    insideNoPullZone: false,
    hasScrolledParent: false,
    containerScrollTop: 0,
    windowScrollY: 0,
  };
  assert.equal(shouldIgnorePullStart(base), false);
  assert.equal(shouldIgnorePullStart({ ...base, isFormControl: true }), true);
  assert.equal(shouldIgnorePullStart({ ...base, insideDialog: true }), true);
  assert.equal(shouldIgnorePullStart({ ...base, insideNoPullZone: true }), true);
  assert.equal(shouldIgnorePullStart({ ...base, hasScrolledParent: true }), true);
  assert.equal(shouldIgnorePullStart({ ...base, containerScrollTop: 12 }), true);
  assert.equal(shouldIgnorePullStart({ ...base, windowScrollY: 20 }), true);
});

test('localized pull-to-refresh strings exist for Marathi, Hindi, and English', () => {
  assert.ok(getPullRefreshStrings('mr').pullHint.length > 0);
  assert.ok(getPullRefreshStrings('hi').releaseHint.length > 0);
  assert.match(getPullRefreshStrings('en').refreshing, /refresh/i);
});

test('Layout and Header wire PullToRefresh and live refresh button cleanly', () => {
  const root = process.cwd();
  const layout = fs.readFileSync(path.join(root, 'src/components/layout/Layout.tsx'), 'utf8');
  const header = fs.readFileSync(path.join(root, 'src/components/layout/Header.tsx'), 'utf8');

  assert.ok(layout.includes('<PullToRefresh'));
  assert.ok(layout.includes('flushOfflineQueue'));
  assert.ok(layout.includes('syncOfflineSnapshot'));
  assert.ok(layout.includes('emitMandalEventsChanged'));
  assert.ok(layout.includes('emitNotificationsChanged'));
  assert.ok(header.includes('header-refresh-btn'));
  assert.ok(header.includes('emitLiveRefreshRequested'));
});
