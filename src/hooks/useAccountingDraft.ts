import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

type DraftStatus = 'editing' | 'submitting' | 'uncertain';

interface DraftEnvelope<T> {
  version: 1;
  updatedAt: number;
  status: DraftStatus;
  value: T;
}

function makeDraftKey(userId: string, formType: string, contextKey: string): string {
  return `shri_sundarkand_accounting_draft_v1:${userId}:${formType}:${encodeURIComponent(contextKey)}`;
}

function readDraft<T>(key: string): DraftEnvelope<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftEnvelope<T>;
    if (parsed.version !== 1 || !parsed.value || typeof parsed.value !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeDraft<T>(key: string, value: T, status: DraftStatus): void {
  try {
    const envelope: DraftEnvelope<T> = { version: 1, updatedAt: Date.now(), status, value };
    localStorage.setItem(key, JSON.stringify(envelope));
  } catch (error) {
    // Keep the form usable if device storage is temporarily unavailable.
    console.warn('[AccountingDraft] Could not persist draft:', error);
  }
}

export interface AccountingDraftController<T> {
  ready: boolean;
  status: DraftStatus;
  beginSubmission: () => void;
  markSubmissionUncertain: () => void;
  clearDraft: () => void;
}

/**
 * Persists unfinished accounting form values in the Android WebView's durable
 * localStorage, scoped to the signed-in user and form/edit context.
 */
export function useAccountingDraft<T>(
  formType: 'income' | 'expense',
  contextKey: string,
  value: T,
  onRestore: (draft: T) => void,
): AccountingDraftController<T> {
  const [draftKey, setDraftKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<DraftStatus>('editing');
  const restoreRef = useRef(onRestore);
  restoreRef.current = onRestore;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const { data } = await supabase?.auth.getSession() ?? { data: { session: null } };
        const userId = data.session?.user.id;
        if (!userId || cancelled) {
          if (!cancelled) setReady(true);
          return;
        }
        const key = makeDraftKey(userId, formType, contextKey);
        const saved = readDraft<T>(key);
        if (saved && !cancelled) {
          restoreRef.current(saved.value);
          // An interrupted in-flight request is ambiguous: never auto-submit it again.
          setStatus(saved.status === 'submitting' ? 'uncertain' : saved.status);
        }
        if (!cancelled) {
          setDraftKey(key);
          setReady(true);
        }
      } catch (error) {
        console.warn('[AccountingDraft] Draft recovery could not be initialized:', error);
        if (!cancelled) setReady(true);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [formType, contextKey]);

  useEffect(() => {
    if (!ready || !draftKey) return;
    writeDraft(draftKey, value, status);
  }, [draftKey, ready, status, value]);

  const beginSubmission = useCallback(() => {
    if (draftKey) writeDraft(draftKey, value, 'submitting');
    setStatus('submitting');
  }, [draftKey, value]);

  const markSubmissionUncertain = useCallback(() => {
    if (draftKey) writeDraft(draftKey, value, 'uncertain');
    setStatus('uncertain');
  }, [draftKey, value]);

  const clearDraft = useCallback(() => {
    if (draftKey) {
      try { localStorage.removeItem(draftKey); } catch (error) {
        console.warn('[AccountingDraft] Could not clear submitted draft:', error);
      }
    }
    setStatus('editing');
  }, [draftKey]);

  return { ready, status, beginSubmission, markSubmissionUncertain, clearDraft };
}
