import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_PROGRAM_STATUS_OPTIONS,
  PROGRAM_STATUS_META,
  canRescheduleProgram,
  canTransitionProgramStatus,
  filterProgramTransactionsByTab,
  formatProgramDateMarathi,
  getAllowedProgramStatusOptions,
  getProgramCounts,
  getProgramTransactions,
  groupProgramsByStatus,
  isProgramCompleted,
  isValidProgramStatus,
  summarizeProgramTransactions,
  validateProgramUpdateGuard,
  type ProgramTransactionLike,
} from '../src/utils/programs.ts';

interface TestProgram {
  id: string;
  name: string;
  date: string;
  status: 'PLANNED' | 'ONGOING' | 'COMPLETED';
}

describe('Programs grouping and status lifecycle', () => {
  it('groups programs strictly into Upcoming, Running, and Closed without auto-closing past dates', () => {
    const programs: TestProgram[] = [
      { id: 'p-past-planned', name: 'जुन्या तारखेचा आगामी', date: '2020-01-01', status: 'PLANNED' },
      { id: 'p-future-planned', name: 'पुढचा आगामी', date: '2030-05-10', status: 'PLANNED' },
      { id: 'p-past-ongoing', name: 'सुरू उत्सव', date: '2021-04-15', status: 'ONGOING' },
      { id: 'p-closed-1', name: 'पूर्ण उत्सव २०२४', date: '2024-03-01', status: 'COMPLETED' },
      { id: 'p-closed-2', name: 'पूर्ण उत्सव २०२५', date: '2025-04-06', status: 'COMPLETED' },
    ];

    const grouped = groupProgramsByStatus(programs);

    assert.deepEqual(grouped.upcoming.map((p) => p.id), ['p-past-planned', 'p-future-planned']);
    assert.deepEqual(grouped.running.map((p) => p.id), ['p-past-ongoing']);
    assert.deepEqual(grouped.closed.map((p) => p.id), ['p-closed-2', 'p-closed-1']);

    assert.deepEqual(getProgramCounts(programs), {
      upcoming: 2,
      running: 1,
      closed: 2,
      total: 5,
    });
  });

  it('provides Marathi metadata and valid options for all three statuses', () => {
    assert.equal(PROGRAM_STATUS_META.PLANNED.sectionTitle, 'आगामी कार्यक्रम');
    assert.equal(PROGRAM_STATUS_META.ONGOING.sectionTitle, 'सुरू असलेले कार्यक्रम');
    assert.equal(PROGRAM_STATUS_META.COMPLETED.sectionTitle, 'बंद झालेले कार्यक्रम');
    assert.equal(ALLOWED_PROGRAM_STATUS_OPTIONS.length, 3);
    assert.equal(isValidProgramStatus('PLANNED'), true);
    assert.equal(isValidProgramStatus('ONGOING'), true);
    assert.equal(isValidProgramStatus('COMPLETED'), true);
    assert.equal(isValidProgramStatus('ARCHIVED'), false);
  });

  it('prevents reopening or rescheduling a program once completed', () => {
    assert.equal(isProgramCompleted('COMPLETED'), true);
    assert.equal(isProgramCompleted('PLANNED'), false);
    assert.equal(isProgramCompleted('ONGOING'), false);

    assert.equal(canRescheduleProgram('PLANNED'), true);
    assert.equal(canRescheduleProgram('ONGOING'), true);
    assert.equal(canRescheduleProgram('COMPLETED'), false);

    assert.equal(canTransitionProgramStatus('PLANNED', 'ONGOING'), true);
    assert.equal(canTransitionProgramStatus('PLANNED', 'COMPLETED'), true);
    assert.equal(canTransitionProgramStatus('ONGOING', 'COMPLETED'), true);
    assert.equal(canTransitionProgramStatus('COMPLETED', 'COMPLETED'), true);
    assert.equal(canTransitionProgramStatus('COMPLETED', 'PLANNED'), false);
    assert.equal(canTransitionProgramStatus('COMPLETED', 'ONGOING'), false);

    assert.equal(getAllowedProgramStatusOptions('PLANNED').length, 3);
    assert.equal(getAllowedProgramStatusOptions('ONGOING').length, 3);
    assert.deepEqual(
      getAllowedProgramStatusOptions('COMPLETED').map((o) => o.value),
      ['COMPLETED']
    );

    const closed = { status: 'COMPLETED' as const, date: '2026-04-10' };
    assert.equal(validateProgramUpdateGuard(closed, { status: 'PLANNED' }).allowed, false);
    assert.equal(validateProgramUpdateGuard(closed, { status: 'ONGOING' }).allowed, false);
    assert.equal(validateProgramUpdateGuard(closed, { date: '2026-05-01' }).allowed, false);
    assert.equal(validateProgramUpdateGuard(closed, { date: '2026-04-10', status: 'COMPLETED' }).allowed, true);
    assert.equal(validateProgramUpdateGuard({ status: 'PLANNED', date: '2026-04-10' }, { date: '2026-05-01' }).allowed, true);
  });
});

