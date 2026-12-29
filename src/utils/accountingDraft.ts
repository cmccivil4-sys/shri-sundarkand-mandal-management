export type AccountingDraftStatus = 'editing' | 'submitting' | 'uncertain';

export interface AccountingDraftEnvelope<T> {
  version: 1;
  updatedAt: number;
  status: AccountingDraftStatus;
  value: T;
}

export function createAccountingDraftKey(
  userId: string,
  formType: 'income' | 'expense',
  contextKey: string,
): string {
  return `shri_sundarkand_accounting_draft_v1:${userId}:${formType}:${encodeURIComponent(contextKey)}`;
}

export function parseAccountingDraft<T>(raw: string | null): AccountingDraftEnvelope<T> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AccountingDraftEnvelope<T>>;
    if (
      parsed.version !== 1 ||
      !parsed.value ||
      typeof parsed.value !== 'object' ||
      !['editing', 'submitting', 'uncertain'].includes(String(parsed.status)) ||
      typeof parsed.updatedAt !== 'number'
    ) return null;
    return parsed as AccountingDraftEnvelope<T>;
  } catch {
    return null;
  }
}

export function serializeAccountingDraft<T>(
  value: T,
  status: AccountingDraftStatus,
  updatedAt = Date.now(),
): string {
  return JSON.stringify({ version: 1, updatedAt, status, value } satisfies AccountingDraftEnvelope<T>);
}
