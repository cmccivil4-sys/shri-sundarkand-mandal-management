import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canManageNotifications,
  countUnreadNotifications,
  filterNotificationsByCategory,
  formatNotificationDate,
  formatShortNoticeDate,
  getNotificationCategoryMeta,
  getSeenNotificationIds,
  isNotificationCategory,
  markNotificationsSeen,
  sortNotifications,
  validateNotificationInput,
  type MandalNotification,
} from '../src/utils/notifications.ts';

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
    restore() {
      if (previous) {
        Object.defineProperty(globalThis, 'localStorage', previous);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    },
  };
}

const SAMPLE_ITEMS: MandalNotification[] = [
  {
    id: 'n1',
    title: 'शनिवार महाआरती सूचना',
    message: 'संध्याकाळी ७ वाजता सर्व सभासदांनी उपस्थित राहावे.',
    category: 'PROGRAM',
    pinned: false,
    createdByName: 'अध्यक्ष',
    createdByRole: 'admin',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
  },
  {
    id: 'n2',
    title: 'तातडीची बैठक',
    message: 'उद्या रात्री ८ वाजता मंडळ कार्यालयात बैठक आहे.',
    category: 'URGENT',
    pinned: true,
    createdByName: 'सह-व्यवस्थापक',
    createdByRole: 'sub_admin',
    createdAt: '2026-12-18T08:00:00.000Z',
    updatedAt: '2026-12-18T08:00:00.000Z',
  },
  {
    id: 'n3',
    title: 'Path Booking Open',
    message: 'January Saturday slots are now available.',
    category: 'PATH',
    pinned: false,
    createdByName: 'Admin',
    createdByRole: 'admin',
    createdAt: '2026-12-25T12:00:00.000Z',
    updatedAt: '2026-12-25T12:00:00.000Z',
  },
];

test('canManageNotifications strictly allows only admin and sub_admin', () => {
  assert.equal(canManageNotifications('admin'), true);
  assert.equal(canManageNotifications('sub_admin'), true);
  assert.equal(canManageNotifications('member'), false);
  assert.equal(canManageNotifications('user'), false);
  assert.equal(canManageNotifications(null), false);
  assert.equal(canManageNotifications(undefined), false);
});

test('isNotificationCategory validates allowed categories only', () => {
  assert.equal(isNotificationCategory('GENERAL'), true);
  assert.equal(isNotificationCategory('PROGRAM'), true);
  assert.equal(isNotificationCategory('PATH'), true);
  assert.equal(isNotificationCategory('URGENT'), true);
  assert.equal(isNotificationCategory('OTHER'), false);
  assert.equal(isNotificationCategory(''), false);
});

test('validateNotificationInput checks title, message, and category bounds', () => {
  assert.deepEqual(
    validateNotificationInput({
      title: 'नवीन सूचना',
      message: 'सविस्तर संदेश येथे आहे.',
      category: 'GENERAL',
    }),
    { valid: true, errors: [] }
  );

  const shortTitle = validateNotificationInput({
    title: 'अ',
    message: 'वैध संदेश',
    category: 'GENERAL',
  });
  assert.equal(shortTitle.valid, false);
  assert.ok(shortTitle.errors.length >= 1);

  const longTitle = validateNotificationInput({
    title: 'अ'.repeat(121),
    message: 'वैध संदेश',
    category: 'GENERAL',
  });
  assert.equal(longTitle.valid, false);

  const emptyMsg = validateNotificationInput({
    title: 'वैध शीर्षक',
    message: '   ',
    category: 'PROGRAM',
  });
  assert.equal(emptyMsg.valid, false);

  const longMsg = validateNotificationInput({
    title: 'वैध शीर्षक',
    message: 'x'.repeat(2001),
    category: 'PROGRAM',
  });
  assert.equal(longMsg.valid, false);

  const badCategory = validateNotificationInput({
    title: 'वैध शीर्षक',
    message: 'वैध संदेश',
    category: 'INVALID' as never,
  });
  assert.equal(badCategory.valid, false);
});

test('sortNotifications puts pinned first and supports newest and oldest ordering without mutating input', () => {
  const snapshotIds = SAMPLE_ITEMS.map((i) => i.id);
  const sorted = sortNotifications(SAMPLE_ITEMS);
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['n2', 'n3', 'n1']
  );
  const sortedOldest = sortNotifications(SAMPLE_ITEMS, 'oldest');
  assert.deepEqual(
    sortedOldest.map((i) => i.id),
    ['n2', 'n1', 'n3']
  );
  assert.deepEqual(
    SAMPLE_ITEMS.map((i) => i.id),
    snapshotIds
  );
});

test('filterNotificationsByCategory filters by category and search text', () => {
  assert.deepEqual(
    filterNotificationsByCategory(SAMPLE_ITEMS, 'URGENT').map((i) => i.id),
    ['n2']
  );
  assert.deepEqual(
    filterNotificationsByCategory(SAMPLE_ITEMS, 'ALL', 'saturday').map((i) => i.id),
    ['n3']
  );
  assert.deepEqual(
    filterNotificationsByCategory(SAMPLE_ITEMS, 'ALL', 'सह-व्यवस्थापक').map((i) => i.id),
    ['n2']
  );
  assert.deepEqual(filterNotificationsByCategory(SAMPLE_ITEMS, 'PROGRAM', 'saturday'), []);
});

