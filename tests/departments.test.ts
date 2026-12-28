import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACCOUNTING_DEPARTMENTS,
  buildDepartmentChangeAuditRecord,
  getDepartmentLabel,
  inferDepartmentFromCategoryAndScope,
  isAccountingDepartment,
  resolveTransactionDepartment,
  summarizeByDepartment,
} from '../src/utils/departments.ts';
import {
  buildCloudLifetimeSummary,
  buildCloudMonthSummary,
  type CloudTransaction,
} from '../src/utils/reportingSummary.ts';
import { translateUiText } from '../src/utils/i18n.ts';

test('defines exactly the five approved accounting departments with Marathi, Hindi, and English labels', () => {
  assert.deepEqual(
    ACCOUNTING_DEPARTMENTS.map((d) => d.code),
    ['PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER']
  );

  assert.equal(getDepartmentLabel('PUJA', 'mr'), 'पूजेचे पैसे विभाग');
  assert.equal(getDepartmentLabel('MAHAPRASAD', 'mr'), 'महाप्रसाद विभाग');
  assert.equal(getDepartmentLabel('KARYAKRAM_UTSAV', 'mr'), 'कार्यक्रम व उत्सव विभाग');
  assert.equal(getDepartmentLabel('HARIPATH', 'mr'), 'हरिपाठ विभाग');
  assert.equal(getDepartmentLabel('OTHER', 'mr'), 'इतर विभाग');

  for (const dept of ACCOUNTING_DEPARTMENTS) {
    assert.ok(isAccountingDepartment(dept.code));
    assert.ok(dept.labels.mr.length > 0);
    assert.ok(dept.labels.hi.length > 0);
    assert.ok(dept.labels.en.length > 0);
    assert.equal(translateUiText(dept.labels.mr, 'hi'), dept.labels.hi);
    assert.equal(translateUiText(dept.labels.mr, 'en'), dept.labels.en);
  }
  assert.equal(isAccountingDepartment('UNKNOWN'), false);
});

test('preserves backward compatibility with legacy REGULAR and PROGRAM rows via safe inference', () => {
  assert.equal(inferDepartmentFromCategoryAndScope('पूजा साहित्य', 'REGULAR'), 'PUJA');
  assert.equal(inferDepartmentFromCategoryAndScope('प्रसाद/भोजन', 'REGULAR'), 'MAHAPRASAD');
  assert.equal(inferDepartmentFromCategoryAndScope('हरिपाठ साहित्य', 'REGULAR'), 'HARIPATH');
  assert.equal(inferDepartmentFromCategoryAndScope('मंडप/सजावट', 'REGULAR'), 'KARYAKRAM_UTSAV');
  assert.equal(inferDepartmentFromCategoryAndScope('देणगी', 'PROGRAM'), 'KARYAKRAM_UTSAV');
  assert.equal(inferDepartmentFromCategoryAndScope('वीज/पाणी', 'REGULAR'), 'OTHER');

  // Explicit department always wins over category/scope inference
  assert.equal(
    resolveTransactionDepartment({ department: 'HARIPATH', category: 'देणगी', scope: 'PROGRAM' }),
    'HARIPATH'
  );
  // Legacy null/missing department falls back safely
  assert.equal(
    resolveTransactionDepartment({ department: null, category: 'पूजा देणगी', scope: 'REGULAR' }),
    'PUJA'
  );
});

test('summarizeByDepartment and reporting summaries reconcile exactly with consolidated totals', () => {
  const rows: CloudTransaction[] = [
    {
      id: 't1',
      txType: 'INCOME',
      date: '2026-12-02',
      category: 'पूजा देणगी',
      description: 'Pooja fund',
      amount: 1500,
      paymentMode: 'UPI',
      scope: 'REGULAR',
      department: 'PUJA',
      receiptRequired: false,
      approvalStatus: 'APPROVED',
      createdAt: '2026-12-02T10:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
    },
    {
      id: 't2',
      txType: 'EXPENSE',
      date: '2026-12-05',
      category: 'प्रसाद/भोजन',
      description: 'Mahaprasad groceries',
      amount: 900,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      approvalStatus: 'APPROVED',
      createdAt: '2026-12-05T10:00:00Z',
      updatedAt: '2026-12-05T10:00:00Z',
    },
    {
      id: 't3',
      txType: 'INCOME',
      date: '2026-12-07',
      category: 'कार्यक्रम देणगी',
      description: 'Utsav contribution',
      amount: 2000,
      paymentMode: 'BANK',
      scope: 'PROGRAM',
      programId: 'p1',
      receiptRequired: false,
      approvalStatus: 'APPROVED',
      createdAt: '2026-12-07T10:00:00Z',
      updatedAt: '2026-12-07T10:00:00Z',
    },
    {
      id: 't4',
      txType: 'EXPENSE',
      date: '2026-12-08',
      category: 'हरिपाठ साहित्य',
      description: 'Books',
      amount: 300,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      department: 'HARIPATH',
      approvalStatus: 'PENDING',
      createdAt: '2026-12-08T10:00:00Z',
      updatedAt: '2026-12-08T10:00:00Z',
    },
    {
      id: 't5',
      txType: 'EXPENSE',
      date: '2026-12-09',
      category: 'इतर खर्च',
      description: 'Cancelled entry',
      amount: 400,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      department: 'OTHER',
      cancelled: true,
      approvalStatus: 'APPROVED',
      createdAt: '2026-12-09T10:00:00Z',
      updatedAt: '2026-12-09T10:00:00Z',
    },
    {
      id: 't6',
      txType: 'INCOME',
      date: '2026-12-10',
      category: 'इतर जमा',
      description: 'Interest',
      amount: 250,
      paymentMode: 'BANK',
      scope: 'REGULAR',
      receiptRequired: false,
      approvalStatus: 'APPROVED',
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    },
  ];

  const byDept = summarizeByDepartment(rows);
  assert.equal(byDept.PUJA.totalIncome, 1500);
  assert.equal(byDept.MAHAPRASAD.totalExpense, 900);
  assert.equal(byDept.KARYAKRAM_UTSAV.totalIncome, 2000);
  assert.equal(byDept.HARIPATH.pendingCount, 1);
  assert.equal(byDept.HARIPATH.totalExpense, 0);
  assert.equal(byDept.OTHER.cancelledCount, 1);
  assert.equal(byDept.OTHER.totalIncome, 250);

  const month = buildCloudMonthSummary(rows, '2026-12', [{ id: 'p1', status: 'ONGOING' }]);
  const lifetime = buildCloudLifetimeSummary(rows, [{ id: 'p1', status: 'ONGOING' }]);

  const sumIncome = ACCOUNTING_DEPARTMENTS.reduce((acc, d) => acc + month.byDepartment[d.code].totalIncome, 0);
  const sumExpense = ACCOUNTING_DEPARTMENTS.reduce((acc, d) => acc + month.byDepartment[d.code].totalExpense, 0);

  assert.equal(sumIncome, month.consolidated.totalIncome);
  assert.equal(sumExpense, month.consolidated.totalExpense);
  assert.equal(sumIncome, lifetime.consolidated.totalIncome);
  assert.equal(sumExpense, lifetime.consolidated.totalExpense);
});