describe('Strict program_id transaction isolation and totals', () => {
  const sampleRows: ProgramTransactionLike[] = [
    // Program A (same name as Program B in UI, different ID!)
    { id: 'tx-a-inc-1', tx_type: 'INCOME', amount: 5000, scope: 'PROGRAM', program_id: 'prog-a', cancelled: false, approval_status: 'APPROVED' },
    { id: 'tx-a-inc-2', tx_type: 'INCOME', amount: '1250.50', scope: 'PROGRAM', program_id: 'prog-a', cancelled: false, approval_status: 'APPROVED' },
    { id: 'tx-a-exp-1', tx_type: 'EXPENSE', amount: 2200.25, scope: 'PROGRAM', program_id: 'prog-a', cancelled: false, approval_status: 'APPROVED' },
    // Pending, rejected, cancelled inside Program A
    { id: 'tx-a-exp-pending', tx_type: 'EXPENSE', amount: 900, scope: 'PROGRAM', program_id: 'prog-a', cancelled: false, approval_status: 'PENDING' },
    { id: 'tx-a-exp-rejected', tx_type: 'EXPENSE', amount: 400, scope: 'PROGRAM', program_id: 'prog-a', cancelled: false, approval_status: 'REJECTED' },
    { id: 'tx-a-inc-cancelled', tx_type: 'INCOME', amount: 1000, scope: 'PROGRAM', program_id: 'prog-a', cancelled: true, approval_status: 'APPROVED' },
    // Program B (different ID, must never leak into A)
    { id: 'tx-b-inc-1', tx_type: 'INCOME', amount: 15000, scope: 'PROGRAM', program_id: 'prog-b', cancelled: false, approval_status: 'APPROVED' },
    { id: 'tx-b-exp-1', tx_type: 'EXPENSE', amount: 3000, scope: 'PROGRAM', program_id: 'prog-b', cancelled: false, approval_status: 'APPROVED' },
    // Regular mandal transaction (even if malformed program_id exists, scope REGULAR must be excluded)
    { id: 'tx-reg-1', tx_type: 'INCOME', amount: 7000, scope: 'REGULAR', program_id: null, cancelled: false, approval_status: 'APPROVED' },
    { id: 'tx-reg-malformed', tx_type: 'EXPENSE', amount: 500, scope: 'REGULAR', program_id: 'prog-a', cancelled: false, approval_status: 'APPROVED' },
  ];

  it('returns only transactions matching exact scope=PROGRAM and exact program_id', () => {
    const aRows = getProgramTransactions(sampleRows, 'prog-a');
    assert.deepEqual(aRows.map((r) => r.id), [
      'tx-a-inc-1',
      'tx-a-inc-2',
      'tx-a-exp-1',
      'tx-a-exp-pending',
      'tx-a-exp-rejected',
      'tx-a-inc-cancelled',
    ]);

    const bRows = getProgramTransactions(sampleRows, 'prog-b');
    assert.deepEqual(bRows.map((r) => r.id), ['tx-b-inc-1', 'tx-b-exp-1']);

    assert.deepEqual(getProgramTransactions(sampleRows, ''), []);
    assert.deepEqual(getProgramTransactions(sampleRows, 'prog-nonexistent'), []);
  });

  it('calculates accurate income, expense, and balance excluding pending, rejected, and cancelled rows', () => {
    const summaryA = summarizeProgramTransactions(sampleRows, 'prog-a');
    assert.deepEqual(summaryA, {
      totalIncome: 6250.5,
      totalExpense: 2200.25,
      balance: 4050.25,
      incomeCount: 2,
      expenseCount: 1,
      approvedCount: 3,
      pendingCount: 1,
      rejectedCount: 1,
      cancelledCount: 1,
      totalCount: 6,
    });

    const summaryB = summarizeProgramTransactions(sampleRows, 'prog-b');
    assert.deepEqual(summaryB, {
      totalIncome: 15000,
      totalExpense: 3000,
      balance: 12000,
      incomeCount: 1,
      expenseCount: 1,
      approvedCount: 2,
      pendingCount: 0,
      rejectedCount: 0,
      cancelledCount: 0,
      totalCount: 2,
    });

    const summaryEmpty = summarizeProgramTransactions(sampleRows, 'prog-empty');
    assert.deepEqual(summaryEmpty, {
      totalIncome: 0,
      totalExpense: 0,
      balance: 0,
      incomeCount: 0,
      expenseCount: 0,
      approvedCount: 0,
      pendingCount: 0,
      rejectedCount: 0,
      cancelledCount: 0,
      totalCount: 0,
    });
  });

  it('filters program transactions cleanly by tab', () => {
    const aRows = getProgramTransactions(sampleRows, 'prog-a');
    assert.equal(filterProgramTransactionsByTab(aRows, 'ALL').length, 6);
    assert.equal(filterProgramTransactionsByTab(aRows, 'INCOME').length, 3);
    assert.equal(filterProgramTransactionsByTab(aRows, 'EXPENSE').length, 3);
  });

  it('formats ISO dates safely in UTC Marathi format', () => {
    assert.equal(formatProgramDateMarathi(''), '-');
    const formatted = formatProgramDateMarathi('2026-04-06');
    assert.ok(formatted.includes('2026') || formatted.includes('२०२६'));
  });
});
