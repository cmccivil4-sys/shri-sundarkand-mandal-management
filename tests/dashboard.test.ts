import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDashboardBalance,
  canAccessManagementModules,
  computeActiveProgramDashboardTotals,
  formatDashboardEventDate,
  getDashboardRoleLabel,
  isSafeEventImageUrl,
  normalizeDashboardOverview,
  shouldShowDashboardProgramSummary,
  type DashboardRole,
} from '../src/utils/dashboard';
import {
  buildCloudLifetimeSummary,
  buildCloudMonthSummary,
  type CloudTransaction,
} from '../src/utils/reportingSummary';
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
      const canViewFinance = role === 'admin' || role === 'sub_admin';
      assert.equal(calculateDashboardBalance(normalized.month), canViewFinance ? 7500 : 0);
      assert.equal(calculateDashboardBalance(normalized.lifetime), canViewFinance ? 32000 : 0);
      assert.equal(calculateDashboardBalance(normalized.monthRegular), canViewFinance ? 6000 : 0);
      assert.equal(calculateDashboardBalance(normalized.monthProgram), canViewFinance ? 1500 : 0);
      assert.equal(calculateDashboardBalance(normalized.lifetimeRegular), canViewFinance ? 20000 : 0);
      assert.equal(calculateDashboardBalance(normalized.lifetimeProgram), canViewFinance ? 12000 : 0);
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
      role: 'admin',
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

