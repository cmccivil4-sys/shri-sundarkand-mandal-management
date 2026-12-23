import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';
import { sha256 } from '../utils/hash';
import {
  buildInvitationUrl,
  encodeInvitationTokenBytes,
  formatInvitationError,
  INVITATION_VALIDITY_DAYS,
  normalizeInvitationEmail,
  validateInvitationEmail,
} from '../utils/invitations';

export type CloudInvitation = {
  id: string;
  mandal_id: string;
  email: string;
  role: string;
  expires_at: string;
  created_at: string;
  used: boolean;
  revoked_at: string | null;
};

export interface CreatedCloudInvitation {
  id: string;
  email: string;
  url: string;
  expiresAt: string;
  isLocalOrigin: boolean;
}

function client() {
  if (!supabase) throw new Error('Supabase कॉन्फिगर केलेले नाही.');
  return supabase;
}

async function requireAdmin() {
  const ctx = await getActiveMandalContext();
  if (ctx.role !== 'admin') throw new Error('फक्त प्रशासक सदस्यांना आमंत्रित करू शकतात.');
  return ctx;
}

function createToken(): string {
  if (typeof globalThis.crypto === 'undefined' || typeof globalThis.crypto.getRandomValues !== 'function') {
    throw new Error('सुरक्षित आमंत्रण टोकन तयार करण्यासाठी ब्राउझर समर्थन उपलब्ध नाही.');
  }
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return encodeInvitationTokenBytes(bytes);
}

export async function listCloudInvitations(): Promise<CloudInvitation[]> {
  try {
    await requireAdmin();
    const { data, error } = await client().rpc('get_admin_invitations');
    if (error) throw error;
    return (data ?? []) as CloudInvitation[];
  } catch (error) {
    throw new Error(formatInvitationError(error, 'आमंत्रण यादी लोड करता आली नाही.'));
  }
}

export async function createCloudInvitation(email: string): Promise<CreatedCloudInvitation> {
  const validationError = validateInvitationEmail(email);
  if (validationError) throw new Error(validationError);

  try {
    const { mandalId } = await requireAdmin();
    const normalized = normalizeInvitationEmail(email);
    const token = createToken();
    const tokenHash = await sha256(token);
    const expiresAt = new Date(
      Date.now() + INVITATION_VALIDITY_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();

    const browserOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
    const configuredPublicUrl = import.meta.env.VITE_PUBLIC_APP_URL as string | undefined;
    // Validate the invite base URL before creating the DB record so we never burn an active pending slot on an unusable origin.
    const { url, isLocalOrigin } = buildInvitationUrl(token, browserOrigin, configuredPublicUrl);

    const { data, error } = await client().rpc('invite_member_to_mandal', {
      p_mandal_id: mandalId,
      p_email: normalized,
      p_role: 'member',
      p_token_hash: tokenHash,
      p_expires_at: expiresAt,
    });
    if (error) throw error;
    if (!data) {
      throw new Error('सर्व्हरने आमंत्रण ID परत केला नाही. कृपया पुन्हा प्रयत्न करा.');
    }

    return {
      id: String(data),
      email: normalized,
      url,
      expiresAt,
      isLocalOrigin,
    };
  } catch (error) {
    throw new Error(formatInvitationError(error, 'आमंत्रण तयार करता आले नाही.'));
  }
}

export async function revokeCloudInvitation(id: string): Promise<void> {
  try {
    await requireAdmin();
    const { error } = await client().rpc('revoke_invitation', { p_invitation_id: id });
    if (error) throw error;
  } catch (error) {
    throw new Error(formatInvitationError(error, 'आमंत्रण रद्द करता आले नाही.'));
  }
}