test('buildDepartmentChangeAuditRecord tracks old and new department cleanly', () => {
  const rec = buildDepartmentChangeAuditRecord({
    transactionId: 'tx-123',
    previousDepartment: null,
    nextDepartment: 'PUJA',
    actorUserId: 'user-1',
    reason: 'Initial classification',
    changedAt: '2026-12-28T00:00:00.000Z',
  });
  assert.equal(rec.oldDepartment, null);
  assert.equal(rec.newDepartment, 'PUJA');
  assert.equal(rec.reason, 'Initial classification');

  const rec2 = buildDepartmentChangeAuditRecord({
    transactionId: 'tx-123',
    previousDepartment: 'PUJA',
    nextDepartment: 'MAHAPRASAD',
    actorUserId: 'user-2',
  });
  assert.equal(rec2.oldDepartment, 'PUJA');
  assert.equal(rec2.newDepartment, 'MAHAPRASAD');
});

test('drafted SQL migrations are transactional, non-destructive, hardened, and synced in CI inventory', () => {
  const deptSql = fs.readFileSync(
    path.resolve('supabase/migrations/20261228000000_five_department_accounting_draft.sql'),
    'utf8'
  );
  const hardenSql = fs.readFileSync(
    path.resolve('supabase/migrations/20261228010000_security_hardening_followup_draft.sql'),
    'utf8'
  );

  for (const sql of [deptSql, hardenSql]) {
    assert.match(sql, /^BEGIN;/m);
    assert.match(sql, /^COMMIT;/m);
    const activeLines = sql
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
    assert.equal(/\bDROP\s+TABLE\b/i.test(activeLines), false);
    assert.equal(/\bTRUNCATE\b/i.test(activeLines), false);
  }

  assert.match(deptSql, /transaction_department_audit/);
  assert.match(deptSql, /old_department/);
  assert.match(deptSql, /new_department/);
  assert.match(deptSql, /REVOKE ALL ON FUNCTION public\.assign_transaction_department\(uuid, text, text\) FROM PUBLIC, anon;/);
  assert.match(deptSql, /REVOKE ALL ON FUNCTION public\.prevent_department_audit_mutation\(\) FROM PUBLIC, anon, authenticated;/);

  assert.match(hardenSql, /REVOKE ALL ON FUNCTION public\.validate_path_booking_rules\(\) FROM PUBLIC, anon, authenticated;/);
  assert.match(hardenSql, /requested_by = \(SELECT auth\.uid\(\)\)/);

  const roleSql = fs.readFileSync(
    path.resolve('supabase/migrations/20261228150000_fix_user_designation_approval_state.sql'),
    'utf8'
  );
  assert.match(roleSql, /^BEGIN;/m);
  assert.match(roleSql, /^COMMIT;/m);
  assert.match(roleSql, /status IN \('PENDING', 'APPROVED'\)/);
  assert.match(roleSql, /assigned_role = NULL/);
  assert.match(roleSql, /USER_ACCOUNT_ROLE_CHANGED/);
  assert.match(roleSql, /The last active Admin cannot be demoted/);

  const migrationFiles = fs
    .readdirSync(path.resolve('supabase/migrations'))
    .filter((f) => f.endsWith('.sql'));
  const script = fs.readFileSync(path.resolve('scripts/test-migrations.sh'), 'utf8');
  for (const file of migrationFiles) {
    assert.ok(script.includes(file), `scripts/test-migrations.sh inventory missing ${file}`);
  }
});
