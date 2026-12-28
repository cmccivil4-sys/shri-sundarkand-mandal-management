import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildMemberContributionReport,
  getContributionDepartmentCodes,
  normalizeContributorName,
} from '../src/utils/memberContributions.ts';
import type { CloudTransaction } from '../src/utils/reportingSummary.ts';

function makeTx(
  overrides: Partial<CloudTransaction> & { payer?: string; receiptNumber?: string }
): CloudTransaction & { payer?: string; receiptNumber?: string } {
  return {
    id: overrides.id ?? 'tx-default',
    txType: overrides.txType ?? 'INCOME',
    date: overrides.date ?? '2026-12-05',
    category: overrides.category ?? 'देणगी',
    description: overrides.description ?? 'Donation',
    amount: overrides.amount ?? 100,
    paymentMode: overrides.paymentMode ?? 'CASH',
    scope: overrides.scope ?? 'REGULAR',
    department: overrides.department,
    programId: overrides.programId,
    cancelled: overrides.cancelled ?? false,
    receiptRequired: overrides.receiptRequired ?? true,
    approvalStatus: overrides.approvalStatus ?? 'APPROVED',
    createdAt: overrides.createdAt ?? '2026-12-05T10:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-12-05T10:00:00Z',
    payer: overrides.payer,
    receiptNumber: overrides.receiptNumber,
  };
}

test('normalizeContributorName trims, collapses spaces, lowercases, and preserves Devanagari', () => {
  assert.equal(normalizeContributorName('  राजेश   पाटील  '), 'राजेश पाटील');
  assert.equal(normalizeContributorName('  Suresh   Kulkarni\t'), 'suresh kulkarni');
  assert.equal(normalizeContributorName(null), '');
  assert.equal(normalizeContributorName(undefined), '');
  assert.equal(normalizeContributorName('   '), '');
});

