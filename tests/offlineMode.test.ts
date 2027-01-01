import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MIN_AUTO_SYNC_GAP_MS,
  OFFLINE_AUTO_SAVE_PREF_KEY,
  OFFLINE_CACHE_PREFIX,
  clearOfflineCache,
  formatOfflineBytes,
  formatOfflineTimestamp,
  getOfflineAutoSaveEnabled,
  getOfflineCacheSummary,
  isLikelyNetworkError,
  offlineWriteBlockedMessage,
  readOfflineCache,
  removeOfflineCacheKey,
  setOfflineAutoSaveEnabled,
  shouldRunAutoOfflineSync,
  writeOfflineCache,
} from '../src/utils/offlineCache.ts';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: mock,
  });
  return {
    store,
    restore() {
      if (previous) {
        Object.defineProperty(globalThis, 'localStorage', previous);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    },
  };
}

test('isLikelyNetworkError distinguishes network outages from database/auth errors', () => {
  assert.equal(isLikelyNetworkError(new Error('Failed to fetch')), true);
  assert.equal(isLikelyNetworkError(new TypeError('NetworkError when attempting to fetch resource.')), true);
  assert.equal(isLikelyNetworkError({ message: 'Load failed' }), true);
  assert.equal(isLikelyNetworkError({ message: 'ERR_INTERNET_DISCONNECTED' }), true);
  assert.equal(isLikelyNetworkError({ code: 'PGRST301', message: 'JWT expired' }), false);
  assert.equal(isLikelyNetworkError({ code: '42501', message: 'permission denied' }), false);
  assert.equal(isLikelyNetworkError({ code: 'P0001', message: 'Failed to fetch rule' }), false);
  assert.equal(isLikelyNetworkError(null), false);
});

test('offlineCache enforces user/mandal scoping, handles corrupt JSON, summarizes, and clears cleanly', () => {
  const env = installMockLocalStorage();
  try {
    env.store.set('mandal_app_language', 'hi');

    assert.equal(
      writeOfflineCache(
        'mandal_context',
        { mandalId: 'mandal-1', role: 'admin', userId: 'user-a' },
        { userId: 'user-a', mandalId: 'mandal-1', savedAt: '2026-12-27T10:00:00.000Z' }
      ),
      true
    );
    assert.equal(
      writeOfflineCache('transactions', [{ id: 't1' }, { id: 't2' }], {
        mandalId: 'mandal-1',
        savedAt: '2026-12-27T11:30:00.000Z',
      }),
      true
    );
    assert.equal(
      writeOfflineCache(
        'path_bookings',
        { items: [{ id: 'b1' }], availability: [] },
        { mandalId: 'mandal-1', savedAt: '2026-12-27T11:00:00.000Z' }
      ),
      true
    );

    // Matching user/mandal succeeds
    const ctxOk = readOfflineCache<{ mandalId: string }>('mandal_context', {
      userId: 'user-a',
      mandalId: 'mandal-1',
    });
    assert.equal(ctxOk?.data.mandalId, 'mandal-1');

    // Different user or mandal is strictly rejected
    assert.equal(readOfflineCache('mandal_context', { userId: 'user-b' }), null);
    assert.equal(readOfflineCache('transactions', { mandalId: 'mandal-2' }), null);

    // Corrupt JSON fails safely
    env.store.set(OFFLINE_CACHE_PREFIX + 'members', '{invalid-json');
    assert.equal(readOfflineCache('members'), null);

    const summary = getOfflineCacheSummary();
    assert.equal(summary.hasAnyData, true);
    assert.equal(summary.lastSyncedAt, '2026-12-27T11:30:00.000Z');
    assert.equal(summary.datasets.transactions.count, 2);
    assert.equal(summary.datasets.path_bookings.count, 1);
    assert.equal(summary.datasets.members.available, false);
    assert.ok(summary.totalBytes > 0);

    removeOfflineCacheKey('path_bookings');
    assert.equal(readOfflineCache('path_bookings'), null);

    const removed = clearOfflineCache();
    assert.ok(removed.length >= 2);
    assert.equal(getOfflineCacheSummary().hasAnyData, false);
    // Unrelated keys remain intact
    assert.equal(env.store.get('mandal_app_language'), 'hi');
  } finally {
    env.restore();
  }
});

