import type { AccountingDepartment, Member, PaymentMode } from '../types/Transaction';
import { ACCOUNTING_DEPARTMENTS, resolveTransactionDepartment } from './departments';
import type { CloudTransaction } from './reportingSummary';

export interface MemberContributionEntry {
  id: string;
  date: string;
  category: string;
  description: string;
  department: AccountingDepartment;
  paymentMode: PaymentMode;
  amount: number;
  receiptNumber?: string;
}

export interface MemberContributionRow {
  key: string;
  displayName: string;
  isDirectoryMember: boolean;
  isUnspecified: boolean;
  designation?: string;
  phone?: string;
  contributionCount: number;
  totalAmount: number;
  byPaymentMode: Record<PaymentMode, number>;
  byDepartment: Record<AccountingDepartment, number>;
  firstDate: string;
  lastDate: string;
  receiptNumbers: string[];
  entries: MemberContributionEntry[];
}

export interface MemberContributionReport {
  monthKey?: string;
  periodLabel: string;
  grandTotal: number;
  totalContributions: number;
  contributorCount: number;
  matchedMemberCount: number;
  unmatchedDonorCount: number;
  unspecifiedAmount: number;
  byPaymentMode: Record<PaymentMode, number>;
  byDepartment: Record<AccountingDepartment, number>;
  contributors: MemberContributionRow[];
  entries: Array<MemberContributionEntry & { contributorName: string; isDirectoryMember: boolean }>;
}

const UNSPECIFIED_KEY = '__unspecified__';
const UNSPECIFIED_LABEL = 'अनिर्दिष्ट देणगीदार';

export function normalizeContributorName(raw?: string | null): string {
  return (raw ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function emptyPaymentTotals(): Record<PaymentMode, number> {
  return { CASH: 0, BANK: 0, UPI: 0 };
}

function emptyDepartmentTotals(): Record<AccountingDepartment, number> {
  return {
    PUJA: 0,
    MAHAPRASAD: 0,
    KARYAKRAM_UTSAV: 0,
    HARIPATH: 0,
    OTHER: 0,
  };
}

export function buildMemberContributionReport(
  transactions: ReadonlyArray<CloudTransaction>,
  members: ReadonlyArray<Pick<Member, 'id' | 'name' | 'role' | 'phone' | 'active'>>,
  options?: { monthKey?: string; periodLabel?: string }
): MemberContributionReport {
  const monthKey = options?.monthKey?.trim() || undefined;
  const periodLabel =
    options?.periodLabel?.trim() || (monthKey ? monthKey : 'संपूर्ण कालावधी (All-Time)');

  const memberIndex = new Map<string, Pick<Member, 'id' | 'name' | 'role' | 'phone' | 'active'>>();
  for (const member of members) {
    const norm = normalizeContributorName(member.name);
    if (norm && !memberIndex.has(norm)) {
      memberIndex.set(norm, member);
    }
  }

  const included = transactions.filter((tx) => {
    if (tx.txType !== 'INCOME') return false;
    if (tx.cancelled) return false;
    if (tx.approvalStatus !== 'APPROVED') return false;
    if (!Number.isFinite(Number(tx.amount)) || Number(tx.amount) <= 0) return false;
    if (monthKey && tx.date?.slice(0, 7) !== monthKey) return false;
    return true;
  });

  const contributorMap = new Map<string, MemberContributionRow>();
  const overallPayment = emptyPaymentTotals();
  const overallDepartment = emptyDepartmentTotals();
  const allEntries: MemberContributionReport['entries'] = [];
  let grandTotal = 0;
  let unspecifiedAmount = 0;

  for (const tx of included) {
    const amount = Number(tx.amount);
    const rawPayer = ((tx as { payer?: string }).payer ?? '').trim().replace(/\s+/g, ' ');
    const normPayer = normalizeContributorName(rawPayer);
    const matchedMember = normPayer ? memberIndex.get(normPayer) : undefined;
    const isUnspecified = !normPayer;
    const key = isUnspecified ? UNSPECIFIED_KEY : normPayer;
    const displayName = isUnspecified
      ? UNSPECIFIED_LABEL
      : matchedMember?.name.trim() || rawPayer;
    const department = resolveTransactionDepartment({
      department: tx.department,
      category: tx.category,
      scope: tx.scope,
    });
    const receiptNumber = (tx as { receiptNumber?: string }).receiptNumber?.trim() || undefined;

    let bucket = contributorMap.get(key);
    if (!bucket) {
      bucket = {
        key,
        displayName,
        isDirectoryMember: Boolean(matchedMember),
        isUnspecified,
        designation: matchedMember?.role?.trim() || undefined,
        phone: matchedMember?.phone?.trim() || undefined,
        contributionCount: 0,
        totalAmount: 0,
        byPaymentMode: emptyPaymentTotals(),
        byDepartment: emptyDepartmentTotals(),
        firstDate: tx.date,
        lastDate: tx.date,
        receiptNumbers: [],
        entries: [],
      };
      contributorMap.set(key, bucket);
    }

    const entry: MemberContributionEntry = {
      id: tx.id,
      date: tx.date,
      category: tx.category,
      description: tx.description,
      department,
      paymentMode: tx.paymentMode,
      amount,
      receiptNumber,
    };

    bucket.contributionCount += 1;
    bucket.totalAmount += amount;
    bucket.byPaymentMode[tx.paymentMode] += amount;
    bucket.byDepartment[department] += amount;
    if (tx.date < bucket.firstDate) bucket.firstDate = tx.date;
    if (tx.date > bucket.lastDate) bucket.lastDate = tx.date;
    if (receiptNumber && !bucket.receiptNumbers.includes(receiptNumber)) {
      bucket.receiptNumbers.push(receiptNumber);
    }
    bucket.entries.push(entry);

    grandTotal += amount;
    if (isUnspecified) unspecifiedAmount += amount;
    overallPayment[tx.paymentMode] += amount;
    overallDepartment[department] += amount;
    allEntries.push({
      ...entry,
      contributorName: displayName,
      isDirectoryMember: Boolean(matchedMember),
    });
  }

  const contributors = [...contributorMap.values()].sort((a, b) => {
    if (a.isUnspecified !== b.isUnspecified) return a.isUnspecified ? 1 : -1;
    if (b.totalAmount !== a.totalAmount) return b.totalAmount - a.totalAmount;
    return a.displayName.localeCompare(b.displayName, 'mr');
  });

  for (const row of contributors) {
    row.entries.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  }
  allEntries.sort((a, b) => b.date.localeCompare(a.date) || a.contributorName.localeCompare(b.contributorName, 'mr'));

  const matchedMemberCount = contributors.filter((c) => c.isDirectoryMember).length;
  const unmatchedDonorCount = contributors.filter((c) => !c.isDirectoryMember && !c.isUnspecified).length;

  return {
    monthKey,
    periodLabel,
    grandTotal,
    totalContributions: included.length,
    contributorCount: contributors.length,
    matchedMemberCount,
    unmatchedDonorCount,
    unspecifiedAmount,
    byPaymentMode: overallPayment,
    byDepartment: overallDepartment,
    contributors,
    entries: allEntries,
  };
}

export function getContributionDepartmentCodes(): ReadonlyArray<AccountingDepartment> {
  return ACCOUNTING_DEPARTMENTS.map((d) => d.code);
}
