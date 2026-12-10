import { createClient } from '@supabase/supabase-js';

// Retrieve environment variables (Vite exposes them via import.meta.env)
const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url) {
  throw new Error('Supabase configuration error: VITE_SUPABASE_URL is missing from environment variables.');
}
if (!anonKey) {
  throw new Error('Supabase configuration error: VITE_SUPABASE_PUBLISHABLE_KEY is missing from environment variables.');
}

// Initialize a reusable Supabase client. No authentication is performed here – this client is for read‑only usage.
export const supabase = createClient(url, anonKey);
