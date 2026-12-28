import type { AccountingScope, PaymentMode } from '../types/Transaction';

export type AccountingDepartment =
  | 'PUJA'
  | 'MAHAPRASAD'
  | 'KARYAKRAM_UTSAV'
  | 'HARIPATH'
  | 'OTHER';

export interface DepartmentDefinition {
  code: AccountingDepartment;
  labels: {
    mr: string;
    hi: string;
    en: string;
  };
  shortLabels: {
    mr: string;
    hi: string;
    en: string;
  };
  badgeClass: string;
  cardClass: string;
  headingClass: string;
}

export const ACCOUNTING_DEPARTMENTS: ReadonlyArray<DepartmentDefinition> = [
  {
    code: 'PUJA',
    labels: {
      mr: 'पूजेचे पैसे विभाग',
      hi: 'पूजा राशि विभाग',
      en: 'Puja Fund Department',
    },
    shortLabels: {
      mr: 'पूजा',
      hi: 'पूजा',
      en: 'Puja',
    },
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
    cardClass: 'border-amber-200 bg-amber-50/60',
    headingClass: 'text-amber-950',
  },
  {
    code: 'MAHAPRASAD',
    labels: {
      mr: 'महाप्रसाद विभाग',
      hi: 'महाप्रसाद विभाग',
      en: 'Mahaprasad Department',
    },
    shortLabels: {
      mr: 'महाप्रसाद',
      hi: 'महाप्रसाद',
      en: 'Mahaprasad',
    },
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-200',
    cardClass: 'border-orange-200 bg-orange-50/60',
    headingClass: 'text-orange-950',
  },
  {
    code: 'KARYAKRAM_UTSAV',
    labels: {
      mr: 'कार्यक्रम व उत्सव विभाग',
      hi: 'कार्यक्रम एवं उत्सव विभाग',
      en: 'Programs & Festivals Department',
    },
    shortLabels: {
      mr: 'कार्यक्रम व उत्सव',
      hi: 'कार्यक्रम व उत्सव',
      en: 'Programs & Festivals',
    },
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    cardClass: 'border-emerald-200 bg-emerald-50/50',
    headingClass: 'text-emerald-950',
  },
  {
    code: 'HARIPATH',
    labels: {
      mr: 'हरिपाठ विभाग',
      hi: 'हरिपाठ विभाग',
      en: 'Haripath Department',
    },
    shortLabels: {
      mr: 'हरिपाठ',
      hi: 'हरिपाठ',
      en: 'Haripath',
    },
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    cardClass: 'border-indigo-200 bg-indigo-50/50',
    headingClass: 'text-indigo-950',
  },
  {
    code: 'OTHER',
    labels: {
      mr: 'इतर विभाग',
      hi: 'अन्य विभाग',
      en: 'Other Department',
    },
    shortLabels: {
      mr: 'इतर',
      hi: 'अन्य',
      en: 'Other',
    },
    badgeClass: 'bg-stone-100 text-stone-800 border-stone-200',
    cardClass: 'border-stone-200 bg-stone-50/70',
    headingClass: 'text-stone-900',
  },
];

const DEPARTMENT_MAP: Record<AccountingDepartment, DepartmentDefinition> = {
  PUJA: ACCOUNTING_DEPARTMENTS[0],
  MAHAPRASAD: ACCOUNTING_DEPARTMENTS[1],
  KARYAKRAM_UTSAV: ACCOUNTING_DEPARTMENTS[2],
  HARIPATH: ACCOUNTING_DEPARTMENTS[3],
  OTHER: ACCOUNTING_DEPARTMENTS[4],
};

export function isAccountingDepartment(value: unknown): value is AccountingDepartment {
  return (
    value === 'PUJA' ||
    value === 'MAHAPRASAD' ||
    value === 'KARYAKRAM_UTSAV' ||
    value === 'HARIPATH' ||
    value === 'OTHER'
  );
}

export function normalizeAccountingDepartment(
  value: unknown,
  fallback: AccountingDepartment = 'OTHER'
): AccountingDepartment {
  return isAccountingDepartment(value) ? value : fallback;
}

export function inferDepartmentFromCategoryAndScope(
  category?: string | null,
  scope?: AccountingScope | string | null
): AccountingDepartment {
  if (scope === 'PROGRAM') {
    return 'KARYAKRAM_UTSAV';
  }
  const normalized = (category ?? '').trim().toLowerCase();
  if (!normalized) return 'OTHER';
  if (normalized.includes('हरिपाठ') || normalized.includes('haripath')) return 'HARIPATH';
  if (normalized.includes('पूजा') || normalized.includes('puja') || normalized.includes('अभिषेक')) {
    return 'PUJA';
  }
  if (
    normalized.includes('प्रसाद') ||
    normalized.includes('महाप्रसाद') ||
    normalized.includes('भोजन') ||
    normalized.includes('prasad')
  ) {
    return 'MAHAPRASAD';
  }
  if (
    normalized.includes('कार्यक्रम') ||
    normalized.includes('उत्सव') ||
    normalized.includes('मंडप') ||
    normalized.includes('सजावट') ||
    normalized.includes('ध्वनी') ||
    normalized.includes('program') ||
    normalized.includes('utsav')
  ) {
    return 'KARYAKRAM_UTSAV';
  }
  return 'OTHER';
}

