import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Vite exposes only VITE_ prefixed values to the browser bundle.
const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

let supabaseClient: SupabaseClient | null = null;
if (url && anonKey) {
  supabaseClient = createClient(url, anonKey);
} else {
  console.error('[App] Supabase environment variables are missing — cloud access is disabled.');
}

export const supabase = supabaseClient;