describe('Completed program exclusion on Dashboard and split in Reports', () => {
  it('normalizes activeProgramCount and hides Dashboard program summary when none are active', () => {
    const base = {
      mandalId: 'm-1',
      role: 'admin',
      mandalName: 'श्री सुंदरकांड मंडळ',
      currencySymbol: '₹',
      month: { income: 1000, expense: 200 },
      lifetime: { income: 5000, expense: 1000 },
      monthRegular: { income: 1000, expense: 200 },
      monthProgram: { income: 0, expense: 0 },
      lifetimeRegular: { income: 5000, expense: 1000 },
      lifetimeProgram: { income: 4000, expense: 2000 },
      upcomingEvents: [],
    };

    const closedOnly = normalizeDashboardOverview({ ...base, activeProgramCount: 0 });
    assert.ok(closedOnly);
    assert.equal(closedOnly.activeProgramCount, 0);
    assert.equal(shouldShowDashboardProgramSummary(closedOnly), false);

    const withNewProgram = normalizeDashboardOverview({ ...base, activeProgramCount: '2' });
    assert.ok(withNewProgram);
    assert.equal(withNewProgram.activeProgramCount, 2);
    assert.equal(shouldShowDashboardProgramSummary(withNewProgram), true);

    const negativeClamped = normalizeDashboardOverview({ ...base, activeProgramCount: -3 });
    assert.ok(negativeClamped);
    assert.equal(negativeClamped.activeProgramCount, 0);

    const legacyPayload = normalizeDashboardOverview(base);
    assert.ok(legacyPayload);
    assert.equal(legacyPayload.activeProgramCount, undefined);
    assert.equal(shouldShowDashboardProgramSummary(legacyPayload), true);
  });

  it('computes active-only Dashboard totals excluding COMPLETED programs', () => {
    const programs = [
      { id: 'prog-closed', status: 'COMPLETED' },
      { id: 'prog-new', status: 'PLANNED' },
      { id: 'prog-live', status: 'ONGOING' },
    ];
    const txs = [
      { txType: 'INCOME' as const, scope: 'REGULAR', amount: 5000, date: '2026-12-05', approvalStatus: 'APPROVED' },
      { txType: 'INCOME' as const, scope: 'PROGRAM', programId: 'prog-closed', amount: 3000, date: '2026-12-10', approvalStatus: 'APPROVED' },
      { txType: 'EXPENSE' as const, scope: 'PROGRAM', programId: 'prog-closed', amount: 1200, date: '2026-12-11', approvalStatus: 'APPROVED' },
      { txType: 'INCOME' as const, scope: 'PROGRAM', programId: 'prog-new', amount: 2500, date: '2026-12-20', approvalStatus: 'APPROVED' },
      { txType: 'EXPENSE' as const, scope: 'PROGRAM', programId: 'prog-live', amount: 800, date: '2026-11-15', approvalStatus: 'APPROVED' },
      { txType: 'INCOME' as const, scope: 'PROGRAM', programId: 'prog-new', amount: 999, date: '2026-12-22', approvalStatus: 'PENDING' },
      { txType: 'EXPENSE' as const, scope: 'PROGRAM', programId: 'prog-new', amount: 444, date: '2026-12-23', approvalStatus: 'APPROVED', cancelled: true },
    ];

    const res = computeActiveProgramDashboardTotals(txs, programs, '2026-12');
    assert.equal(res.activeProgramCount, 2);
    assert.deepEqual(res.monthProgram, { income: 2500, expense: 0 });
    assert.deepEqual(res.lifetimeProgram, { income: 2500, expense: 800 });

    const allClosed = computeActiveProgramDashboardTotals(
      txs,
      programs.map((p) => ({ ...p, status: 'COMPLETED' })),
      '2026-12'
    );
    assert.equal(allClosed.activeProgramCount, 0);
    assert.deepEqual(allClosed.monthProgram, { income: 0, expense: 0 });
    assert.deepEqual(allClosed.lifetimeProgram, { income: 0, expense: 0 });
  });

  it('splits Reports monthly and lifetime summaries into regular, active program, and closed program', () => {
    const programs = [
      { id: 'p-closed', status: 'COMPLETED' as const },
      { id: 'p-new', status: 'PLANNED' as const },
    ];
    const mkTx = (overrides: Partial<CloudTransaction> & { id: string }): CloudTransaction =>
      ({
        date: '2026-12-10',
        amount: 0,
        category: 'देणगी',
        description: 'test',
        paymentMode: 'CASH',
        scope: 'REGULAR',
        createdAt: '2026-12-10T00:00:00Z',
        txType: 'INCOME',
        approvalStatus: 'APPROVED',
        ...overrides,
      }) as CloudTransaction;

    const rows: CloudTransaction[] = [
      mkTx({ id: '1', scope: 'REGULAR', txType: 'INCOME', amount: 1000 }),
      mkTx({ id: '2', scope: 'REGULAR', txType: 'EXPENSE', amount: 200 }),
      mkTx({ id: '3', scope: 'PROGRAM', programId: 'p-closed', txType: 'INCOME', amount: 4000 }),
      mkTx({ id: '4', scope: 'PROGRAM', programId: 'p-closed', txType: 'EXPENSE', amount: 1500 }),
      mkTx({ id: '5', scope: 'PROGRAM', programId: 'p-new', txType: 'INCOME', amount: 2200 }),
      mkTx({ id: '6', scope: 'PROGRAM', programId: 'p-new', txType: 'EXPENSE', amount: 700 }),
      mkTx({ id: '7', date: '2026-11-10', scope: 'PROGRAM', programId: 'p-closed', txType: 'INCOME', amount: 500 }),
    ];

    const month = buildCloudMonthSummary(rows, '2026-12', programs);
    assert.equal(month.regular.balance, 800);
    assert.equal(month.program.totalIncome, 2200);
    assert.equal(month.program.totalExpense, 700);
    assert.equal(month.program.balance, 1500);
    assert.equal(month.closedProgram.totalIncome, 4000);
    assert.equal(month.closedProgram.totalExpense, 1500);
    assert.equal(month.closedProgram.balance, 2500);
    assert.equal(
      month.regular.totalIncome + month.program.totalIncome + month.closedProgram.totalIncome,
      month.consolidated.totalIncome
    );
    assert.equal(
      month.regular.totalExpense + month.program.totalExpense + month.closedProgram.totalExpense,
      month.consolidated.totalExpense
    );
    assert.equal(
      month.regular.balance + month.program.balance + month.closedProgram.balance,
      month.consolidated.balance
    );

    const lifetime = buildCloudLifetimeSummary(rows, programs);
    assert.equal(lifetime.closedProgram.totalIncome, 4500);
    assert.equal(lifetime.program.totalIncome, 2200);
    assert.equal(
      lifetime.regular.balance + lifetime.program.balance + lifetime.closedProgram.balance,
      lifetime.consolidated.balance
    );
  });
});
