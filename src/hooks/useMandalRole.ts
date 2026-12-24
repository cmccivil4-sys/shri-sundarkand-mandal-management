import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from '../services/supabaseLedgerService';

export interface MandalRoleState {
  role: 'admin' | 'sub_admin' | 'member' | 'user' | null;
  loading: boolean;
  error: string;
}

export function useMandalRole(): MandalRoleState {
  const [role, setRole] = useState<'admin' | 'sub_admin' | 'member' | 'user' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const loadRole = async () => {
      setLoading(true);
      setError('');
      try {
        const ctx = await getActiveMandalContext();
        if (active) setRole(ctx.role);
      } catch (err) {
        if (active) {
          setRole(null);
          setError(err instanceof Error ? err.message : 'वापरकर्ता भूमिका तपासता आली नाही.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadRole();

    if (!supabase) {
      return () => {
        active = false;
      };
    }

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        void loadRole();
      }
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return { role, loading, error };
}