export function resolveTransactionDepartment(tx: {
  department?: string | null;
  category?: string | null;
  scope?: AccountingScope | string | null;
}): AccountingDepartment {
  if (isAccountingDepartment(tx.department)) {
    return tx.department;
  }
  return inferDepartmentFromCategoryAndScope(tx.category, tx.scope);
}

export function getDepartmentDefinition(code: AccountingDepartment): DepartmentDefinition {
  return DEPARTMENT_MAP[code] ?? DEPARTMENT_MAP.OTHER;
}

export function getDepartmentLabel(
  code: AccountingDepartment,
  lang: 'mr' | 'hi' | 'en' = 'mr'
): string {
  return getDepartmentDefinition(code).labels[lang];
}

export function getDepartmentShortLabel(
  code: AccountingDepartment,
  lang: 'mr' | 'hi' | 'en' = 'mr'
): string {
  return getDepartmentDefinition(code).shortLabels[lang];
}

export interface DepartmentFinancialSummary {
  department: AccountingDepartment;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  transactionCount: number;
  activeCount: number;
  pendingCount: number;
  rejectedCount: number;
  cancelledCount: number;
  byPaymentMode: Record<PaymentMode, { income: number; expense: number }>;
}

const emptyPayment = (): Record<PaymentMode, { income: number; expense: number }> => ({
  CASH: { income: 0, expense: 0 },
  BANK: { income: 0, expense: 0 },
  UPI: { income: 0, expense: 0 },
});

export interface DepartmentSummaryInputRow {
  txType: 'INCOME' | 'EXPENSE';
  amount: number;
  paymentMode: PaymentMode;
  scope?: AccountingScope | string | null;
  category?: string | null;
  department?: string | null;
  cancelled?: boolean;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export function summarizeByDepartment(
  rows: ReadonlyArray<DepartmentSummaryInputRow>
): Record<AccountingDepartment, DepartmentFinancialSummary> {
  const result = {} as Record<AccountingDepartment, DepartmentFinancialSummary>;
  for (const def of ACCOUNTING_DEPARTMENTS) {
    result[def.code] = {
      department: def.code,
      totalIncome: 0,
      totalExpense: 0,
      balance: 0,
      transactionCount: 0,
      activeCount: 0,
      pendingCount: 0,
      rejectedCount: 0,
      cancelledCount: 0,
      byPaymentMode: emptyPayment(),
    };
  }

  for (const row of rows) {
    const dept = resolveTransactionDepartment(row);
    const bucket = result[dept];
    bucket.transactionCount += 1;

    if (row.cancelled) {
      bucket.cancelledCount += 1;
      continue;
    }
    if (row.approvalStatus === 'PENDING') {
      bucket.pendingCount += 1;
      continue;
    }
    if (row.approvalStatus === 'REJECTED') {
      bucket.rejectedCount += 1;
      continue;
    }

    const numericAmount = Number(row.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) continue;

    bucket.activeCount += 1;
    if (row.txType === 'INCOME') {
      bucket.totalIncome += numericAmount;
      bucket.byPaymentMode[row.paymentMode].income += numericAmount;
    } else {
      bucket.totalExpense += numericAmount;
      bucket.byPaymentMode[row.paymentMode].expense += numericAmount;
    }
  }

  for (const def of ACCOUNTING_DEPARTMENTS) {
    const bucket = result[def.code];
    bucket.balance = bucket.totalIncome - bucket.totalExpense;
  }

  return result;
}

export interface DepartmentAuditRecord {
  transactionId: string;
  oldDepartment: AccountingDepartment | null;
  newDepartment: AccountingDepartment;
  actorUserId: string;
  reason?: string;
  changedAt: string;
}

export function buildDepartmentChangeAuditRecord(params: {
  transactionId: string;
  previousDepartment?: string | null;
  nextDepartment: AccountingDepartment;
  actorUserId: string;
  reason?: string;
  changedAt?: string;
}): DepartmentAuditRecord {
  return {
    transactionId: params.transactionId,
    oldDepartment: isAccountingDepartment(params.previousDepartment)
      ? params.previousDepartment
      : null,
    newDepartment: params.nextDepartment,
    actorUserId: params.actorUserId,
    reason: params.reason?.trim() || undefined,
    changedAt: params.changedAt ?? new Date().toISOString(),
  };
}
