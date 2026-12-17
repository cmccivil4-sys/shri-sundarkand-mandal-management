import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

test('package.json removes xlsx, pins jszip, and upgrades react-router-dom and vite', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

  assert.equal(pkg.dependencies.xlsx, undefined);
  assert.notEqual(pkg.dependencies.jszip, '*');
  assert.match(pkg.dependencies.jszip, /^\^3\.10\.2/);
  assert.match(pkg.dependencies['react-router-dom'], /^\^7\.18\.8/);
  assert.match(pkg.devDependencies.vite, /^\^6\.4\.6/);
});

test('netlify.toml and vercel.json define strict Content-Security-Policy and baseline security headers', () => {
  const netlify = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
  const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));

  const vercelHeaders: Record<string, string> = {};
  for (const h of vercel.headers?.[0]?.headers ?? []) {
    vercelHeaders[h.key] = h.value;
  }

  const requiredKeys = [
    'X-Content-Type-Options',
    'Referrer-Policy',
    'X-Frame-Options',
    'Permissions-Policy',
    'Content-Security-Policy',
  ];

  for (const key of requiredKeys) {
    assert.ok(netlify.includes(key), `netlify.toml missing ${key}`);
    assert.ok(vercelHeaders[key], `vercel.json missing ${key}`);
  }

  const cspMatch = netlify.match(/Content-Security-Policy\s*=\s*"([^"]+)"/);
  assert.ok(cspMatch, 'netlify.toml CSP header missing');
  const netlifyCsp = cspMatch[1];
  const vercelCsp = vercelHeaders['Content-Security-Policy'];

  assert.equal(netlifyCsp, vercelCsp, 'CSP must match across netlify.toml and vercel.json');

  // Script CSP must stay strict (no unsafe-inline / unsafe-eval / wildcards)
  const scriptSrc = netlifyCsp.split(';').find((d) => d.trim().startsWith('script-src'));
  assert.equal(scriptSrc?.trim(), "script-src 'self'");

  // Ensure Supabase Auth/API/Realtime, Google Fonts, and PDF Canvas data: URLs are permitted
  assert.ok(netlifyCsp.includes("img-src 'self' data: blob: https://*.supabase.co"));
  assert.ok(netlifyCsp.includes("connect-src 'self' https://*.supabase.co wss://*.supabase.co"));
  assert.ok(netlifyCsp.includes("font-src 'self' data: https://fonts.gstatic.com"));
  assert.ok(netlifyCsp.includes("object-src 'none'"));
  assert.ok(netlifyCsp.includes("frame-ancestors 'none'"));
});

test('manage-user-accounts Edge Function fails closed on CORS when ALLOWED_ORIGINS is unset or untrusted', () => {
  const edgeFn = fs.readFileSync(
    path.join(root, 'supabase/functions/manage-user-accounts/index.ts'),
    'utf8'
  );

  // Must not reflect arbitrary http/https origins or wildcard
  assert.equal(edgeFn.includes('"Access-Control-Allow-Origin": "*"'), false);
  assert.equal(edgeFn.includes('/^https?:\\/\\//i.test'), false);

  // Must parse ALLOWED_ORIGINS strictly and reject disallowed origins with 403
  assert.ok(edgeFn.includes('Deno.env.get("ALLOWED_ORIGINS")'));
  assert.ok(edgeFn.includes('if (originHeaderPresent && !originAllowed)'));
  assert.ok(edgeFn.includes('{ error: "Origin not allowed." }, 403'));
});
