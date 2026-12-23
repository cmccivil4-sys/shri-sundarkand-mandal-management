import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildInvitationUrl,
  encodeInvitationTokenBytes,
  formatInvitationError,
  getInvitationStatusBadgeClass,
  getInvitationStatusLabel,
  isLocalInvitationHostname,
  normalizeInvitationEmail,
  validateInvitationEmail,
} from '../src/utils/invitations';
import { sha256, sha256HexFallback } from '../src/utils/hash';

test('email normalization and validation handle valid and invalid inputs', () => {
  assert.equal(normalizeInvitationEmail('  Member@Example.COM  '), 'member@example.com');
  assert.equal(validateInvitationEmail('  member@example.com  '), null);
  assert.ok(validateInvitationEmail('   '));
  assert.ok(validateInvitationEmail('not-an-email'));
  assert.ok(validateInvitationEmail('two words@example.com'));
  assert.ok(validateInvitationEmail('missing-domain@'));
});

test('token encoder produces URL-safe base64url strings without padding', () => {
  const bytes = new Uint8Array([251, 255, 254, 0, 1, 2, 62, 63]);
  const encoded = encodeInvitationTokenBytes(bytes);
  assert.equal(encoded.includes('+'), false);
  assert.equal(encoded.includes('/'), false);
  assert.equal(encoded.includes('='), false);
  assert.ok(encoded.length > 0);
});

test('buildInvitationUrl validates origins, prefers VITE_PUBLIC_APP_URL, and flags localhost', () => {
  const prod = buildInvitationUrl('abc_123-XYZ', 'capacitor://localhost', 'https://mandal.example.com/');
  assert.equal(prod.url, 'https://mandal.example.com/?invite=abc_123-XYZ');
  assert.equal(prod.isLocalOrigin, false);

  const local = buildInvitationUrl('tok123', 'http://localhost:3000');
  assert.equal(local.url, 'http://localhost:3000/?invite=tok123');
  assert.equal(local.isLocalOrigin, true);

  assert.equal(isLocalInvitationHostname('127.0.0.1'), true);
  assert.equal(isLocalInvitationHostname('[::1]'), true);
  assert.equal(isLocalInvitationHostname('mandal.local'), true);
  assert.equal(isLocalInvitationHostname('ais-dev.run.app'), false);

  assert.throws(
    () => buildInvitationUrl('tok123', 'capacitor://localhost'),
    /वैध वेब URL उपलब्ध नाही/
  );
  assert.throws(
    () => buildInvitationUrl('tok123', 'https://mandal.example.com', 'ftp://invalid.example.com'),
    /VITE_PUBLIC_APP_URL/
  );
  assert.throws(
    () => buildInvitationUrl('   ', 'https://mandal.example.com'),
    /टोकन/
  );
});

test('pure-JS SHA-256 fallback matches Node crypto across empty, UTF-8 Marathi, and multi-block inputs', async () => {
  const samples = [
    '',
    'abc',
    'सुंदरकांड मंडळ ऊर्जानगर',
    'a'.repeat(55),
    'a'.repeat(56),
    'a'.repeat(128),
    'invite-token-0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_',
  ];

  for (const sample of samples) {
    const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
    const bytes = new TextEncoder().encode(sample);
    assert.equal(sha256HexFallback(bytes), expected);
    assert.equal(await sha256(sample), expected);
  }
});

test('formatInvitationError decodes Supabase PostgrestError plain objects into Marathi messages', () => {
  assert.match(
    formatInvitationError({
      message: 'Authorized member capacity (5) reached including pending invitations.',
    }),
    /20261223063000_fix_member_invitations\.sql/
  );
  assert.match(
    formatInvitationError({
      message: 'This email already belongs to an active member of this Mandal.',
    }),
    /सक्रिय सदस्य/
  );
  assert.match(
    formatInvitationError({
      message: 'An active pending invitation already exists for this email.',
    }),
    /प्रलंबित आमंत्रण आधीपासून/
  );
  assert.match(
    formatInvitationError({
      code: 'PGRST202',
      message: 'Could not find the function public.invite_member_to_mandal in the schema cache',
    }),
    /Database migration/
  );
  assert.match(
    formatInvitationError({
      message: 'Access denied: only administrators may invite new members.',
    }),
    /Admin/
  );
  assert.match(
    formatInvitationError({
      message: 'Invitation email mismatch: authenticated email does not match invitation recipient.',
    }),
    /आमंत्रित ईमेलने Sign in/
  );
  assert.match(
    formatInvitationError({
      message: 'Please verify your email address before accepting a Mandal invitation.',
    }),
    /ईमेल पत्ता पडताळा/
  );
  assert.match(
    formatInvitationError({
      message: 'Invitation token has expired.',
    }),
    /वैधता संपली/
  );
  assert.match(
    formatInvitationError(new TypeError('Failed to fetch')),
    /इंटरनेट कनेक्शन/
  );
});

test('invitation status labels and badge classes cover all states', () => {
  const now = Date.parse('2026-12-23T00:00:00.000Z');
  const future = '2026-12-30T00:00:00.000Z';
  const past = '2026-12-20T00:00:00.000Z';

  assert.equal(getInvitationStatusLabel({ used: true, revoked_at: null, expires_at: past }, now), 'स्वीकारले');
  assert.equal(getInvitationStatusLabel({ used: false, revoked_at: past, expires_at: future }, now), 'रद्द');
  assert.equal(getInvitationStatusLabel({ used: false, revoked_at: null, expires_at: past }, now), 'कालबाह्य');
  assert.equal(getInvitationStatusLabel({ used: false, revoked_at: null, expires_at: future }, now), 'प्रलंबित');

  assert.match(getInvitationStatusBadgeClass('स्वीकारले'), /emerald/);
  assert.match(getInvitationStatusBadgeClass('रद्द'), /rose/);
  assert.match(getInvitationStatusBadgeClass('कालबाह्य'), /gray/);
  assert.match(getInvitationStatusBadgeClass('प्रलंबित'), /amber/);
});

test('invitation fix migration removes legacy 2-5 cap while preserving security hardening and CI inventory', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261223063000_fix_member_invitations.sql'),
    'utf8'
  );
  const inventory = fs.readFileSync(
    path.resolve(process.cwd(), 'scripts/test-migrations.sh'),
    'utf8'
  );

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.invite_member_to_mandal\(/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.accept_invitation\(/i);
  assert.equal(/RAISE EXCEPTION\s+'Authorized member capacity/i.test(sql), false);
  assert.equal(/max_authorized_members/i.test(sql), false);
  assert.match(sql, /is_current_admin\(p_mandal_id\)/i);
  assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.invite_member_to_mandal\([\s\S]*FROM PUBLIC, anon/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.invite_member_to_mandal\([\s\S]*TO authenticated/i);
  assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.accept_invitation\(text\) FROM PUBLIC, anon/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.accept_invitation\(text\) TO authenticated/i);
  assert.match(inventory, /20261223063000_fix_member_invitations\.sql/);
});