test('buildMemberContributionReport matches directory members, separates unmatched/unspecified, and reconciles totals', () => {
  const members = [
    { id: 'm1', name: 'राजेश पाटील', role: 'अध्यक्ष', phone: '9876543210', active: true },
    { id: 'm2', name: 'Suresh Kulkarni', role: 'खजिनदार', phone: '9123456780', active: true },
  ];

  const txs = [
    makeTx({
      id: 't1',
      date: '2026-12-02',
      payer: '  राजेश   पाटील ',
      amount: 1500,
      paymentMode: 'UPI',
      department: 'PUJA',
      category: 'पूजा देणगी',
      receiptNumber: 'R-001',
    }),
    makeTx({
      id: 't2',
      date: '2026-12-10',
      payer: 'राजेश पाटील',
      amount: 500,
      paymentMode: 'CASH',
      department: 'MAHAPRASAD',
      category: 'प्रसाद/भोजन',
      receiptNumber: 'R-001', // duplicate receipt number should be deduplicated on contributor row
    }),
    makeTx({
      id: 't3',
      date: '2026-12-06',
      payer: 'suresh   kulkarni',
      amount: 1200,
      paymentMode: 'BANK',
      department: 'HARIPATH',
      category: 'हरिपाठ साहित्य',
      receiptNumber: 'R-002',
    }),
    makeTx({
      id: 't4',
      date: '2026-12-08',
      payer: 'बाहेरील भाविक',
      amount: 700,
      paymentMode: 'CASH',
      department: 'KARYAKRAM_UTSAV',
      scope: 'PROGRAM',
      programId: 'p1',
      receiptNumber: 'R-003',
    }),
    makeTx({
      id: 't5',
      date: '2026-12-09',
      payer: '   ',
      amount: 300,
      paymentMode: 'CASH',
      department: 'OTHER',
      category: 'इतर जमा',
    }),
    // Excluded rows:
    makeTx({ id: 'ex1', txType: 'EXPENSE', payer: 'राजेश पाटील', amount: 999 }),
    makeTx({ id: 'ex2', approvalStatus: 'PENDING', payer: 'राजेश पाटील', amount: 888 }),
    makeTx({ id: 'ex3', approvalStatus: 'REJECTED', payer: 'राजेश पाटील', amount: 777 }),
    makeTx({ id: 'ex4', cancelled: true, payer: 'राजेश पाटील', amount: 666 }),
    makeTx({ id: 'ex5', amount: 0, payer: 'राजेश पाटील' }),
    makeTx({ id: 'ex6', amount: -50, payer: 'राजेश पाटील' }),
    // Outside December (should be excluded when monthKey='2026-12')
    makeTx({ id: 'nov1', date: '2026-11-20', payer: 'Suresh Kulkarni', amount: 2500, paymentMode: 'UPI', department: 'PUJA' }),
  ];

  const dec = buildMemberContributionReport(txs, members, {
    monthKey: '2026-12',
    periodLabel: 'डिसेंबर 2026',
  });

  assert.equal(dec.monthKey, '2026-12');
  assert.equal(dec.periodLabel, 'डिसेंबर 2026');
  assert.equal(dec.grandTotal, 4200);
  assert.equal(dec.totalContributions, 5);
  assert.equal(dec.contributorCount, 4);
  assert.equal(dec.matchedMemberCount, 2);
  assert.equal(dec.unmatchedDonorCount, 1);
  assert.equal(dec.unspecifiedAmount, 300);

  // Sorting: highest contributor first, unspecified last
  assert.deepEqual(
    dec.contributors.map((c) => c.displayName),
    ['राजेश पाटील', 'Suresh Kulkarni', 'बाहेरील भाविक', 'अनिर्दिष्ट देणगीदार']
  );

  const rajesh = dec.contributors[0];
  assert.equal(rajesh.isDirectoryMember, true);
  assert.equal(rajesh.designation, 'अध्यक्ष');
  assert.equal(rajesh.phone, '9876543210');
  assert.equal(rajesh.contributionCount, 2);
  assert.equal(rajesh.totalAmount, 2000);
  assert.equal(rajesh.firstDate, '2026-12-02');
  assert.equal(rajesh.lastDate, '2026-12-10');
  assert.deepEqual(rajesh.receiptNumbers, ['R-001']);
  assert.equal(rajesh.byPaymentMode.UPI, 1500);
  assert.equal(rajesh.byPaymentMode.CASH, 500);

  const unspecified = dec.contributors[3];
  assert.equal(unspecified.isUnspecified, true);
  assert.equal(unspecified.isDirectoryMember, false);
  assert.equal(unspecified.totalAmount, 300);

  // Exact reconciliation invariants
  const sumContributors = dec.contributors.reduce((acc, c) => acc + c.totalAmount, 0);
  const sumPayment = dec.byPaymentMode.CASH + dec.byPaymentMode.BANK + dec.byPaymentMode.UPI;
  const sumDept = getContributionDepartmentCodes().reduce(
    (acc, code) => acc + dec.byDepartment[code],
    0
  );
  assert.equal(sumContributors, dec.grandTotal);
  assert.equal(sumPayment, dec.grandTotal);
  assert.equal(sumDept, dec.grandTotal);

  // All-time includes November entry
  const allTime = buildMemberContributionReport(txs, members);
  assert.equal(allTime.monthKey, undefined);
  assert.equal(allTime.grandTotal, 6700);
  assert.equal(allTime.totalContributions, 6);
  assert.equal(allTime.contributors[0].displayName, 'Suresh Kulkarni');
  assert.equal(allTime.contributors[0].totalAmount, 3700);
});

test('Reports.tsx and MemberDirectoryPanel.tsx keep PDF export libraries dynamically imported', () => {
  const root = process.cwd();
  const reports = fs.readFileSync(path.join(root, 'src/pages/Reports.tsx'), 'utf8');
  const membersPanel = fs.readFileSync(
    path.join(root, 'src/components/members/MemberDirectoryPanel.tsx'),
    'utf8'
  );

  for (const [label, src] of [
    ['Reports.tsx', reports],
    ['MemberDirectoryPanel.tsx', membersPanel],
  ] as const) {
    assert.equal(
      /from ['"][^'"]*exportService['"]/.test(src),
      false,
      `${label} must not eagerly import exportService`
    );
    assert.equal(
      /from ['"]jspdf|html2canvas|jszip['"]/.test(src),
      false,
      `${label} must not eagerly import PDF libraries`
    );
    assert.ok(
      src.includes("import('../services/exportService')") ||
        src.includes("import('../../services/exportService')"),
      `${label} should dynamically import exportService`
    );
    assert.ok(
      src.includes("import('../utils/memberContributions')") ||
        src.includes("import('../../utils/memberContributions')"),
      `${label} should dynamically import memberContributions`
    );
  }
});
