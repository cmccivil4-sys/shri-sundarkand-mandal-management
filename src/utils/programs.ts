import type { Program } from '../types/Transaction';

export type ProgramStatus = Program['status'];

export interface ProgramStatusMeta {
  status: ProgramStatus;
  sectionTitle: string;
  shortLabel: string;
  subtitle: string;
  badgeClass: string;
  dotClass: string;
  emptyText: string;
}

export const PROGRAM_STATUS_ORDER: readonly ProgramStatus[] = [
  'PLANNED',
  'ONGOING',
  'COMPLETED',
] as const;

export const PROGRAM_STATUS_META: Record<ProgramStatus, ProgramStatusMeta> = {
  PLANNED: {
    status: 'PLANNED',
    sectionTitle: 'आगामी कार्यक्रम',
    shortLabel: 'आगामी',
    subtitle: 'नियोजित परंतु अद्याप सुरू न झालेले कार्यक्रम व उत्सव.',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    dotClass: 'bg-amber-500',
    emptyText: 'सध्या कोणताही आगामी कार्यक्रम नोंदवलेला नाही.',
  },
  ONGOING: {
    status: 'ONGOING',
    sectionTitle: 'सुरू असलेले कार्यक्रम',
    shortLabel: 'सुरू',
    subtitle: 'सध्या प्रगतीपथावर असलेले कार्यक्रम व उत्सव.',
    badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    dotClass: 'bg-emerald-600',
    emptyText: 'सध्या कोणताही सुरू असलेला कार्यक्रम नाही.',
  },
  COMPLETED: {
    status: 'COMPLETED',
    sectionTitle: 'बंद झालेले कार्यक्रम',
    shortLabel: 'बंद',
    subtitle: 'पूर्ण झालेले किंवा बंद केलेले कार्यक्रम व त्यांचा संपूर्ण ऐतिहासिक हिशोब.',
    badgeClass: 'bg-stone-100 text-stone-800 border-stone-300',
    dotClass: 'bg-stone-500',
    emptyText: 'सध्या कोणताही बंद झालेला कार्यक्रम नाही.',
  },
};

export const ALLOWED_PROGRAM_STATUS_OPTIONS: ReadonlyArray<{
  value: ProgramStatus;
  label: string;
  shortLabel: string;
}> = [
  { value: 'PLANNED', label: 'आगामी कार्यक्रम', shortLabel: 'आगामी' },
  { value: 'ONGOING', label: 'सुरू असलेले कार्यक्रम', shortLabel: 'सुरू' },
  { value: 'COMPLETED', label: 'बंद झालेले कार्यक्रम', shortLabel: 'बंद' },
];

export interface ProgramTransactionLike {
  id: string;
  tx_type: 'INCOME' | 'EXPENSE';
  amount: number | string;
  scope: 'REGULAR' | 'PROGRAM';
  program_id: string | null;
  cancelled: boolean;
  approval_status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface GroupedPrograms<T extends Pick<Program, 'status' | 'date' | 'name'>> {
  upcoming: T[];
  running: T[];
  closed: T[];
}

export interface ProgramCounts {
  upcoming: number;
  running: number;
  closed: number;
  total: number;
}

export interface ProgramFinancialSummary {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  incomeCount: number;
  expenseCount: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  cancelledCount: number;
  totalCount: number;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Groups programs strictly by their explicit persisted status.
 * Programs are NEVER auto-closed or moved based on their date.
 */
export function groupProgramsByStatus<T extends Pick<Program, 'status' | 'date' | 'name'>>(
  programs: ReadonlyArray<T>
): GroupedPrograms<T> {
  const upcoming: T[] = [];
  const running: T[] = [];
  const closed: T[] = [];

  for (const program of programs) {
    if (program.status === 'ONGOING') {
      running.push(program);
    } else if (program.status === 'COMPLETED') {
      closed.push(program);
    } else {
      upcoming.push(program);
    }
  }

  upcoming.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'mr'));
  running.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'mr'));
  closed.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'mr'));

  return { upcoming, running, closed };
}

export function getProgramCounts(programs: ReadonlyArray<Pick<Program, 'status'>>): ProgramCounts {
  let upcoming = 0;
  let running = 0;
  let closed = 0;

  for (const program of programs) {
    if (program.status === 'ONGOING') running += 1;
    else if (program.status === 'COMPLETED') closed += 1;
    else upcoming += 1;
  }

  return {
    upcoming,
    running,
    closed,
    total: upcoming + running + closed,
  };
}

