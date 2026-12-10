import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Retrieve environment variables (Vite exposes them via import.meta.env)
const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

let supabaseClient: SupabaseClient | null = null;
if (url && anonKey) {
  supabaseClient = createClient(url, anonKey);
} else {
  console.warn('[AI Studio] Supabase env vars not configured — running with local storage.');
}

export const supabase = supabaseClient;