test('offline formatting helpers produce localized output for Marathi, Hindi, and English', () => {
  assert.equal(formatOfflineBytes(0), '0 KB');
  assert.equal(formatOfflineBytes(512), '512 B');
  assert.equal(formatOfflineBytes(2048), '2.0 KB');
  assert.equal(formatOfflineBytes(2 * 1024 * 1024), '2.00 MB');

  assert.equal(formatOfflineTimestamp(null, 'en'), 'Not synced yet');
  assert.equal(formatOfflineTimestamp(null, 'hi'), 'अभी सिंक नहीं हुआ');
  assert.equal(formatOfflineTimestamp(null, 'mr'), 'अद्याप जतन नाही');
  assert.ok(formatOfflineTimestamp('2026-12-27T10:30:00.000Z', 'en').length > 0);

  assert.match(offlineWriteBlockedMessage('en'), /offline/i);
  assert.match(offlineWriteBlockedMessage('hi'), /ऑफ़लाइन/);
  assert.match(offlineWriteBlockedMessage('mr'), /ऑफलाइन/);
});

test('PWA manifest, icons, service worker registration, and offline UI components meet pre-flight checklist', () => {
  const root = process.cwd();
  const viteConfig = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
  const tsconfig = JSON.parse(fs.readFileSync(path.join(root, 'tsconfig.json'), 'utf8'));
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const mainTsx = fs.readFileSync(path.join(root, 'src/main.tsx'), 'utf8');
  const layout = fs.readFileSync(path.join(root, 'src/components/layout/Layout.tsx'), 'utf8');
  const sidebar = fs.readFileSync(path.join(root, 'src/components/layout/Sidebar.tsx'), 'utf8');
  const settings = fs.readFileSync(path.join(root, 'src/pages/Settings.tsx'), 'utf8');
  const clearData = fs.readFileSync(path.join(root, 'src/services/clearDataService.ts'), 'utf8');

  assert.ok(viteConfig.includes('VitePWA('));
  assert.ok(viteConfig.includes("id: '/'"));
  assert.ok(viteConfig.includes("display: 'standalone'"));
  assert.ok(viteConfig.includes("purpose: 'any'"));
  assert.ok(viteConfig.includes("purpose: 'maskable'"));
  assert.ok(viteConfig.includes('enabled: true'));
  const shortNameMatch = viteConfig.match(/short_name:\s*'([^']+)'/);
  assert.ok(shortNameMatch && shortNameMatch[1].length <= 12, 'short_name must be <= 12 characters');

  assert.ok(tsconfig.compilerOptions.types.includes('vite-plugin-pwa/client'));
  assert.ok(html.includes('href="/apple-touch-icon.png"'));
  assert.ok(html.includes('name="mobile-web-app-capable"'));
  assert.ok(html.includes('name="apple-mobile-web-app-capable"'));
  assert.ok(mainTsx.includes("from 'virtual:pwa-register'"));
  assert.ok(layout.includes('<OfflineIndicator'));
  assert.ok(layout.includes('useAutoOfflineSync()'));
  const header = fs.readFileSync(path.join(root, 'src/components/layout/Header.tsx'), 'utf8');
  assert.ok(!header.includes('<HeaderOfflineSyncBadge'));
  const headerSyncBadge = fs.readFileSync(
    path.join(root, 'src/components/layout/HeaderOfflineSyncBadge.tsx'),
    'utf8'
  );
  assert.ok(headerSyncBadge.includes('header-offline-sync-badge'));
  assert.ok(headerSyncBadge.includes('header-sync-queue-count'));
  assert.ok(headerSyncBadge.includes('header-offline-sync-popover'));
  assert.ok(headerSyncBadge.includes('header-sync-now-btn'));
  assert.ok(headerSyncBadge.includes('/settings?section=offline'));
  assert.ok(sidebar.includes('<PWAInstallButton'));
  assert.ok(settings.includes('OfflineModeSettingsSection'));
  const offlineSection = fs.readFileSync(
    path.join(root, 'src/components/settings/OfflineModeSettingsSection.tsx'),
    'utf8'
  );
  assert.ok(offlineSection.includes('role="switch"'));
  assert.ok(offlineSection.includes('auto-offline-save-toggle'));
  assert.ok(clearData.includes("'shri_sundarkand_v1_'"));
  assert.ok(OFFLINE_CACHE_PREFIX.startsWith('shri_sundarkand_v1_'));
  assert.ok(OFFLINE_AUTO_SAVE_PREF_KEY.startsWith('shri_sundarkand_v1_'));

  for (const iconFile of [
    'pwa-192x192.png',
    'pwa-512x512.png',
    'pwa-maskable-512x512.png',
    'apple-touch-icon.png',
  ]) {
    const iconPath = path.join(root, 'public', iconFile);
    assert.ok(fs.existsSync(iconPath), `${iconFile} must exist in public/`);
    const bytes = fs.readFileSync(iconPath);
    assert.deepEqual(
      [...bytes.subarray(0, 8)],
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      `${iconFile} must be a valid PNG`
    );
  }
});

