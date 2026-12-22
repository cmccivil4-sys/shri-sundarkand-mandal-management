import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { extractEdgeFunctionErrorMessage } from '../src/utils/edgeFunctionError.ts';

const root = process.cwd();
const edgeFnSource = fs.readFileSync(
  path.join(root, 'supabase/functions/manage-user-accounts/index.ts'),
  'utf8'
);

describe('manage-user-accounts Edge Function safeguards', () => {
  it('enforces strict CORS allowlist and allows Supabase client API version header', () => {
    assert.equal(edgeFnSource.includes('"Access-Control-Allow-Origin": "*"'), false);
    assert.ok(edgeFnSource.includes('Deno.env.get("ALLOWED_ORIGINS")'));
    assert.ok(edgeFnSource.includes('x-supabase-api-version'));
    assert.ok(edgeFnSource.includes('ALLOWED_ORIGINS secret is unset or empty'));
  });

  it('validates Bearer tokens strictly, rejects non-object JSON bodies, and guards .limit(2) membership lookup', () => {
    assert.ok(edgeFnSource.includes('match(/^Bearer\\s+(.+)$/i)'));
    assert.ok(edgeFnSource.includes('Array.isArray(rawPayload)'));
    assert.ok(edgeFnSource.includes('.limit(2)'));
    assert.equal(
      edgeFnSource.includes('.from("mandal_members")\n          .select("mandal_id, role, is_active")\n          .eq("user_id", actorId)\n          .eq("is_active", true)\n          .maybeSingle()'),
      false
    );
  });

  it('chunks .in() queries to avoid PostgREST URL length limits and blocks case-variant self-deletion', () => {
    assert.ok(edgeFnSource.includes('chunkArray(ids, ID_CHUNK_SIZE)'));
    assert.ok(edgeFnSource.includes('normalizedTargetUserId === normalizedActorId'));
    assert.ok(edgeFnSource.includes('isUserBanned('));
    assert.ok(edgeFnSource.includes('normalizeRole('));
  });

  it('does not leak raw deleteUser internal error strings and guards failure audit insert', () => {
    assert.equal(edgeFnSource.includes('return json({ error: deleteError.message'), false);
    assert.ok(edgeFnSource.includes('delete failure audit insert threw'));
  });

  it('supports SUPABASE_PUBLISHABLE_KEY fallback while preserving SUPABASE_SERVICE_ROLE_KEY server-only', () => {
    assert.ok(edgeFnSource.includes('Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")'));
    assert.ok(edgeFnSource.includes('Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")'));
  });
});

describe('extractEdgeFunctionErrorMessage', () => {
  it('decodes 403 Origin not allowed into actionable ALLOWED_ORIGINS Marathi guidance', async () => {
    const err = {
      name: 'FunctionsHttpError',
      message: 'Edge Function returned a non-2xx status code',
      context: new Response(JSON.stringify({ error: 'Origin not allowed.' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
    };
    const msg = await extractEdgeFunctionErrorMessage(err, null, 'fallback');
    assert.ok(msg.includes('ALLOWED_ORIGINS'));
    assert.ok(msg.includes('CORS'));
  });

  it('decodes 409 last active Admin error and 401 session errors cleanly', async () => {
    const adminErr = {
      name: 'FunctionsHttpError',
      message: 'Edge Function returned a non-2xx status code',
      context: new Response(JSON.stringify({ error: 'The last active Admin account cannot be removed.' }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      }),
    };
    assert.equal(
      await extractEdgeFunctionErrorMessage(adminErr, null, 'fallback'),
      'शेवटचे सक्रिय Admin खाते हटवता येत नाही.'
    );

    const authErr = {
      name: 'FunctionsHttpError',
      message: 'Edge Function returned a non-2xx status code',
      context: new Response(JSON.stringify({ error: 'Invalid session.' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    };
    assert.ok((await extractEdgeFunctionErrorMessage(authErr, null, 'fallback')).includes('सत्र संपले'));
  });

  it('handles FunctionsFetchError and FunctionsRelayError clearly', async () => {
    const fetchErr = {
      name: 'FunctionsFetchError',
      message: 'Failed to send a request to the Edge Function',
    };
    assert.ok((await extractEdgeFunctionErrorMessage(fetchErr, null, 'fallback')).includes('ALLOWED_ORIGINS'));

    const relayErr = { name: 'FunctionsRelayError', message: 'Relay error' };
    assert.ok((await extractEdgeFunctionErrorMessage(relayErr, null, 'fallback')).includes('relay'));
  });

  it('extracts error directly from response payload when data.error is present', async () => {
    const msg = await extractEdgeFunctionErrorMessage(null, { error: 'Access denied.' }, 'fallback');
    assert.ok(msg.includes('Admin / Sub-Admin'));
  });
});
