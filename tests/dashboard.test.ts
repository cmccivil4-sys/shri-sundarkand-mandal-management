import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDashboardBalance,
  canAccessManagementModules,
  formatDashboardEventDate,
  getDashboardRoleLabel,
  isSafeEventImageUrl,
  normalizeDashboardOverview,
  type DashboardRole,
} from '../src/utils/dashboard';
import {
  formatProgramPhotoSize,
  MAX_PROGRAM_PHOTO_BYTES,
  validateProgramPhotoFile,
} from '../src/utils/programPhotos';

describe('Dashboard overview and role-based access', () => {
  it('supports all four approved roles and restricts management modules to admin/sub_admin', () => {
    const roles: DashboardRole[] = ['admin', 'sub_admin', 'member', 'user'];
    for (const role of roles) {
      const normalized = normalizeDashboardOverview({
        mandalId: 'm-1',
        role,
        mandalName: 'श्री सुंदरकांड मंडळ, ऊर्जानगर',
        currencySymbol: '₹',
        month: { income: 12000, expense: 4500 },
        lifetime: { income: 50000, expense: 18000 },
        monthRegular: { income: 8000, expense: 2000 },
        monthProgram: { income: 4000, expense: 2500 },
        lifetimeRegular: { income: 30000, expense: 10000 },
        lifetimeProgram: { income: 20000, expense: 8000 },
        upcomingEvents: [],
      });
      assert.ok(normalized);
      assert.equal(normalized.role, role);
      assert.equal(calculateDashboardBalance(normalized.month), 7500);
      assert.equal(calculateDashboardBalance(normalized.lifetime), 32000);
      assert.equal(calculateDashboardBalance(normalized.monthRegular), 6000);
      assert.equal(calculateDashboardBalance(normalized.monthProgram), 1500);
      assert.equal(calculateDashboardBalance(normalized.lifetimeRegular), 20000);
      assert.equal(calculateDashboardBalance(normalized.lifetimeProgram), 12000);
    }

    assert.equal(getDashboardRoleLabel('admin'), 'Admin');
    assert.equal(getDashboardRoleLabel('sub_admin'), 'Co-Admin');
    assert.equal(getDashboardRoleLabel('member'), 'सभासद');
    assert.equal(getDashboardRoleLabel('user'), 'User');

    assert.equal(canAccessManagementModules('admin'), true);
    assert.equal(canAccessManagementModules('sub_admin'), true);
    assert.equal(canAccessManagementModules('member'), false);
    assert.equal(canAccessManagementModules('user'), false);
    assert.equal(canAccessManagementModules(null), false);
  });

  it('strips unexpected transaction detail fields so Dashboard stays aggregate-only', () => {
    const normalized = normalizeDashboardOverview({
      mandalId: 'm-1',
      role: 'user',
      mandalName: 'श्री सुंदरकांड मंडळ',
      currencySymbol: '₹',
      month: { income: '1000', expense: '250.5' },
      lifetime: { income: 5000, expense: null },
      monthRegular: { income: 600, expense: 100 },
      monthProgram: { income: 400, expense: 150 },
      lifetimeRegular: { income: 3000, expense: 1000 },
      lifetimeProgram: { income: 2000, expense: 500 },
      transactions: [{ id: 'tx-secret', payer: 'Private Donor', amount: 1000 }],
      upcomingEvents: [
        {
          id: 'ev-1',
          name: 'हनुमान जयंती',
          date: '2027-04-20',
          description: 'कार्यक्रमाचे तपशील',
          abstract: 'भक्तिमय सुंदरकांड पाठ, भजन आणि महाप्रसादाचे आयोजन.',
          imageUrl: 'https://example.com/hanuman.jpg',
          status: 'PLANNED',
          receiptNumber: 'R-999',
        },
        {
          id: 'ev-2',
          name: 'सप्ताह उत्सव',
          date: '2027-05-01',
          imageUrl: 'javascript:alert(1)',
          status: 'ONGOING',
        },
        {
          id: '',
          name: 'अवैध नोंद',
          date: '2027-06-01',
          status: 'PLANNED',
        },
      ],
    });

    assert.ok(normalized);
    assert.equal('transactions' in normalized, false);
    assert.equal(normalized.month.income, 1000);
    assert.equal(normalized.month.expense, 250.5);
    assert.equal(calculateDashboardBalance(normalized.month), 749.5);
    assert.equal(normalized.lifetime.expense, 0);
    assert.equal(normalized.monthRegular.income, 600);
    assert.equal(normalized.monthProgram.expense, 150);
    assert.equal(normalized.lifetimeRegular.expense, 1000);
    assert.equal(normalized.lifetimeProgram.income, 2000);
    assert.equal(normalized.upcomingEvents.length, 2);
    assert.equal(normalized.upcomingEvents[0].imageUrl, 'https://example.com/hanuman.jpg');
    assert.equal(normalized.upcomingEvents[0].abstract, 'भक्तिमय सुंदरकांड पाठ, भजन आणि महाप्रसादाचे आयोजन.');
    assert.equal('receiptNumber' in normalized.upcomingEvents[0], false);
    assert.equal(normalized.upcomingEvents[1].imageUrl, null);
    assert.equal(normalized.upcomingEvents[1].status, 'ONGOING');
  });

  it('rejects invalid payloads and unsafe event image URLs', () => {
    assert.equal(normalizeDashboardOverview(null), null);
    assert.equal(normalizeDashboardOverview([]), null);
    assert.equal(isSafeEventImageUrl('https://cdn.example.com/a.jpg'), true);
    assert.equal(isSafeEventImageUrl('http://localhost:3000/a.png'), true);
    assert.equal(isSafeEventImageUrl('javascript:alert(1)'), false);
    assert.equal(isSafeEventImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(formatDashboardEventDate(''), '-');
  });
});

describe('Program photo validation helpers', () => {
  it('accepts only JPG, PNG, and WEBP images up to 5 MB', () => {
    assert.equal(validateProgramPhotoFile(null).valid, true);
    assert.equal(validateProgramPhotoFile({ type: 'image/jpeg', size: 1024 }).valid, true);
    assert.equal(validateProgramPhotoFile({ type: 'image/png', size: MAX_PROGRAM_PHOTO_BYTES }).valid, true);
    assert.equal(validateProgramPhotoFile({ type: 'image/webp', size: 2048 }).valid, true);

    assert.equal(validateProgramPhotoFile({ type: 'image/svg+xml', size: 1024 }).valid, false);
    assert.equal(validateProgramPhotoFile({ type: 'image/gif', size: 1024 }).valid, false);
    assert.equal(validateProgramPhotoFile({ type: 'application/pdf', size: 1024 }).valid, false);
    assert.equal(validateProgramPhotoFile({ type: 'image/jpeg', size: MAX_PROGRAM_PHOTO_BYTES + 1 }).valid, false);
    assert.equal(validateProgramPhotoFile({ type: 'image/jpeg', size: 0 }).valid, false);
  });

  it('formats file sizes cleanly', () => {
    assert.equal(formatProgramPhotoSize(0), '0 KB');
    assert.equal(formatProgramPhotoSize(500), '1 KB');
    assert.equal(formatProgramPhotoSize(250 * 1024), '250 KB');
    assert.equal(formatProgramPhotoSize(2.5 * 1024 * 1024), '2.50 MB');
  });
});
