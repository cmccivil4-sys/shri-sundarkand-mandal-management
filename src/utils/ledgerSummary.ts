export interface LedgerSummaryRowLike {
  amount: number | string;
  payment_mode: string;
  approval_status?: string | null;
  cancelled?: boolean | null;
}

export interface LedgerFilterSummary {
  count: number;
  totalAmount: number;
  approvedCount: number;
  approvedTotal: number;
  pendingCount: number;
  pendingTotal: number;
  cashTotal: number;
  bankTotal: number;
  upiTotal: number;
}

/**
 * Summarizes visible (non-cancelled) ledger rows for filtered total strips
 * and payment mode breakdowns.
 */
export function summarizeLedgerRows(rows: ReadonlyArray<LedgerSummaryRowLike>): LedgerFilterSummary {
  let count = 0;
  let totalAmount = 0;
  let approvedCount = 0;
  let approvedTotal = 0;
  let pendingCount = 0;
  let pendingTotal = 0;
  let cashTotal = 0;
  let bankTotal = 0;
  let upiTotal = 0;

  for (const row of rows) {
    if (row.cancelled) continue;
    const numeric = Number(row.amount);
    const amount = Number.isFinite(numeric) ? numeric : 0;
    count += 1;
    totalAmount += amount;

    if (row.approval_status === 'PENDING') {
      pendingCount += 1;
      pendingTotal += amount;
    } else if (row.approval_status !== 'REJECTED') {
      approvedCount += 1;
      approvedTotal += amount;
    }

    const mode = String(row.payment_mode || '').toUpperCase();
    if (mode === 'CASH') cashTotal += amount;
    else if (mode === 'BANK') bankTotal += amount;
    else if (mode === 'UPI') upiTotal += amount;
  }

  return {
    count,
    totalAmount,
    approvedCount,
    approvedTotal,
    pendingCount,
    pendingTotal,
    cashTotal,
    bankTotal,
    upiTotal,
  };
}

/**
 * Builds a phone-agnostic WhatsApp share URL so users can send notices,
 * reminders, or receipts directly to any WhatsApp group or contact picker.
 */
export function buildWhatsAppGroupUrl(message: string): string {
  const trimmed = message.trim();
  if (!trimmed) return '';
  return `https://wa.me/?text=${encodeURIComponent(trimmed)}`;
}