test('getNotificationCategoryMeta and formatNotificationDate localize labels cleanly', () => {
  assert.equal(getNotificationCategoryMeta('URGENT', 'mr').label, 'तातडीची');
  assert.equal(getNotificationCategoryMeta('URGENT', 'hi').label, 'अत्यावश्यक');
  assert.equal(getNotificationCategoryMeta('URGENT', 'en').label, 'Urgent');
  assert.equal(getNotificationCategoryMeta('PATH', 'en').label, 'Path Booking');
  assert.equal(getNotificationCategoryMeta('GENERAL', 'mr').label, 'सामान्य');

  assert.equal(formatNotificationDate('not-a-date', 'en'), 'not-a-date');
  const formatted = formatNotificationDate('2026-12-25T12:00:00.000Z', 'en');
  assert.ok(formatted.includes('2026'));
  assert.equal(formatShortNoticeDate('2026-08-20'), '20/08/2026');
  assert.match(formatShortNoticeDate('2026-08-20T05:30:00.000Z'), /^\d{2}\/08\/2026$/);
  assert.equal(formatShortNoticeDate('invalid'), 'invalid');
});

test('seen notification tracking and unread counter work via localStorage', () => {
  const mock = installMockLocalStorage();
  try {
    assert.deepEqual(getSeenNotificationIds(), []);
    assert.equal(countUnreadNotifications(SAMPLE_ITEMS, getSeenNotificationIds()), 3);

    markNotificationsSeen(['n1', 'n2']);
    assert.deepEqual(getSeenNotificationIds().sort(), ['n1', 'n2']);
    assert.equal(countUnreadNotifications(SAMPLE_ITEMS, getSeenNotificationIds()), 1);

    markNotificationsSeen(['n2', 'n3']);
    assert.equal(countUnreadNotifications(SAMPLE_ITEMS, getSeenNotificationIds()), 0);
  } finally {
    mock.restore();
  }
});

test('draft mandal_notifications SQL migration is transactional, non-destructive, and RLS-hardened', () => {
  const migrationPath = path.resolve(
    'supabase/migrations/20261228020000_mandal_notifications_draft.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  assert.match(sql, /^-- DRAFT MIGRATION/m);
  assert.match(sql, /\bBEGIN;/);
  assert.match(sql, /\bCOMMIT;/);
  assert.doesNotMatch(sql, /\bDROP\s+TABLE\b/i);
  assert.doesNotMatch(sql, /\bTRUNCATE\b/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.mandal_notifications/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /FOR SELECT/i);
  assert.match(sql, /FOR INSERT/i);
  assert.match(sql, /FOR UPDATE/i);
  assert.match(sql, /FOR DELETE/i);
  assert.match(sql, /mm\.role IN \('admin', 'sub_admin'\)/);

  const testMigrationsScript = fs.readFileSync(path.resolve('scripts/test-migrations.sh'), 'utf8');
  assert.match(testMigrationsScript, /20261228020000_mandal_notifications_draft\.sql/);
});

test('Dashboard renders Upcoming Events and Recent Notices as two separate boxes and wires Notifications cleanly', () => {
  const dashboardSrc = fs.readFileSync(path.resolve('src/pages/Dashboard.tsx'), 'utf8');
  assert.match(dashboardSrc, /lg:grid-cols-2/);
  assert.match(dashboardSrc, /id="dashboard-box-events"/);
  assert.match(dashboardSrc, /id="dashboard-box-notifications"/);
  assert.doesNotMatch(dashboardSrc, /id="dashboard-box-running-programs"/);
  assert.doesNotMatch(dashboardSrc, /id="dashboard-box-closed-programs"/);
  assert.match(dashboardSrc, /<NotificationsPanel/);
  assert.match(dashboardSrc, /<UpcomingEventsWidget/);
  const upcomingWidgetSrc = fs.readFileSync(
    path.resolve('src/components/dashboard/UpcomingEventsWidget.tsx'),
    'utf8'
  );
  assert.match(upcomingWidgetSrc, /formatShortNoticeDate/);

  const programsSrc = fs.readFileSync(path.resolve('src/pages/Programs.tsx'), 'utf8');
  assert.match(programsSrc, /id="programs-running"/);
  assert.match(programsSrc, /id="programs-closed-folder"/);
  assert.match(programsSrc, /<ProgramStatusNoticeBox/);
  assert.match(programsSrc, /lg:grid-cols-2 lg:items-stretch/);

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /import\('\.\/pages\/Notifications'\)/);
  assert.match(appSrc, /path="\/notifications"/);

  const panelSrc = fs.readFileSync(
    path.resolve('src/components/notifications/NotificationsPanel.tsx'),
    'utf8'
  );
  assert.match(panelSrc, /canManageNotifications\(role\)/);
  assert.match(panelSrc, /\{canManage &&/);
  assert.match(panelSrc, /to="\/notifications"/);
  assert.match(panelSrc, /formatShortNoticeDate/);
  assert.match(panelSrc, /setSortOrder/);

  const i18nSrc = fs.readFileSync(path.resolve('src/utils/i18n.ts'), 'utf8');
  assert.match(i18nSrc, /\/notifications/);

  const offlineCacheSrc = fs.readFileSync(path.resolve('src/utils/offlineCache.ts'), 'utf8');
  assert.match(offlineCacheSrc, /'notifications'/);

  const offlineSyncSrc = fs.readFileSync(
    path.resolve('src/services/offlineSyncService.ts'),
    'utf8'
  );
  assert.match(offlineSyncSrc, /notificationService\.listNotifications/);
});
