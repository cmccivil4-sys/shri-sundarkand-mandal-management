import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20270101090000_prevent_privileged_invitation_reactivation.sql'),
  'utf8',
);

test('accept_invitation accepts only explicitly member-role invitations', () => {
  assert.match(migration, /IF v_invite\.role IS DISTINCT FROM 'member' THEN/);
  assert.match(migration, /only member invitations may be accepted/);
});

test('accept_invitation rejects every existing non-member role before consuming the token', () => {
  const roleGuard = migration.indexOf("IF FOUND AND v_existing.role IS DISTINCT FROM 'member' THEN");
  const tokenConsumption = migration.indexOf("SET used = true, used_at = now(), accepted_by = auth.uid()");
  assert.notEqual(roleGuard, -1);
  assert.notEqual(tokenConsumption, -1);
  assert.ok(roleGuard < tokenConsumption, 'existing role must be checked before the invitation is consumed');
  assert.match(migration, /administrator-controlled reactivation/);
});

test('member invitation reactivation remains limited to inactive member memberships', () => {
  assert.match(migration, /ELSIF NOT v_existing\.is_active THEN[\s\S]*?SET is_active = true/);
  assert.match(migration, /VALUES \(v_invite\.mandal_id, auth\.uid\(\), 'member', true\)/);
});

test('invitation acceptance retains email verification, expiry, revocation, one-time use, and audit logging', () => {
  assert.match(migration, /v_confirmed_at IS NULL/);
  assert.match(migration, /v_invite\.revoked_at IS NOT NULL/);
  assert.match(migration, /v_invite\.expires_at <= now\(\)/);
  assert.match(migration, /v_invite\.used THEN/);
  assert.match(migration, /lower\(v_caller_email\) <> lower\(v_invite\.email::text\)/);
  assert.match(migration, /'INVITATION_ACCEPTED'/);
});
