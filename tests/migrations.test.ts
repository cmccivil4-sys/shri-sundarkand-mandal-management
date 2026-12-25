import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'supabase/migrations');
const SRC_DIR = path.resolve(process.cwd(), 'src');

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

test('supabase migrations have unique numeric/timestamp prefixes and preserve applied history', () => {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  assert.ok(files.length >= 19);
  assert.ok(files.includes('20261225000000_transaction_departments.sql'));
  assert.ok(files.includes('20261223062000_phase2_backend_atomicity_dashboard_role_hardening.sql'));
  assert.ok(files.includes('14_user_accounts_management.sql'));
  assert.ok(files.includes('15_user_accounts_service_role_permissions.sql'));
  assert.ok(files.includes('20261217030500_delete_cancelled_transactions.sql'));
  assert.equal(files.includes('14_delete_cancelled_transactions.sql'), false);

  const seenVersions = new Map<string, string>();
  for (const file of files) {
    const match = /^(\d+)_[a-z0-9_]+\.sql$/i.exec(file);
    assert.ok(match, `Migration filename must have a numeric or timestamp prefix: ${file}`);
    const version = match[1];
    assert.equal(
      seenVersions.has(version),
      false,
      `Duplicate migration prefix '${version}': ${seenVersions.get(version)} and ${file}`
    );
    seenVersions.set(version, file);
  }
});

test('all client RPC calls match defined migration functions and post-07 SECURITY DEFINER functions lock search_path', () => {
  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const definedFunctions = new Set<string>();
  for (const file of migrationFiles) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const fnRegex = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.([a-zA-Z0-9_]+)\s*\(/gi;
    let m: RegExpExecArray | null;
    while ((m = fnRegex.exec(sql)) !== null) {
      definedFunctions.add(m[1]);
    }

    if (!/^(01|02|03|04|05|06|07)_/.test(file)) {
      const secDefCount = (sql.match(/SECURITY\s+DEFINER/gi) ?? []).length;
      const searchPathCount = (sql.match(/SET\s+search_path\s*(?:=|TO)\s*''/gi) ?? []).length;
      assert.ok(
        searchPathCount >= secDefCount,
        `${file} has SECURITY DEFINER without SET search_path = ''`
      );
    }
  }

  const tsFiles = collectTsFiles(SRC_DIR);
  for (const file of tsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rpcRegex = /\.rpc\(\s*['"]([a-zA-Z0-9_]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = rpcRegex.exec(content)) !== null) {
      assert.ok(
        definedFunctions.has(m[1]),
        `RPC '${m[1]}' called in ${path.relative(process.cwd(), file)} is missing from supabase/migrations`
      );
    }
  }
});

test('phase two backend migration makes approval atomic and protects dashboard aggregates', () => {
  const sql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261223062000_phase2_backend_atomicity_dashboard_role_hardening.sql'),
    'utf8'
  );

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.decide_registration_request_atomic/i);
  assert.match(sql, /FOR UPDATE/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.decide_registration_request_atomic[\s\S]*TO service_role/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.decide_registration_request_atomic[\s\S]*FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /Only the Admin can approve an Admin or Co-Admin designation/i);
  assert.match(sql, /Only the Admin can change Admin or Co-Admin designations/i);
  assert.match(sql, /t\.date < v_next_month_start/i);
  assert.match(sql, /p\.status = 'ONGOING'/i);
});

test('five-department migration is additive and keeps versioned RPCs hardened', () => {
  const sql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261225000000_transaction_departments.sql'),
    'utf8'
  );
  assert.match(sql, /ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'OTHER'/i);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS idx_transactions_mandal_department_date/i);
  assert.match(sql, /create_mandal_transaction_with_department/i);
  assert.match(sql, /submit_expense_for_approval_with_department/i);
  assert.match(sql, /edit_mandal_transaction_with_department/i);
  assert.equal((sql.match(/TRANSACTION_DEPARTMENT_ASSIGNED/g) ?? []).length, 2);
  assert.match(sql, /TRANSACTION_DEPARTMENT_CHANGED/i);
  assert.match(sql, /old_department[\s\S]*new_department/i);
  assert.doesNotMatch(sql, /\bDROP\s+TABLE\b|\bTRUNCATE\b/i);
  assert.equal(
    (sql.match(/SECURITY\s+DEFINER/gi) ?? []).length,
    (sql.match(/SET\s+search_path\s*=\s*''/gi) ?? []).length
  );
});
