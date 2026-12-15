import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';

export type CloudInvitation = {
  id: string; mandal_id: string; email: string; role: string; expires_at: string;
  created_at: string; used: boolean; revoked_at: string | null;
};
function client() { if (!supabase) throw new Error('Supabase is not configured.'); return supabase; }
async function requireAdmin() {
  const ctx = await getActiveMandalContext();
  if (ctx.role !== 'admin') throw new Error('फक्त प्रशासक सदस्यांना आमंत्रित करू शकतात.');
  return ctx;
}
async function sha256(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function createToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function listCloudInvitations(): Promise<CloudInvitation[]> {
  await requireAdmin();
  const { data, error } = await client().rpc('get_admin_invitations');
  if (error) throw error;
  return (data ?? []) as CloudInvitation[];
}
export async function createCloudInvitation(email: string): Promise<{ id: string; url: string; expiresAt: string }> {
  const { mandalId } = await requireAdmin();
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new Error('वैध ईमेल पत्ता द्या.');
  const token = createToken();
  const tokenHash = await sha256(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await client().rpc('invite_member_to_mandal', {
    p_mandal_id: mandalId, p_email: normalized, p_role: 'member',
    p_token_hash: tokenHash, p_expires_at: expiresAt
  });
  if (error) throw error;
  const url = new URL('/', window.location.origin);
  url.searchParams.set('invite', token);
  return { id: String(data), url: url.toString(), expiresAt };
}
export async function revokeCloudInvitation(id: string): Promise<void> {
  await requireAdmin();
  const { error } = await client().rpc('revoke_invitation', { p_invitation_id: id });
  if (error) throw error;
}