test('automatic offline save preference defaults ON, survives cache clear, and throttles auto-sync', () => {
  const env = installMockLocalStorage();
  try {
    assert.equal(getOfflineAutoSaveEnabled(), true);

    setOfflineAutoSaveEnabled(false);
    assert.equal(getOfflineAutoSaveEnabled(), false);

    // Clearing cached data keeps the user's auto-save preference intact
    writeOfflineCache('programs', [{ id: 'p1' }], { mandalId: 'm1' });
    clearOfflineCache();
    assert.equal(readOfflineCache('programs'), null);
    assert.equal(getOfflineAutoSaveEnabled(), false);

    setOfflineAutoSaveEnabled(true);
    assert.equal(getOfflineAutoSaveEnabled(), true);

    const baseNow = 1_000_000;
    assert.equal(
      shouldRunAutoOfflineSync({ enabled: false, isOnline: true, lastAttemptAt: null, now: baseNow }),
      false
    );
    assert.equal(
      shouldRunAutoOfflineSync({ enabled: true, isOnline: false, lastAttemptAt: null, now: baseNow }),
      false
    );
    assert.equal(
      shouldRunAutoOfflineSync({ enabled: true, isOnline: true, lastAttemptAt: null, now: baseNow }),
      true
    );
    assert.equal(
      shouldRunAutoOfflineSync({
        enabled: true,
        isOnline: true,
        lastAttemptAt: baseNow,
        now: baseNow + MIN_AUTO_SYNC_GAP_MS - 1000,
      }),
      false
    );
    assert.equal(
      shouldRunAutoOfflineSync({
        enabled: true,
        isOnline: true,
        lastAttemptAt: baseNow,
        now: baseNow + MIN_AUTO_SYNC_GAP_MS + 1000,
      }),
      true
    );
    // Manual force runs even when toggle is OFF or recently attempted (still requires online)
    assert.equal(
      shouldRunAutoOfflineSync({
        enabled: false,
        isOnline: true,
        lastAttemptAt: baseNow,
        now: baseNow + 1000,
        force: true,
      }),
      true
    );
    assert.equal(
      shouldRunAutoOfflineSync({
        enabled: true,
        isOnline: false,
        lastAttemptAt: null,
        now: baseNow,
        force: true,
      }),
      false
    );
  } finally {
    env.restore();
  }
});