/**
 * Returns ONLY transactions explicitly linked to the given programId.
 * Never filters by program name and never mixes REGULAR or other program rows.
 */
export function getProgramTransactions<
  T extends Pick<ProgramTransactionLike, 'scope' | 'program_id'>
>(rows: ReadonlyArray<T>, programId: string): T[] {
  if (!programId) return [];
  return rows.filter((row) => row.scope === 'PROGRAM' && row.program_id === programId);
}

/**
 * Summarizes financial totals for a single program strictly by programId.
 * Financial totals include ONLY non-cancelled APPROVED transactions,
 * matching cloudReportingService and Dashboard calculations.
 */
export function summarizeProgramTransactions(
  rows: ReadonlyArray<ProgramTransactionLike>,
  programId: string
): ProgramFinancialSummary {
  const scoped = getProgramTransactions(rows, programId);
  let totalIncome = 0;
  let totalExpense = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  let cancelledCount = 0;

  for (const row of scoped) {
    if (row.cancelled) {
      cancelledCount += 1;
      continue;
    }

    if (row.approval_status === 'PENDING') {
      pendingCount += 1;
      continue;
    }

    if (row.approval_status === 'REJECTED') {
      rejectedCount += 1;
      continue;
    }

    const amount = Number(row.amount);
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    approvedCount += 1;

    if (row.tx_type === 'INCOME') {
      totalIncome += safeAmount;
      incomeCount += 1;
    } else {
      totalExpense += safeAmount;
      expenseCount += 1;
    }
  }

  const roundedIncome = roundMoney(totalIncome);
  const roundedExpense = roundMoney(totalExpense);

  return {
    totalIncome: roundedIncome,
    totalExpense: roundedExpense,
    balance: roundMoney(roundedIncome - roundedExpense),
    incomeCount,
    expenseCount,
    approvedCount,
    pendingCount,
    rejectedCount,
    cancelledCount,
    totalCount: scoped.length,
  };
}

export function filterProgramTransactionsByTab<T extends Pick<ProgramTransactionLike, 'tx_type'>>(
  rows: ReadonlyArray<T>,
  tab: 'ALL' | 'INCOME' | 'EXPENSE'
): T[] {
  if (tab === 'ALL') return [...rows];
  return rows.filter((row) => row.tx_type === tab);
}

export function formatProgramDateMarathi(isoDate: string): string {
  if (!isoDate) return '-';
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('mr-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function isValidProgramStatus(value: string): value is ProgramStatus {
  return value === 'PLANNED' || value === 'ONGOING' || value === 'COMPLETED';
}

export function isProgramCompleted(status: ProgramStatus): boolean {
  return status === 'COMPLETED';
}

/**
 * Completed (closed) programs are final and cannot be rescheduled (date changed)
 * or transitioned back to PLANNED / ONGOING.
 */
export function canRescheduleProgram(status: ProgramStatus): boolean {
  return status !== 'COMPLETED';
}

export function canTransitionProgramStatus(
  currentStatus: ProgramStatus,
  nextStatus: ProgramStatus
): boolean {
  if (currentStatus === 'COMPLETED') {
    return nextStatus === 'COMPLETED';
  }
  return true;
}

export function getAllowedProgramStatusOptions(
  currentStatus: ProgramStatus
): ReadonlyArray<{
  value: ProgramStatus;
  label: string;
  shortLabel: string;
}> {
  if (currentStatus === 'COMPLETED') {
    return ALLOWED_PROGRAM_STATUS_OPTIONS.filter((opt) => opt.value === 'COMPLETED');
  }
  return ALLOWED_PROGRAM_STATUS_OPTIONS;
}

export function validateProgramUpdateGuard(
  current: Pick<Program, 'status' | 'date'>,
  patch: Partial<Pick<Program, 'status' | 'date'>>
): { allowed: boolean; error?: string } {
  if (current.status === 'COMPLETED') {
    if (patch.status !== undefined && patch.status !== 'COMPLETED') {
      return {
        allowed: false,
        error: 'बंद झालेला कार्यक्रम पुन्हा आगामी किंवा सुरू करता येत नाही.',
      };
    }
    if (patch.date !== undefined && patch.date !== current.date) {
      return {
        allowed: false,
        error: 'बंद झालेल्या कार्यक्रमाची तारीख बदलून तो पुन्हा नियोजित (reschedule) करता येत नाही.',
      };
    }
  }
  return { allowed: true };
}
