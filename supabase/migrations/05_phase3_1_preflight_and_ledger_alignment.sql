-- 05_phase3_1_preflight_and_ledger_alignment.sql – Phase 3.1 Preflight, Dynamic Constraint & Legacy Alignment
-- Project: Shri Sundarkand Mandal Hisab Vyavasthapan
-- Dependencies:
--   * Designed to run after 01_initial_schema.sql and 02_security_hardening.sql (superseding unapplied 03_phase3_ledger_and_member_alignment.sql),
--   * AND fully idempotent if 03_phase3_ledger_and_member_alignment.sql was already applied in a staging environment.
-- SAFETY NOTICE:
--   * Strictly forward-only, transactional, and contains NO DROP TABLE or TRUNCATE statements.
--   * Performs preflight conflict checks BEFORE creating unique constraints.
--   * Does NOT guess or fabricate tx_type classifications for historical transactions.
--   * Do NOT execute without explicit authorization and database backup.

BEGIN;

-- ============================================================================
-- 1. EXTENSION & BASE FOREIGN KEY CORRECTIONS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS citext;

ALTER TABLE public.transactions
  ALTER COLUMN created_by DROP NOT NULL;

-- ============================================================================
-- 2. SAFE PREFLIGHT CONFLICT CHECKS (RUN BEFORE UNIQUE CONSTRAINTS)
-- ============================================================================
DO $$
DECLARE
  v_base_col record;
  v_base_pk record;
  v_base_tbl_oid oid;
  v_base_attnum smallint;
  v_base_typname name;
  v_base_notnull boolean;
  v_base_hasdef boolean;
  v_base_pk_cols name[];
  v_dup_token_groups integer := 0;
  v_dup_token_sample text := '';
  v_dup_program_groups integer := 0;
  v_dup_program_sample text := '';
  v_dup_receipt_groups integer := 0;
  v_dup_receipt_sample text := '';
  v_blank_receipt_count integer := 0;
  v_dup_invite_groups integer := 0;
  v_dup_invite_sample text := '';
  v_cross_mandal_prog_count integer := 0;
  v_blank_cancel_reason_count integer := 0;
  v_legacy_unclassified_count integer := 0;
  v_invalid_tx_type_count integer := 0;
  v_invalid_tx_type_sample text := '';
  v_overflow_receipt_count integer := 0;
  v_overflow_receipt_sample text := '';
  v_has_tx_type boolean := false;
  v_has_revoked_at boolean := false;
  v_con_oid oid;
  v_con_type "char";
  v_con_cols name[];
  v_con_frel oid;
  v_con_fdel "char";
  v_con_fcols name[];
  v_con_def text;
  v_con_validated boolean;
  v_con_deferrable boolean;
  v_con_indid oid;
  v_idx_oid oid;
  v_idx_unique boolean;
  v_idx_valid boolean;
  v_idx_ready boolean;
  v_idx_natts smallint;
  v_idx_nkeyatts smallint;
  v_idx_has_exprs boolean;
  v_idx_cols name[];
  v_idx_pred text;
  v_tbl_oid oid;
  v_expr text;
  v_skel text;
  v_lits text[];
  v_b1 boolean;
  v_b2 boolean;
  v_b3 boolean;
  v_b4 boolean;
  v_b5 boolean;
  v_b6 boolean;
BEGIN
  -- 2.0 Pre-DDL compatibility checks for pre-existing 01/02 tables, columns & primary keys
  --     Fail fast with clear diagnostics before any DDL or data preflight queries run.
  FOR v_base_col IN
    SELECT * FROM (VALUES
      ('public.mandals', 'id', 'uuid', true, true),
      ('public.mandals', 'name', 'text', true, false),
      ('public.profiles', 'id', 'uuid', true, false),
      ('public.mandal_members', 'id', 'uuid', true, true),
      ('public.mandal_members', 'mandal_id', 'uuid', true, false),
      ('public.mandal_members', 'user_id', 'uuid', true, false),
      ('public.mandal_members', 'role', 'text', true, false),
      ('public.programs', 'id', 'uuid', true, true),
      ('public.programs', 'mandal_id', 'uuid', true, false),
      ('public.programs', 'name', 'text', true, false),
      ('public.programs', 'date', 'date', true, false),
      ('public.programs', 'status', 'text', true, false),
      ('public.transactions', 'id', 'uuid', true, true),
      ('public.transactions', 'mandal_id', 'uuid', true, false),
      ('public.transactions', 'date', 'date', true, false),
      ('public.transactions', 'category', 'text', true, false),
      ('public.transactions', 'description', 'text', true, false),
      ('public.transactions', 'amount', 'numeric', true, false),
      ('public.transactions', 'payment_mode', 'text', true, false),
      ('public.transactions', 'scope', 'text', true, false),
      ('public.transactions', 'program_id', 'uuid', false, false),
      ('public.transactions', 'created_by', 'uuid', false, false),
      ('public.transactions', 'created_at', 'timestamptz', true, true),
      ('public.transactions', 'updated_at', 'timestamptz', true, true),
      ('public.transactions', 'cancelled', 'bool', true, true),
      ('public.transactions', 'cancel_reason', 'text', false, false),
      ('public.transactions', 'receipt_number', 'text', false, false),
      ('public.receipt_counters', 'mandal_id', 'uuid', true, false),
      ('public.receipt_counters', 'next_counter', 'int8', true, true),
      ('public.mandal_invitations', 'id', 'uuid', true, true),
      ('public.mandal_invitations', 'mandal_id', 'uuid', true, false),
      ('public.mandal_invitations', 'email', 'citext', true, false),
      ('public.mandal_invitations', 'role', 'text', true, false),
      ('public.mandal_invitations', 'token_hash', 'text', true, false),
      ('public.mandal_invitations', 'expires_at', 'timestamptz', true, false),
      ('public.mandal_invitations', 'used', 'bool', true, true),
      ('public.monthly_archives', 'id', 'uuid', true, true),
      ('public.monthly_archives', 'mandal_id', 'uuid', true, false),
      ('public.monthly_archives', 'month', 'text', true, false),
      ('public.monthly_archives', 'snapshot', 'jsonb', true, false),
      ('public.admin_audit_log', 'id', 'uuid', true, true),
      ('public.admin_audit_log', 'mandal_id', 'uuid', false, false),
      ('public.admin_audit_log', 'actor_user_id', 'uuid', false, false),
      ('public.admin_audit_log', 'target_user_id', 'uuid', false, false),
      ('public.admin_audit_log', 'action', 'text', true, false),
      ('public.admin_audit_log', 'details', 'jsonb', true, true),
      ('public.admin_approvals', 'id', 'uuid', true, true),
      ('public.admin_approvals', 'mandal_id', 'uuid', false, false),
      ('public.admin_approvals', 'action_type', 'text', true, false),
      ('public.admin_approvals', 'target_user_id', 'uuid', true, false),
      ('public.admin_approvals', 'requested_by', 'uuid', true, false),
      ('public.admin_approvals', 'approved_by', 'uuid', false, false),
      ('public.admin_approvals', 'status', 'text', true, true)
    ) AS req(tbl, col, expected_typname, expected_notnull, require_default)
  LOOP
    v_base_tbl_oid := to_regclass(v_base_col.tbl);
    IF v_base_tbl_oid IS NULL THEN
      RAISE EXCEPTION 'Preflight failed: required base table % does not exist (ensure Migrations 01 and 02 ran first).', v_base_col.tbl;
    END IF;

    SELECT a.attnum, pt.typname, a.attnotnull, a.atthasdef
    INTO v_base_attnum, v_base_typname, v_base_notnull, v_base_hasdef
    FROM pg_attribute a
    JOIN pg_type pt ON pt.oid = a.atttypid
    WHERE a.attrelid = v_base_tbl_oid
      AND a.attname = v_base_col.col
      AND NOT a.attisdropped;

    IF v_base_attnum IS NULL THEN
      RAISE EXCEPTION 'Preflight failed: required base column %.% is missing.', v_base_col.tbl, v_base_col.col;
    END IF;

    IF v_base_typname IS DISTINCT FROM v_base_col.expected_typname THEN
      RAISE EXCEPTION 'Preflight failed: base column %.% has incompatible type %, expected %.',
        v_base_col.tbl, v_base_col.col, v_base_typname, v_base_col.expected_typname;
    END IF;

    IF v_base_notnull IS DISTINCT FROM v_base_col.expected_notnull THEN
      RAISE EXCEPTION 'Preflight failed: base column %.% has NOT NULL = %, expected %.',
        v_base_col.tbl, v_base_col.col, v_base_notnull, v_base_col.expected_notnull;
    END IF;

    IF v_base_col.require_default AND v_base_hasdef IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Preflight failed: base column %.% is missing a required DEFAULT.',
        v_base_col.tbl, v_base_col.col;
    END IF;
  END LOOP;

  FOR v_base_pk IN
    SELECT * FROM (VALUES
      ('public.mandals', ARRAY['id']::name[]),
      ('public.profiles', ARRAY['id']::name[]),
      ('public.mandal_members', ARRAY['id']::name[]),
      ('public.programs', ARRAY['id']::name[]),
      ('public.transactions', ARRAY['id']::name[]),
      ('public.receipt_counters', ARRAY['mandal_id']::name[]),
      ('public.mandal_invitations', ARRAY['id']::name[]),
      ('public.monthly_archives', ARRAY['id']::name[]),
      ('public.admin_audit_log', ARRAY['id']::name[]),
      ('public.admin_approvals', ARRAY['id']::name[])
    ) AS req_pk(tbl, expected_cols)
  LOOP
    SELECT (SELECT array_agg(a.attname ORDER BY u.ord)
            FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum)
    INTO v_base_pk_cols
    FROM pg_constraint c
    WHERE c.conrelid = to_regclass(v_base_pk.tbl)
      AND c.contype = 'p';

    IF v_base_pk_cols IS DISTINCT FROM v_base_pk.expected_cols THEN
      RAISE EXCEPTION 'Preflight failed: base table % primary key is %, expected (%).',
        v_base_pk.tbl, v_base_pk_cols, array_to_string(v_base_pk.expected_cols, ', ');
    END IF;
  END LOOP;

  -- 2.1 Preflight check for programs (mandal_id, name, date) before uq_programs_mandal_name_date
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_programs_mandal_name_date'
      AND conrelid = 'public.programs'::regclass
  ) THEN
    SELECT count(*),
           COALESCE((
             SELECT string_agg(format('(mandal=%s, name=%L, date=%s, count=%s)', s.mandal_id, s.name, s.date, s.cnt), '; ')
             FROM (
               SELECT mandal_id, name, date, count(*) AS cnt
               FROM public.programs
               GROUP BY mandal_id, name, date
               HAVING count(*) > 1
               ORDER BY mandal_id, date, name
               LIMIT 5
             ) s
           ), '')
    INTO v_dup_program_groups, v_dup_program_sample
    FROM (
      SELECT mandal_id, name, date
      FROM public.programs
      GROUP BY mandal_id, name, date
      HAVING count(*) > 1
    ) all_dup_progs;

    IF v_dup_program_groups > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % duplicate program (mandal_id, name, date) group(s) detected before adding uq_programs_mandal_name_date. Resolve duplicates manually before migrating. Sample: %',
        v_dup_program_groups, v_dup_program_sample;
    END IF;
  END IF;

  -- 2.2 Preflight check for transactions (mandal_id, receipt_number) and bigint counter overflow
  -- Use zero-trimmed digit string length + equal-length lexicographic comparison so arbitrarily
  -- long numeric strings (or heavily zero-padded valid values like REC-000...0001) never overflow ::numeric.
  SELECT count(*),
         COALESCE((
           SELECT string_agg(format('(id=%s, mandal=%s, receipt=%L)', s.id, s.mandal_id, s.receipt_number), '; ')
           FROM (
             SELECT t.id, t.mandal_id, t.receipt_number
             FROM public.transactions t
             CROSS JOIN LATERAL (
               SELECT COALESCE(NULLIF(ltrim(substring(t.receipt_number FROM '^REC-([0-9]+)$'), '0'), ''), '0') AS trimmed_digits
             ) norm
             WHERE t.receipt_number ~ '^REC-[0-9]+$'
               AND (
                 length(norm.trimmed_digits) > 19
                 OR (length(norm.trimmed_digits) = 19 AND norm.trimmed_digits > '9223372036854775806')
               )
             ORDER BY t.created_at ASC, t.id ASC
             LIMIT 5
           ) s
         ), '')
  INTO v_overflow_receipt_count, v_overflow_receipt_sample
  FROM public.transactions t
  CROSS JOIN LATERAL (
    SELECT COALESCE(NULLIF(ltrim(substring(t.receipt_number FROM '^REC-([0-9]+)$'), '0'), ''), '0') AS trimmed_digits
  ) norm
  WHERE t.receipt_number ~ '^REC-[0-9]+$'
    AND (
      length(norm.trimmed_digits) > 19
      OR (length(norm.trimmed_digits) = 19 AND norm.trimmed_digits > '9223372036854775806')
    );

  IF v_overflow_receipt_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % transaction(s) have REC-<digits> receipt_number exceeding PostgreSQL bigint counter capacity (max 9223372036854775806 so max_num + 1 fits in bigint). Sample: %',
      v_overflow_receipt_count, v_overflow_receipt_sample;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
    JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
    WHERE ns.nspname = 'public'
      AND i.indrelid = to_regclass('public.transactions')
      AND idx_cls.relname = 'uq_transactions_mandal_receipt_number'
      AND i.indisvalid = true
  ) THEN
    SELECT count(*)
    INTO v_blank_receipt_count
    FROM public.transactions
    WHERE receipt_number IS NOT NULL AND length(btrim(receipt_number)) = 0;

    IF v_blank_receipt_count > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % transaction(s) have empty/whitespace receipt_number instead of NULL. Normalize empty strings to NULL before adding uq_transactions_mandal_receipt_number.',
        v_blank_receipt_count;
    END IF;

    SELECT count(*),
           COALESCE((
             SELECT string_agg(format('(mandal=%s, receipt=%L, count=%s)', s.mandal_id, s.receipt_number, s.cnt), '; ')
             FROM (
               SELECT mandal_id, receipt_number, count(*) AS cnt
               FROM public.transactions
               WHERE receipt_number IS NOT NULL
               GROUP BY mandal_id, receipt_number
               HAVING count(*) > 1
               ORDER BY mandal_id, receipt_number
               LIMIT 5
             ) s
           ), '')
    INTO v_dup_receipt_groups, v_dup_receipt_sample
    FROM (
      SELECT mandal_id, receipt_number
      FROM public.transactions
      WHERE receipt_number IS NOT NULL
      GROUP BY mandal_id, receipt_number
      HAVING count(*) > 1
    ) all_dup_rcpts;

    IF v_dup_receipt_groups > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % duplicate (mandal_id, receipt_number) group(s) detected before adding uq_transactions_mandal_receipt_number. Reconcile duplicate receipt numbers manually before migrating. Sample: %',
        v_dup_receipt_groups, v_dup_receipt_sample;
    END IF;
  END IF;

  -- 2.3 Preflight check for duplicate active pending invitations before uq_mandal_invitations_active_email
  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
    JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
    WHERE ns.nspname = 'public'
      AND i.indrelid = to_regclass('public.mandal_invitations')
      AND idx_cls.relname = 'uq_mandal_invitations_active_email'
      AND i.indisvalid = true
  ) THEN
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'mandal_invitations'
        AND column_name = 'revoked_at'
    ) INTO v_has_revoked_at;

    IF v_has_revoked_at THEN
      SELECT count(*),
             COALESCE((
               SELECT string_agg(format('(mandal=%s, email=%L, count=%s)', s.mandal_id, s.email_norm, s.cnt), '; ')
               FROM (
                 SELECT mandal_id, lower(email::text) AS email_norm, count(*) AS cnt
                 FROM public.mandal_invitations
                 WHERE used = false AND revoked_at IS NULL
                 GROUP BY mandal_id, lower(email::text)
                 HAVING count(*) > 1
                 ORDER BY mandal_id, lower(email::text)
                 LIMIT 5
               ) s
             ), '')
      INTO v_dup_invite_groups, v_dup_invite_sample
      FROM (
        SELECT mandal_id, lower(email::text) AS email_norm
        FROM public.mandal_invitations
        WHERE used = false AND revoked_at IS NULL
        GROUP BY mandal_id, lower(email::text)
        HAVING count(*) > 1
      ) all_dup_invs;
    ELSE
      SELECT count(*),
             COALESCE((
               SELECT string_agg(format('(mandal=%s, email=%L, count=%s)', s.mandal_id, s.email_norm, s.cnt), '; ')
               FROM (
                 SELECT mandal_id, lower(email::text) AS email_norm, count(*) AS cnt
                 FROM public.mandal_invitations
                 WHERE used = false
                 GROUP BY mandal_id, lower(email::text)
                 HAVING count(*) > 1
                 ORDER BY mandal_id, lower(email::text)
                 LIMIT 5
               ) s
             ), '')
      INTO v_dup_invite_groups, v_dup_invite_sample
      FROM (
        SELECT mandal_id, lower(email::text) AS email_norm
        FROM public.mandal_invitations
        WHERE used = false
        GROUP BY mandal_id, lower(email::text)
        HAVING count(*) > 1
      ) all_dup_invs;
    END IF;

    IF v_dup_invite_groups > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % duplicate active invitation (mandal_id, email) group(s) detected. Clean up duplicate pending invitations before migrating. Sample: %',
        v_dup_invite_groups, v_dup_invite_sample;
    END IF;
  END IF;

  -- 2.3b Preflight check for duplicate mandal_invitations.token_hash (compatibility with Migration 07)
  --      Never modifies or deletes historical invitation rows.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_class tbl ON tbl.oid = i.indrelid
    JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
    WHERE ns.nspname = 'public'
      AND tbl.relname = 'mandal_invitations'
      AND i.indisunique = true
      AND i.indisvalid = true
      AND i.indpred IS NULL
      AND i.indexprs IS NULL
      AND i.indnatts = 1::smallint
      AND i.indnkeyatts = 1::smallint
      AND (
        SELECT array_agg(a.attname ORDER BY u.ord)
        FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = u.attnum
        WHERE u.ord <= i.indnkeyatts
      ) = ARRAY['token_hash']::name[]
  ) THEN
    SELECT count(*),
           COALESCE((
             SELECT string_agg(format('(token_hash_prefix=%s..., count=%s)', left(d.token_hash, 12), d.cnt), '; ')
             FROM (
               SELECT token_hash, count(*) AS cnt
               FROM public.mandal_invitations
               GROUP BY token_hash
               HAVING count(*) > 1
               ORDER BY count(*) DESC, token_hash ASC
               LIMIT 5
             ) d
           ), '')
    INTO v_dup_token_groups, v_dup_token_sample
    FROM (
      SELECT token_hash
      FROM public.mandal_invitations
      GROUP BY token_hash
      HAVING count(*) > 1
    ) all_dup_tokens;

    IF v_dup_token_groups > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % duplicate token_hash group(s) detected in public.mandal_invitations (incompatible with Migration 07 uniqueness). Reconcile duplicates manually without auto-deleting historical invitations. Sample: %',
        v_dup_token_groups, v_dup_token_sample;
    END IF;
  END IF;

  -- 2.4 Non-blocking diagnostic notices for NOT VALID constraints & legacy reconciliation,
  --     plus blocking validation for invalid non-NULL tx_type values.
  SELECT count(*) INTO v_cross_mandal_prog_count
  FROM public.transactions t
  LEFT JOIN public.programs p ON p.id = t.program_id
  WHERE t.program_id IS NOT NULL AND (p.id IS NULL OR p.mandal_id <> t.mandal_id);

  IF v_cross_mandal_prog_count > 0 THEN
    RAISE NOTICE 'Preflight diagnostic: % transaction(s) reference a missing or cross-Mandal program_id. Fix before validating fk_transactions_mandal_program.',
      v_cross_mandal_prog_count;
  END IF;

  SELECT count(*) INTO v_blank_cancel_reason_count
  FROM public.transactions
  WHERE cancelled = true AND (cancel_reason IS NULL OR length(btrim(cancel_reason)) = 0);

  IF v_blank_cancel_reason_count > 0 THEN
    RAISE NOTICE 'Preflight diagnostic: % cancelled transaction(s) have empty cancel_reason. Populate reasons before validating chk_transactions_cancel_reason.',
      v_blank_cancel_reason_count;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'tx_type'
  ) INTO v_has_tx_type;

  IF v_has_tx_type THEN
    SELECT count(*),
           COALESCE((
             SELECT string_agg(format('(id=%s, mandal=%s, tx_type=%L)', s.id, s.mandal_id, s.tx_type), '; ')
             FROM (
               SELECT id, mandal_id, tx_type
               FROM public.transactions
               WHERE tx_type IS NOT NULL AND tx_type NOT IN ('INCOME', 'EXPENSE')
               ORDER BY created_at ASC, id ASC
               LIMIT 5
             ) s
           ), '')
    INTO v_invalid_tx_type_count, v_invalid_tx_type_sample
    FROM public.transactions
    WHERE tx_type IS NOT NULL AND tx_type NOT IN ('INCOME', 'EXPENSE');

    IF v_invalid_tx_type_count > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % transaction(s) have invalid non-NULL tx_type values (expected INCOME or EXPENSE). Reconcile manually before adding chk_transactions_tx_type. Sample: %',
        v_invalid_tx_type_count, v_invalid_tx_type_sample;
    END IF;

    SELECT count(*) INTO v_legacy_unclassified_count
    FROM public.transactions
    WHERE tx_type IS NULL;

    IF v_legacy_unclassified_count > 0 THEN
      RAISE NOTICE 'Preflight diagnostic: % legacy transaction(s) have tx_type IS NULL and require manual admin reconciliation via classify_legacy_transaction().',
        v_legacy_unclassified_count;
    END IF;
  END IF;

  -- 2.5 Preflight catalog and semantic verification for pre-existing constraints/indexes sharing expected Migration 05 names
  --     Prevents IF NOT EXISTS guards from silently accepting an unrelated, invalid, or semantically different prior definition.

  -- Constraint 1: public.mandals.chk_mandals_max_authorized_members
  SELECT c.oid, c.contype, c.convalidated,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_validated, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.mandals')
    AND c.conname = 'chk_mandals_max_authorized_members';
  IF v_con_oid IS NOT NULL THEN
    v_expr := substring(v_con_def FROM '^CHECK \((.*)\)$');
    IF v_con_type <> 'c'
       OR v_con_validated IS DISTINCT FROM true
       OR v_con_cols IS DISTINCT FROM ARRAY['max_authorized_members']::name[]
       OR v_expr IS NULL
       OR v_expr ~ '(--|/\*|;)'
       OR v_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint chk_mandals_max_authorized_members on public.mandals has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
    v_skel := regexp_replace(regexp_replace(regexp_replace(v_expr, '''[^'']*''', '''''', 'g'), '::(?:integer|bigint|smallint|numeric|text)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()\[\],.=<>!A-Za-z0-9_'']+$' THEN
      RAISE EXCEPTION 'Preflight failed: chk_mandals_max_authorized_members contains unsupported operators: %', v_con_def;
    END IF;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(max_authorized_members)', v_expr) INTO v_b1 USING 1;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(max_authorized_members)', v_expr) INTO v_b2 USING 2;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(max_authorized_members)', v_expr) INTO v_b3 USING 3;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(max_authorized_members)', v_expr) INTO v_b4 USING 5;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(max_authorized_members)', v_expr) INTO v_b5 USING 6;
    IF v_b1 IS DISTINCT FROM false OR v_b2 IS DISTINCT FROM true OR v_b3 IS DISTINCT FROM true OR v_b4 IS DISTINCT FROM true OR v_b5 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: chk_mandals_max_authorized_members failed semantic verification (expected exact range 2..5): %', v_con_def;
    END IF;
  END IF;

  -- Constraint 2: public.programs.uq_programs_mandal_id_id
  SELECT c.oid, c.contype, c.convalidated, c.condeferrable, c.conindid,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_validated, v_con_deferrable, v_con_indid, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.programs')
    AND c.conname = 'uq_programs_mandal_id_id';
  IF v_con_oid IS NOT NULL THEN
    SELECT i.indisvalid, i.indisready, i.indnatts, i.indnkeyatts, (i.indexprs IS NOT NULL), pg_get_expr(i.indpred, i.indrelid)
    INTO v_idx_valid, v_idx_ready, v_idx_natts, v_idx_nkeyatts, v_idx_has_exprs, v_idx_pred
    FROM pg_index i
    WHERE i.indexrelid = v_con_indid;
    IF v_con_type <> 'u'
       OR v_con_validated IS DISTINCT FROM true
       OR v_con_deferrable IS DISTINCT FROM false
       OR v_con_cols IS DISTINCT FROM ARRAY['mandal_id', 'id']::name[]
       OR v_idx_valid IS DISTINCT FROM true
       OR v_idx_ready IS DISTINCT FROM true
       OR v_idx_natts IS DISTINCT FROM 2::smallint
       OR v_idx_nkeyatts IS DISTINCT FROM 2::smallint
       OR v_idx_has_exprs IS DISTINCT FROM false
       OR v_idx_pred IS NOT NULL THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint uq_programs_mandal_id_id on public.programs has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_programs_mandal_id_id'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: standalone index named uq_programs_mandal_id_id already exists without backing UNIQUE constraint on public.programs.';
  END IF;

  -- Constraint 3: public.programs.uq_programs_mandal_name_date
  SELECT c.oid, c.contype, c.convalidated, c.condeferrable, c.conindid,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_validated, v_con_deferrable, v_con_indid, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.programs')
    AND c.conname = 'uq_programs_mandal_name_date';
  IF v_con_oid IS NOT NULL THEN
    SELECT i.indisvalid, i.indisready, i.indnatts, i.indnkeyatts, (i.indexprs IS NOT NULL), pg_get_expr(i.indpred, i.indrelid)
    INTO v_idx_valid, v_idx_ready, v_idx_natts, v_idx_nkeyatts, v_idx_has_exprs, v_idx_pred
    FROM pg_index i
    WHERE i.indexrelid = v_con_indid;
    IF v_con_type <> 'u'
       OR v_con_validated IS DISTINCT FROM true
       OR v_con_deferrable IS DISTINCT FROM false
       OR v_con_cols IS DISTINCT FROM ARRAY['mandal_id', 'name', 'date']::name[]
       OR v_idx_valid IS DISTINCT FROM true
       OR v_idx_ready IS DISTINCT FROM true
       OR v_idx_natts IS DISTINCT FROM 3::smallint
       OR v_idx_nkeyatts IS DISTINCT FROM 3::smallint
       OR v_idx_has_exprs IS DISTINCT FROM false
       OR v_idx_pred IS NOT NULL THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint uq_programs_mandal_name_date on public.programs has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_programs_mandal_name_date'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: standalone index named uq_programs_mandal_name_date already exists without backing UNIQUE constraint on public.programs.';
  END IF;

  -- Constraint 4: public.transactions.chk_transactions_tx_type
  SELECT c.oid, c.contype, c.convalidated,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_validated, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_tx_type';
  IF v_con_oid IS NOT NULL THEN
    v_expr := substring(v_con_def FROM '^CHECK \((.*)\)$');
    IF v_con_type <> 'c'
       OR v_con_validated IS DISTINCT FROM true
       OR v_con_cols IS DISTINCT FROM ARRAY['tx_type']::name[]
       OR v_expr IS NULL
       OR v_expr ~ '(--|/\*|;)'
       OR v_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_tx_type on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
    v_skel := regexp_replace(regexp_replace(regexp_replace(v_expr, '''[^'']*''', '''''', 'g'), '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()\[\],=''A-Za-z_]+$' THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_tx_type contains unsupported operators: %', v_con_def;
    END IF;
    SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO v_lits FROM regexp_matches(v_expr, '''([^'']*)''', 'g') AS m;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(tx_type)', v_expr) INTO v_b1 USING 'INCOME';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(tx_type)', v_expr) INTO v_b2 USING 'EXPENSE';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(tx_type)', v_expr) INTO v_b3 USING 'OTHER';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(tx_type)', v_expr) INTO v_b4 USING '';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(tx_type)', v_expr) INTO v_b5 USING 'income';
    IF v_lits IS DISTINCT FROM ARRAY['EXPENSE', 'INCOME']::text[]
       OR v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM true OR v_b3 IS DISTINCT FROM false OR v_b4 IS DISTINCT FROM false OR v_b5 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_tx_type failed semantic verification (expected exact domain INCOME/EXPENSE): %', v_con_def;
    END IF;
  END IF;

  -- Constraint 5: public.transactions.chk_transactions_approval_status
  SELECT c.oid, c.contype, c.convalidated,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_validated, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_approval_status';
  IF v_con_oid IS NOT NULL THEN
    v_expr := substring(v_con_def FROM '^CHECK \((.*)\)$');
    IF v_con_type <> 'c'
       OR v_con_validated IS DISTINCT FROM true
       OR v_con_cols IS DISTINCT FROM ARRAY['approval_status']::name[]
       OR v_expr IS NULL
       OR v_expr ~ '(--|/\*|;)'
       OR v_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_approval_status on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
    v_skel := regexp_replace(regexp_replace(regexp_replace(v_expr, '''[^'']*''', '''''', 'g'), '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()\[\],=''A-Za-z_]+$' THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_approval_status contains unsupported operators: %', v_con_def;
    END IF;
    SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO v_lits FROM regexp_matches(v_expr, '''([^'']*)''', 'g') AS m;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(approval_status)', v_expr) INTO v_b1 USING 'PENDING';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(approval_status)', v_expr) INTO v_b2 USING 'APPROVED';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(approval_status)', v_expr) INTO v_b3 USING 'REJECTED';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(approval_status)', v_expr) INTO v_b4 USING 'WITHDRAWN';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(approval_status)', v_expr) INTO v_b5 USING '';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(approval_status)', v_expr) INTO v_b6 USING 'approved';
    IF v_lits IS DISTINCT FROM ARRAY['APPROVED', 'PENDING', 'REJECTED']::text[]
       OR v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM true OR v_b3 IS DISTINCT FROM true
       OR v_b4 IS DISTINCT FROM false OR v_b5 IS DISTINCT FROM false OR v_b6 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_approval_status failed semantic verification (expected exact domain PENDING/APPROVED/REJECTED): %', v_con_def;
    END IF;
  END IF;

  -- Constraint 6: public.transactions.chk_transactions_income_approved
  SELECT c.oid, c.contype, c.convalidated,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_validated, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_income_approved';
  IF v_con_oid IS NOT NULL THEN
    v_expr := substring(v_con_def FROM '^CHECK \((.*)\)$');
    IF v_con_type <> 'c'
       OR v_con_validated IS DISTINCT FROM true
       OR v_con_cols IS DISTINCT FROM ARRAY['approval_status', 'tx_type']::name[]
       OR v_expr IS NULL
       OR v_expr ~ '(--|/\*|;)'
       OR v_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_income_approved on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
    v_skel := regexp_replace(regexp_replace(regexp_replace(v_expr, '''[^'']*''', '''''', 'g'), '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '[[:space:]]+', ' ', 'g');
    IF v_skel !~ '^[[:space:]()=,''A-Za-z_<>!]+ THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_income_approved contains unsupported operators: %', v_con_def;
    END IF;
    SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO v_lits FROM regexp_matches(v_expr, '''([^'']*)''', 'g') AS m;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b1 USING 'INCOME', 'APPROVED';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b2 USING 'INCOME', 'PENDING';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b3 USING 'INCOME', 'REJECTED';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b4 USING 'EXPENSE', 'PENDING';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b5 USING NULL::text, 'PENDING';
    IF v_lits IS DISTINCT FROM ARRAY['APPROVED', 'INCOME']::text[]
       OR v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM false OR v_b3 IS DISTINCT FROM false
       OR v_b4 IS DISTINCT FROM true OR v_b5 IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_income_approved failed semantic verification: %', v_con_def;
    END IF;
  END IF;

   THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_income_approved contains unsupported operators: %', v_con_def;
    END IF;
    SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO v_lits FROM regexp_matches(v_expr, '''([^'']*)''', 'g') AS m;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b1 USING 'INCOME', 'APPROVED';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b2 USING 'INCOME', 'PENDING';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b3 USING 'INCOME', 'REJECTED';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b4 USING 'EXPENSE', 'PENDING';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, approval_status)', v_expr) INTO v_b5 USING NULL::text, 'PENDING';
    IF v_lits IS DISTINCT FROM ARRAY['APPROVED', 'INCOME']::text[]
       OR v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM false OR v_b3 IS DISTINCT FROM false
       OR v_b4 IS DISTINCT FROM true OR v_b5 IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_income_approved failed semantic verification: %', v_con_def;
    END IF;
  END IF;

  -- Constraint 7: public.transactions.chk_transactions_expense_no_receipt
  SELECT c.oid, c.contype, c.convalidated,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_validated, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_expense_no_receipt';
  IF v_con_oid IS NOT NULL THEN
    v_expr := substring(v_con_def FROM '^CHECK \((.*)\)$');
    IF v_con_type <> 'c'
       OR v_con_validated IS DISTINCT FROM true
       OR v_con_cols IS DISTINCT FROM ARRAY['receipt_number', 'tx_type']::name[]
       OR v_expr IS NULL
       OR v_expr ~ '(--|/\*|;)'
       OR v_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_expense_no_receipt on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
    v_skel := regexp_replace(regexp_replace(regexp_replace(v_expr, '''[^'']*''', '''''', 'g'), '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()=,''A-Za-z_<>!]+$' THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_expense_no_receipt contains unsupported operators: %', v_con_def;
    END IF;
    SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO v_lits FROM regexp_matches(v_expr, '''([^'']*)''', 'g') AS m;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, receipt_number)', v_expr) INTO v_b1 USING 'EXPENSE', NULL::text;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, receipt_number)', v_expr) INTO v_b2 USING 'EXPENSE', 'REC-0001';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, receipt_number)', v_expr) INTO v_b3 USING 'INCOME', 'REC-0001';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::text, $2::text)) AS _p(tx_type, receipt_number)', v_expr) INTO v_b4 USING NULL::text, 'REC-0001';
    IF v_lits IS DISTINCT FROM ARRAY['EXPENSE']::text[]
       OR v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM false OR v_b3 IS DISTINCT FROM true OR v_b4 IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_expense_no_receipt failed semantic verification: %', v_con_def;
    END IF;
  END IF;

  -- Constraint 8: public.transactions.chk_transactions_cancel_reason (may be NOT VALID pending legacy remediation)
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_cancel_reason';
  IF v_con_oid IS NOT NULL THEN
    v_expr := substring(v_con_def FROM '^CHECK \((.*)\)(?:\s+NOT\s+VALID)?$');
    IF v_con_type <> 'c'
       OR v_con_cols IS DISTINCT FROM ARRAY['cancel_reason', 'cancelled']::name[]
       OR v_expr IS NULL
       OR v_expr ~ '(--|/\*|;)'
       OR v_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_cancel_reason on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
    v_skel := regexp_replace(regexp_replace(regexp_replace(v_expr, '''[^'']*''', '''''', 'g'), '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()=<>!A-Za-z0-9_'']+$' THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_cancel_reason contains unsupported operators: %', v_con_def;
    END IF;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::boolean, $2::text)) AS _p(cancelled, cancel_reason)', v_expr) INTO v_b1 USING false, NULL::text;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::boolean, $2::text)) AS _p(cancelled, cancel_reason)', v_expr) INTO v_b2 USING true, 'Duplicate entry';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::boolean, $2::text)) AS _p(cancelled, cancel_reason)', v_expr) INTO v_b3 USING true, NULL::text;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::boolean, $2::text)) AS _p(cancelled, cancel_reason)', v_expr) INTO v_b4 USING true, '';
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::boolean, $2::text)) AS _p(cancelled, cancel_reason)', v_expr) INTO v_b5 USING true, '   ';
    IF v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM true OR v_b3 IS DISTINCT FROM false OR v_b4 IS DISTINCT FROM false OR v_b5 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: chk_transactions_cancel_reason failed semantic verification: %', v_con_def;
    END IF;
  END IF;

  -- Constraint 9: public.transactions.fk_transactions_mandal_program
  SELECT c.oid, c.contype, c.condeferrable, c.confrelid, c.confdeltype,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum),
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.confkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = u.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_deferrable, v_con_frel, v_con_fdel, v_con_cols, v_con_fcols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'fk_transactions_mandal_program';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'f'
    OR v_con_deferrable IS DISTINCT FROM false
    OR v_con_frel IS DISTINCT FROM to_regclass('public.programs')
    OR v_con_fdel <> 'r'
    OR v_con_cols IS DISTINCT FROM ARRAY['mandal_id', 'program_id']::name[]
    OR v_con_fcols IS DISTINCT FROM ARRAY['mandal_id', 'id']::name[]
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint fk_transactions_mandal_program on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Constraint 10: public.monthly_archives.chk_monthly_archives_tx_count
  SELECT c.oid, c.contype, c.convalidated,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_validated, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.monthly_archives')
    AND c.conname = 'chk_monthly_archives_tx_count';
  IF v_con_oid IS NOT NULL THEN
    v_expr := substring(v_con_def FROM '^CHECK \((.*)\)$');
    IF v_con_type <> 'c'
       OR v_con_validated IS DISTINCT FROM true
       OR v_con_cols IS DISTINCT FROM ARRAY['transaction_count']::name[]
       OR v_expr IS NULL
       OR v_expr ~ '(--|/\*|;)'
       OR v_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing constraint chk_monthly_archives_tx_count on public.monthly_archives has unexpected definition (%): %', v_con_type, v_con_def;
    END IF;
    v_skel := regexp_replace(regexp_replace(regexp_replace(v_expr, '''[^'']*''', '''''', 'g'), '::(?:integer|bigint|smallint|numeric|text)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()=<>!A-Za-z0-9_'']+$' THEN
      RAISE EXCEPTION 'Preflight failed: chk_monthly_archives_tx_count contains unsupported operators: %', v_con_def;
    END IF;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(transaction_count)', v_expr) INTO v_b1 USING NULL::integer;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(transaction_count)', v_expr) INTO v_b2 USING 0;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(transaction_count)', v_expr) INTO v_b3 USING 5;
    EXECUTE format('SELECT (%s) FROM (VALUES ($1::integer)) AS _p(transaction_count)', v_expr) INTO v_b4 USING -1;
    IF v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM true OR v_b3 IS DISTINCT FROM true OR v_b4 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: chk_monthly_archives_tx_count failed semantic verification (expected NULL or >= 0): %', v_con_def;
    END IF;
  END IF;

  -- Index 1: idx_mandal_members_active_lookup
  SELECT i.indexrelid, i.indrelid, i.indisunique, i.indisvalid, i.indisready,
         i.indnatts, i.indnkeyatts, (i.indexprs IS NOT NULL),
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum
          WHERE u.ord <= i.indnkeyatts),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_valid, v_idx_ready,
       v_idx_natts, v_idx_nkeyatts, v_idx_has_exprs, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'idx_mandal_members_active_lookup';
  IF v_idx_oid IS NOT NULL THEN
    IF v_tbl_oid IS DISTINCT FROM to_regclass('public.mandal_members')
       OR v_idx_unique IS DISTINCT FROM false
       OR v_idx_valid IS DISTINCT FROM true
       OR v_idx_ready IS DISTINCT FROM true
       OR v_idx_natts IS DISTINCT FROM 2::smallint
       OR v_idx_nkeyatts IS DISTINCT FROM 2::smallint
       OR v_idx_has_exprs IS DISTINCT FROM false
       OR v_idx_cols IS DISTINCT FROM ARRAY['user_id', 'mandal_id']::name[]
       OR v_idx_pred IS NULL
       OR v_idx_pred ~ '(--|/\*|;)'
       OR v_idx_pred ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing index idx_mandal_members_active_lookup has unexpected definition: %', pg_get_indexdef(v_idx_oid);
    END IF;
    v_skel := regexp_replace(regexp_replace(v_idx_pred, '::(?:boolean|text)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()=<>!A-Za-z_]+$' THEN
      RAISE EXCEPTION 'Preflight failed: index predicate on idx_mandal_members_active_lookup contains unsupported operators: %', v_idx_pred;
    END IF;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::boolean)) AS _p(is_active)', v_idx_pred) INTO v_b1 USING true;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::boolean)) AS _p(is_active)', v_idx_pred) INTO v_b2 USING false;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::boolean)) AS _p(is_active)', v_idx_pred) INTO v_b3 USING NULL::boolean;
    IF v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM false OR v_b3 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: index idx_mandal_members_active_lookup predicate failed semantic verification: %', v_idx_pred;
    END IF;
  END IF;

  -- Index 2: uq_transactions_mandal_receipt_number
  SELECT i.indexrelid, i.indrelid, i.indisunique, i.indisvalid, i.indisready,
         i.indnatts, i.indnkeyatts, (i.indexprs IS NOT NULL),
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum
          WHERE u.ord <= i.indnkeyatts),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_valid, v_idx_ready,
       v_idx_natts, v_idx_nkeyatts, v_idx_has_exprs, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'uq_transactions_mandal_receipt_number';
  IF v_idx_oid IS NOT NULL THEN
    IF v_tbl_oid IS DISTINCT FROM to_regclass('public.transactions')
       OR v_idx_unique IS DISTINCT FROM true
       OR v_idx_valid IS DISTINCT FROM true
       OR v_idx_ready IS DISTINCT FROM true
       OR v_idx_natts IS DISTINCT FROM 2::smallint
       OR v_idx_nkeyatts IS DISTINCT FROM 2::smallint
       OR v_idx_has_exprs IS DISTINCT FROM false
       OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'receipt_number']::name[]
       OR v_idx_pred IS NULL
       OR v_idx_pred ~ '(--|/\*|;)'
       OR v_idx_pred ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing index uq_transactions_mandal_receipt_number has unexpected definition: %', pg_get_indexdef(v_idx_oid);
    END IF;
    v_skel := regexp_replace(regexp_replace(v_idx_pred, '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()=<>!A-Za-z_]+$' THEN
      RAISE EXCEPTION 'Preflight failed: index predicate on uq_transactions_mandal_receipt_number contains unsupported operators: %', v_idx_pred;
    END IF;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::text)) AS _p(receipt_number)', v_idx_pred) INTO v_b1 USING 'REC-0001';
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::text)) AS _p(receipt_number)', v_idx_pred) INTO v_b2 USING NULL::text;
    IF v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: index uq_transactions_mandal_receipt_number predicate failed semantic verification: %', v_idx_pred;
    END IF;
  END IF;

  -- Index 3: idx_transactions_mandal_type_status
  SELECT i.indexrelid, i.indrelid, i.indisunique, i.indisvalid, i.indisready,
         i.indnatts, i.indnkeyatts, (i.indexprs IS NOT NULL),
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum
          WHERE u.ord <= i.indnkeyatts),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_valid, v_idx_ready,
       v_idx_natts, v_idx_nkeyatts, v_idx_has_exprs, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'idx_transactions_mandal_type_status';
  IF v_idx_oid IS NOT NULL AND (
    v_tbl_oid IS DISTINCT FROM to_regclass('public.transactions')
    OR v_idx_unique IS DISTINCT FROM false
    OR v_idx_valid IS DISTINCT FROM true
    OR v_idx_ready IS DISTINCT FROM true
    OR v_idx_natts IS DISTINCT FROM 4::smallint
    OR v_idx_nkeyatts IS DISTINCT FROM 4::smallint
    OR v_idx_has_exprs IS DISTINCT FROM false
    OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'tx_type', 'approval_status', 'cancelled']::name[]
    OR v_idx_pred IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing index idx_transactions_mandal_type_status has unexpected definition: %', pg_get_indexdef(v_idx_oid);
  END IF;

  -- Index 4: idx_transactions_unclassified_legacy
  SELECT i.indexrelid, i.indrelid, i.indisunique, i.indisvalid, i.indisready,
         i.indnatts, i.indnkeyatts, (i.indexprs IS NOT NULL),
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum
          WHERE u.ord <= i.indnkeyatts),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_valid, v_idx_ready,
       v_idx_natts, v_idx_nkeyatts, v_idx_has_exprs, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'idx_transactions_unclassified_legacy';
  IF v_idx_oid IS NOT NULL THEN
    IF v_tbl_oid IS DISTINCT FROM to_regclass('public.transactions')
       OR v_idx_unique IS DISTINCT FROM false
       OR v_idx_valid IS DISTINCT FROM true
       OR v_idx_ready IS DISTINCT FROM true
       OR v_idx_natts IS DISTINCT FROM 3::smallint
       OR v_idx_nkeyatts IS DISTINCT FROM 3::smallint
       OR v_idx_has_exprs IS DISTINCT FROM false
       OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'date', 'created_at']::name[]
       OR v_idx_pred IS NULL
       OR v_idx_pred ~ '(--|/\*|;)'
       OR v_idx_pred ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing index idx_transactions_unclassified_legacy has unexpected definition: %', pg_get_indexdef(v_idx_oid);
    END IF;
    v_skel := regexp_replace(regexp_replace(v_idx_pred, '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()=<>!A-Za-z_]+$' THEN
      RAISE EXCEPTION 'Preflight failed: index predicate on idx_transactions_unclassified_legacy contains unsupported operators: %', v_idx_pred;
    END IF;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::text)) AS _p(tx_type)', v_idx_pred) INTO v_b1 USING NULL::text;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::text)) AS _p(tx_type)', v_idx_pred) INTO v_b2 USING 'INCOME';
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::text)) AS _p(tx_type)', v_idx_pred) INTO v_b3 USING 'EXPENSE';
    IF v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM false OR v_b3 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: index idx_transactions_unclassified_legacy predicate failed semantic verification: %', v_idx_pred;
    END IF;
  END IF;

  -- Index 5: uq_mandal_invitations_active_email
  SELECT i.indexrelid, i.indrelid, i.indisunique, i.indisvalid, i.indisready,
         i.indnatts, i.indnkeyatts, (i.indexprs IS NOT NULL),
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum
          WHERE u.ord <= i.indnkeyatts),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_valid, v_idx_ready,
       v_idx_natts, v_idx_nkeyatts, v_idx_has_exprs, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'uq_mandal_invitations_active_email';
  IF v_idx_oid IS NOT NULL THEN
    IF v_tbl_oid IS DISTINCT FROM to_regclass('public.mandal_invitations')
       OR v_idx_unique IS DISTINCT FROM true
       OR v_idx_valid IS DISTINCT FROM true
       OR v_idx_ready IS DISTINCT FROM true
       OR v_idx_natts IS DISTINCT FROM 2::smallint
       OR v_idx_nkeyatts IS DISTINCT FROM 2::smallint
       OR v_idx_has_exprs IS DISTINCT FROM false
       OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'email']::name[]
       OR v_idx_pred IS NULL
       OR v_idx_pred ~ '(--|/\*|;)'
       OR v_idx_pred ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Preflight failed: existing index uq_mandal_invitations_active_email has unexpected definition: %', pg_get_indexdef(v_idx_oid);
    END IF;
    v_skel := regexp_replace(regexp_replace(v_idx_pred, '::(?:boolean|timestamptz|timestamp with time zone|text)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s()=<>!A-Za-z_]+$' THEN
      RAISE EXCEPTION 'Preflight failed: index predicate on uq_mandal_invitations_active_email contains unsupported operators: %', v_idx_pred;
    END IF;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::boolean, $2::timestamptz)) AS _p(used, revoked_at)', v_idx_pred) INTO v_b1 USING false, NULL::timestamptz;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::boolean, $2::timestamptz)) AS _p(used, revoked_at)', v_idx_pred) INTO v_b2 USING true, NULL::timestamptz;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::boolean, $2::timestamptz)) AS _p(used, revoked_at)', v_idx_pred) INTO v_b3 USING false, '2026-01-01T00:00:00Z'::timestamptz;
    EXECUTE format('SELECT COALESCE((%s), false) FROM (VALUES ($1::boolean, $2::timestamptz)) AS _p(used, revoked_at)', v_idx_pred) INTO v_b4 USING NULL::boolean, NULL::timestamptz;
    IF v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM false OR v_b3 IS DISTINCT FROM false OR v_b4 IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Preflight failed: index uq_mandal_invitations_active_email predicate failed semantic verification: %', v_idx_pred;
    END IF;
  END IF;

  -- Index 6: idx_mandal_directory_members_mandal (only if table exists or index exists)
  SELECT i.indexrelid, i.indrelid, i.indisunique, i.indisvalid, i.indisready,
         i.indnatts, i.indnkeyatts, (i.indexprs IS NOT NULL),
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum
          WHERE u.ord <= i.indnkeyatts),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_valid, v_idx_ready,
       v_idx_natts, v_idx_nkeyatts, v_idx_has_exprs, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'idx_mandal_directory_members_mandal';
  IF v_idx_oid IS NOT NULL AND (
    v_tbl_oid IS DISTINCT FROM to_regclass('public.mandal_directory_members')
    OR v_idx_unique IS DISTINCT FROM false
    OR v_idx_valid IS DISTINCT FROM true
    OR v_idx_ready IS DISTINCT FROM true
    OR v_idx_natts IS DISTINCT FROM 3::smallint
    OR v_idx_nkeyatts IS DISTINCT FROM 3::smallint
    OR v_idx_has_exprs IS DISTINCT FROM false
    OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'active', 'name']::name[]
    OR v_idx_pred IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing index idx_mandal_directory_members_mandal has unexpected definition: %', pg_get_indexdef(v_idx_oid);
  END IF;
END $$;

-- ============================================================================
-- 3. MANDALS METADATA & AUTHORIZED MEMBER CAPACITY (2-5 AUTHORIZED USERS)
-- ============================================================================
ALTER TABLE public.mandals
  ADD COLUMN IF NOT EXISTS registration_number text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS max_authorized_members integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS bootstrap_completed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_mandals_max_authorized_members'
      AND conrelid = 'public.mandals'::regclass
  ) THEN
    ALTER TABLE public.mandals
      ADD CONSTRAINT chk_mandals_max_authorized_members
      CHECK (max_authorized_members BETWEEN 2 AND 5);
  END IF;
END $$;

-- ============================================================================
-- 4. MANDAL MEMBERS LIFECYCLE SUPPORT (SOFT DEACTIVATION WITHOUT HISTORY LOSS)
-- ============================================================================
ALTER TABLE public.mandal_members
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deactivation_reason text;

CREATE INDEX IF NOT EXISTS idx_mandal_members_active_lookup
  ON public.mandal_members (user_id, mandal_id)
  WHERE is_active = true;

-- ============================================================================
-- 5. PROGRAMS UNIQUENESS & SAME-MANDAL COMPOSITE KEY
-- ============================================================================
ALTER TABLE public.programs
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_programs_mandal_id_id'
      AND conrelid = 'public.programs'::regclass
  ) THEN
    ALTER TABLE public.programs
      ADD CONSTRAINT uq_programs_mandal_id_id UNIQUE (mandal_id, id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_programs_mandal_name_date'
      AND conrelid = 'public.programs'::regclass
  ) THEN
    ALTER TABLE public.programs
      ADD CONSTRAINT uq_programs_mandal_name_date UNIQUE (mandal_id, name, date);
  END IF;
END $$;

-- ============================================================================
-- 6. TRANSACTIONS ALIGNMENT & LEGACY CLASSIFICATION TRACKING (NO GUESSING)
-- ============================================================================
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS tx_type text,
  ADD COLUMN IF NOT EXISTS payer text,
  ADD COLUMN IF NOT EXISTS reference_number text,
  ADD COLUMN IF NOT EXISTS vendor text,
  ADD COLUMN IF NOT EXISTS voucher_number text,
  ADD COLUMN IF NOT EXISTS document_ref text,
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS approval_notes text,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS legacy_classified_at timestamptz,
  ADD COLUMN IF NOT EXISTS legacy_classified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_tx_type'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_tx_type CHECK (tx_type IN ('INCOME', 'EXPENSE'));
  END IF;

  -- Lock tx_type NOT NULL only when zero unclassified historical rows exist;
  -- never guess historical INCOME/EXPENSE classifications automatically.
  IF NOT EXISTS (SELECT 1 FROM public.transactions WHERE tx_type IS NULL) THEN
    ALTER TABLE public.transactions ALTER COLUMN tx_type SET NOT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_approval_status'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_approval_status
      CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_income_approved'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_income_approved
      CHECK (tx_type IS DISTINCT FROM 'INCOME' OR approval_status = 'APPROVED');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_expense_no_receipt'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_expense_no_receipt
      CHECK (tx_type IS DISTINCT FROM 'EXPENSE' OR receipt_number IS NULL);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_cancel_reason'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_cancel_reason
      CHECK (NOT cancelled OR (cancel_reason IS NOT NULL AND length(btrim(cancel_reason)) > 0)) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_transactions_mandal_program'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT fk_transactions_mandal_program
      FOREIGN KEY (mandal_id, program_id)
      REFERENCES public.programs (mandal_id, id)
      ON DELETE RESTRICT NOT VALID;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_mandal_receipt_number
  ON public.transactions (mandal_id, receipt_number)
  WHERE receipt_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_mandal_type_status
  ON public.transactions (mandal_id, tx_type, approval_status, cancelled);

CREATE INDEX IF NOT EXISTS idx_transactions_unclassified_legacy
  ON public.transactions (mandal_id, date, created_at)
  WHERE tx_type IS NULL;

-- Synchronize receipt_counters upward if legacy transactions already contain REC-<digits>
-- higher than receipt_counters.next_counter (never moves counters backward).
-- Section 2.2 preflight guarantees no suffix exceeds 9223372036854775806 before + 1.
DO $$
DECLARE
  v_rec record;
BEGIN
  FOR v_rec IN
    SELECT t.mandal_id,
           max((substring(t.receipt_number FROM '^REC-([0-9]+)$'))::bigint) AS max_num
    FROM public.transactions t
    CROSS JOIN LATERAL (
      SELECT COALESCE(NULLIF(ltrim(substring(t.receipt_number FROM '^REC-([0-9]+)$'), '0'), ''), '0') AS trimmed_digits
    ) norm
    WHERE t.receipt_number ~ '^REC-[0-9]+$'
      AND (
        length(norm.trimmed_digits) < 19
        OR (length(norm.trimmed_digits) = 19 AND norm.trimmed_digits <= '9223372036854775806')
      )
    GROUP BY t.mandal_id
  LOOP
    INSERT INTO public.receipt_counters (mandal_id, next_counter)
    VALUES (v_rec.mandal_id, v_rec.max_num + 1)
    ON CONFLICT (mandal_id)
    DO UPDATE SET next_counter = GREATEST(public.receipt_counters.next_counter, EXCLUDED.next_counter);
  END LOOP;
END $$;

-- ============================================================================
-- 7. INVITATIONS METADATA & DYNAMIC UNIQUE CONSTRAINT REPLACEMENT
-- ============================================================================
ALTER TABLE public.mandal_invitations
  ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS used_at timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Strictly identify and drop ONLY the exact non-deferrable, non-partial, non-expression,
-- zero-INCLUDE UNIQUE (mandal_id, email) constraint or standalone index from 01_initial_schema.sql.
-- Fail closed if any reordered, partial, expression, INCLUDE-column, or deferrable variant exists.
DO $$
DECLARE
  v_con record;
  v_idx record;
BEGIN
  FOR v_con IN
    SELECT c.conname,
           c.condeferrable,
           pg_get_constraintdef(c.oid) AS condef,
           i.indnatts,
           i.indnkeyatts,
           (i.indexprs IS NOT NULL) AS has_exprs,
           pg_get_expr(i.indpred, i.indrelid) AS indpred,
           (SELECT array_agg(a.attname ORDER BY u.ord)
            FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = u.attnum) AS ordered_cols
    FROM pg_constraint c
    JOIN pg_class tbl ON tbl.oid = c.conrelid
    JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
    LEFT JOIN pg_index i ON i.indexrelid = c.conindid
    WHERE ns.nspname = 'public'
      AND tbl.relname = 'mandal_invitations'
      AND c.contype = 'u'
      AND c.conname <> 'uq_mandal_invitations_token_hash'
      AND EXISTS (
        SELECT 1
        FROM unnest(c.conkey) AS ck(attnum)
        JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = ck.attnum
        WHERE a.attname IN ('mandal_id', 'email')
      )
  LOOP
    IF v_con.condeferrable = false
       AND v_con.ordered_cols = ARRAY['mandal_id', 'email']::name[]
       AND v_con.indnatts = 2::smallint
       AND v_con.indnkeyatts = 2::smallint
       AND v_con.has_exprs = false
       AND v_con.indpred IS NULL THEN
      EXECUTE format('ALTER TABLE public.mandal_invitations DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    ELSE
      RAISE EXCEPTION 'Section 7 blocked: unexpected UNIQUE constraint % on public.mandal_invitations involving mandal_id/email (%). Manual inspection required before replacing.',
        v_con.conname, v_con.condef;
    END IF;
  END LOOP;

  FOR v_idx IN
    SELECT idx_cls.relname AS index_name,
           i.indnatts,
           i.indnkeyatts,
           (i.indexprs IS NOT NULL) AS has_exprs,
           pg_get_expr(i.indpred, i.indrelid) AS indpred,
           pg_get_indexdef(i.indexrelid) AS indexdef,
           (SELECT array_agg(a.attname ORDER BY u.ord)
            FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = u.attnum
            WHERE u.ord <= i.indnkeyatts) AS ordered_key_cols
    FROM pg_index i
    JOIN pg_class tbl ON tbl.oid = i.indrelid
    JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
    JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
    LEFT JOIN pg_constraint con ON con.conindid = i.indexrelid
    WHERE ns.nspname = 'public'
      AND tbl.relname = 'mandal_invitations'
      AND i.indisunique = true
      AND i.indisprimary = false
      AND con.oid IS NULL
      AND idx_cls.relname NOT IN ('uq_mandal_invitations_active_email', 'uq_mandal_invitations_token_hash')
      AND (
        EXISTS (
          SELECT 1
          FROM unnest(i.indkey::smallint[]) AS ik(attnum)
          JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = ik.attnum
          WHERE a.attname IN ('mandal_id', 'email')
        )
        OR pg_get_indexdef(i.indexrelid) ~* '\m(mandal_id|email)\M'
      )
  LOOP
    IF v_idx.indpred IS NULL
       AND v_idx.has_exprs = false
       AND v_idx.indnatts = 2::smallint
       AND v_idx.indnkeyatts = 2::smallint
       AND v_idx.ordered_key_cols = ARRAY['mandal_id', 'email']::name[] THEN
      EXECUTE format('DROP INDEX IF EXISTS public.%I', v_idx.index_name);
    ELSE
      RAISE EXCEPTION 'Section 7 blocked: unexpected standalone UNIQUE index % on public.mandal_invitations involving mandal_id/email (%). Manual inspection required before replacing.',
        v_idx.index_name, v_idx.indexdef;
    END IF;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_mandal_invitations_active_email
  ON public.mandal_invitations (mandal_id, email)
  WHERE used = false AND revoked_at IS NULL;

-- ============================================================================
-- 8. DUAL-ADMIN APPROVALS, SETTINGS, DIRECTORY MEMBERS & MONTHLY ARCHIVES
-- ============================================================================
ALTER TABLE public.admin_approvals
  ADD COLUMN IF NOT EXISTS rejection_reason text;

CREATE TABLE IF NOT EXISTS public.mandal_settings (
  mandal_id uuid PRIMARY KEY REFERENCES public.mandals(id) ON DELETE CASCADE,
  mandal_name text NOT NULL DEFAULT 'श्री सुंदरकांड मंडळ',
  registration_number text,
  address text,
  currency_symbol text NOT NULL DEFAULT '₹',
  default_payment_mode text NOT NULL DEFAULT 'CASH' CHECK (default_payment_mode IN ('CASH', 'BANK', 'UPI')),
  default_scope text NOT NULL DEFAULT 'REGULAR' CHECK (default_scope IN ('REGULAR', 'PROGRAM')),
  show_cancelled_in_reports boolean NOT NULL DEFAULT true,
  include_payment_breakdown_in_export boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mandal_directory_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  name text NOT NULL,
  designation text NOT NULL DEFAULT 'सदस्य',
  phone text,
  email citext,
  address text,
  joined_date date,
  active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mandal_directory_members_mandal
  ON public.mandal_directory_members (mandal_id, active, name);

ALTER TABLE public.monthly_archives
  ADD COLUMN IF NOT EXISTS checksum text,
  ADD COLUMN IF NOT EXISTS transaction_count integer,
  ADD COLUMN IF NOT EXISTS archive_version text NOT NULL DEFAULT '1.0.0',
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_monthly_archives_tx_count'
      AND conrelid = 'public.monthly_archives'::regclass
  ) THEN
    ALTER TABLE public.monthly_archives
      ADD CONSTRAINT chk_monthly_archives_tx_count
      CHECK (transaction_count IS NULL OR transaction_count >= 0);
  END IF;
END $$;

-- ============================================================================
-- 9. APPEND-ONLY AUDIT LOG TRIGGER & RLS BASELINE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Audit log records are strictly append-only and cannot be updated or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_log_immutable ON public.admin_audit_log;
CREATE TRIGGER trg_admin_audit_log_immutable
BEFORE UPDATE OR DELETE ON public.admin_audit_log
FOR EACH ROW
EXECUTE FUNCTION public.prevent_audit_log_mutation();

ALTER TABLE public.mandals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_archives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_directory_members ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 10. POST-DDL EXISTING TABLE, COLUMN, FOREIGN KEY & RLS CATALOG VERIFICATION
-- ============================================================================
-- Ensures CREATE TABLE IF NOT EXISTS and ALTER TABLE ADD COLUMN IF NOT EXISTS
-- never silently leave behind incompatible column types, missing defaults,
-- missing/misconfigured foreign keys on pre-existing columns, wrong CHECKs,
-- or disabled RLS. Any mismatch raises an exception and rolls back Migration 05.
DO $$
DECLARE
  v_col record;
  v_fk record;
  v_bad_fk record;
  v_has_valid_fk boolean;
  v_tbl_oid oid;
  v_ref_oid oid;
  v_attnum smallint;
  v_typname name;
  v_notnull boolean;
  v_hasdef boolean;
  v_pk_cols name[];
  v_con_cnt integer;
  v_pm_con_def text;
  v_pm_expr text;
  v_sc_con_def text;
  v_sc_expr text;
  v_skel text;
  v_lits text[];
  v_b1 boolean;
  v_b2 boolean;
  v_b3 boolean;
  v_b4 boolean;
  v_def_row record;
  v_def_expr text;
  v_def_val text;
  v_rls_tbl text;
  v_rls_enabled boolean;
BEGIN
  -- 10.1 Verify required columns, types, nullability, and defaults across all base, altered & new tables
  FOR v_col IN
    SELECT * FROM (VALUES
      -- mandals (base + added)
      ('public.mandals', 'id', 'uuid', true, true),
      ('public.mandals', 'name', 'text', true, false),
      ('public.mandals', 'registration_number', 'text', false, false),
      ('public.mandals', 'address', 'text', false, false),
      ('public.mandals', 'max_authorized_members', 'int4', true, true),
      ('public.mandals', 'bootstrap_completed_at', 'timestamptz', false, false),
      -- profiles (base)
      ('public.profiles', 'id', 'uuid', true, false),
      ('public.profiles', 'full_name', 'text', false, false),
      -- mandal_members (base + added)
      ('public.mandal_members', 'id', 'uuid', true, true),
      ('public.mandal_members', 'mandal_id', 'uuid', true, false),
      ('public.mandal_members', 'user_id', 'uuid', true, false),
      ('public.mandal_members', 'role', 'text', true, false),
      ('public.mandal_members', 'is_active', 'bool', true, true),
      ('public.mandal_members', 'deactivated_at', 'timestamptz', false, false),
      ('public.mandal_members', 'deactivated_by', 'uuid', false, false),
      ('public.mandal_members', 'deactivation_reason', 'text', false, false),
      -- programs (base + added)
      ('public.programs', 'id', 'uuid', true, true),
      ('public.programs', 'mandal_id', 'uuid', true, false),
      ('public.programs', 'name', 'text', true, false),
      ('public.programs', 'date', 'date', true, false),
      ('public.programs', 'status', 'text', true, false),
      ('public.programs', 'created_by', 'uuid', false, false),
      ('public.programs', 'updated_by', 'uuid', false, false),
      -- transactions (base + added)
      ('public.transactions', 'id', 'uuid', true, true),
      ('public.transactions', 'mandal_id', 'uuid', true, false),
      ('public.transactions', 'date', 'date', true, false),
      ('public.transactions', 'category', 'text', true, false),
      ('public.transactions', 'description', 'text', true, false),
      ('public.transactions', 'amount', 'numeric', true, false),
      ('public.transactions', 'payment_mode', 'text', true, false),
      ('public.transactions', 'scope', 'text', true, false),
      ('public.transactions', 'program_id', 'uuid', false, false),
      ('public.transactions', 'created_at', 'timestamptz', true, true),
      ('public.transactions', 'updated_at', 'timestamptz', true, true),
      ('public.transactions', 'cancelled', 'bool', true, true),
      ('public.transactions', 'cancel_reason', 'text', false, false),
      ('public.transactions', 'receipt_number', 'text', false, false),
      ('public.transactions', 'receipt_required', 'bool', false, true),
      ('public.transactions', 'tx_type', 'text', NULL::boolean, false),
      ('public.transactions', 'payer', 'text', false, false),
      ('public.transactions', 'reference_number', 'text', false, false),
      ('public.transactions', 'vendor', 'text', false, false),
      ('public.transactions', 'voucher_number', 'text', false, false),
      ('public.transactions', 'document_ref', 'text', false, false),
      ('public.transactions', 'approval_status', 'text', true, true),
      ('public.transactions', 'approved_by', 'uuid', false, false),
      ('public.transactions', 'approved_at', 'timestamptz', false, false),
      ('public.transactions', 'approval_notes', 'text', false, false),
      ('public.transactions', 'created_by', 'uuid', false, false),
      ('public.transactions', 'updated_by', 'uuid', false, false),
      ('public.transactions', 'cancelled_at', 'timestamptz', false, false),
      ('public.transactions', 'cancelled_by', 'uuid', false, false),
      ('public.transactions', 'legacy_classified_at', 'timestamptz', false, false),
      ('public.transactions', 'legacy_classified_by', 'uuid', false, false),
      -- receipt_counters (base)
      ('public.receipt_counters', 'mandal_id', 'uuid', true, false),
      ('public.receipt_counters', 'next_counter', 'int8', true, true),
      -- mandal_invitations (base + added)
      ('public.mandal_invitations', 'id', 'uuid', true, true),
      ('public.mandal_invitations', 'mandal_id', 'uuid', true, false),
      ('public.mandal_invitations', 'email', 'citext', true, false),
      ('public.mandal_invitations', 'role', 'text', true, false),
      ('public.mandal_invitations', 'token_hash', 'text', true, false),
      ('public.mandal_invitations', 'expires_at', 'timestamptz', true, false),
      ('public.mandal_invitations', 'used', 'bool', true, true),
      ('public.mandal_invitations', 'invited_by', 'uuid', false, false),
      ('public.mandal_invitations', 'revoked_at', 'timestamptz', false, false),
      ('public.mandal_invitations', 'revoked_by', 'uuid', false, false),
      ('public.mandal_invitations', 'used_at', 'timestamptz', false, false),
      ('public.mandal_invitations', 'accepted_by', 'uuid', false, false),
      -- admin_audit_log (base)
      ('public.admin_audit_log', 'id', 'uuid', true, true),
      ('public.admin_audit_log', 'mandal_id', 'uuid', false, false),
      ('public.admin_audit_log', 'actor_user_id', 'uuid', false, false),
      ('public.admin_audit_log', 'target_user_id', 'uuid', false, false),
      ('public.admin_audit_log', 'action', 'text', true, false),
      ('public.admin_audit_log', 'details', 'jsonb', true, true),
      -- admin_approvals (base + added)
      ('public.admin_approvals', 'id', 'uuid', true, true),
      ('public.admin_approvals', 'mandal_id', 'uuid', false, false),
      ('public.admin_approvals', 'action_type', 'text', true, false),
      ('public.admin_approvals', 'target_user_id', 'uuid', true, false),
      ('public.admin_approvals', 'requested_by', 'uuid', true, false),
      ('public.admin_approvals', 'approved_by', 'uuid', false, false),
      ('public.admin_approvals', 'status', 'text', true, true),
      ('public.admin_approvals', 'rejection_reason', 'text', false, false),
      -- mandal_settings
      ('public.mandal_settings', 'mandal_id', 'uuid', true, false),
      ('public.mandal_settings', 'mandal_name', 'text', true, true),
      ('public.mandal_settings', 'registration_number', 'text', false, false),
      ('public.mandal_settings', 'address', 'text', false, false),
      ('public.mandal_settings', 'currency_symbol', 'text', true, true),
      ('public.mandal_settings', 'default_payment_mode', 'text', true, true),
      ('public.mandal_settings', 'default_scope', 'text', true, true),
      ('public.mandal_settings', 'show_cancelled_in_reports', 'bool', true, true),
      ('public.mandal_settings', 'include_payment_breakdown_in_export', 'bool', true, true),
      ('public.mandal_settings', 'updated_by', 'uuid', false, false),
      ('public.mandal_settings', 'updated_at', 'timestamptz', true, true),
      -- mandal_directory_members
      ('public.mandal_directory_members', 'id', 'uuid', true, true),
      ('public.mandal_directory_members', 'mandal_id', 'uuid', true, false),
      ('public.mandal_directory_members', 'name', 'text', true, false),
      ('public.mandal_directory_members', 'designation', 'text', true, true),
      ('public.mandal_directory_members', 'phone', 'text', false, false),
      ('public.mandal_directory_members', 'email', 'citext', false, false),
      ('public.mandal_directory_members', 'address', 'text', false, false),
      ('public.mandal_directory_members', 'joined_date', 'date', false, false),
      ('public.mandal_directory_members', 'active', 'bool', true, true),
      ('public.mandal_directory_members', 'notes', 'text', false, false),
      ('public.mandal_directory_members', 'created_by', 'uuid', false, false),
      ('public.mandal_directory_members', 'updated_by', 'uuid', false, false),
      ('public.mandal_directory_members', 'created_at', 'timestamptz', true, true),
      ('public.mandal_directory_members', 'updated_at', 'timestamptz', true, true),
      -- monthly_archives (base + added)
      ('public.monthly_archives', 'id', 'uuid', true, true),
      ('public.monthly_archives', 'mandal_id', 'uuid', true, false),
      ('public.monthly_archives', 'month', 'text', true, false),
      ('public.monthly_archives', 'snapshot', 'jsonb', true, false),
      ('public.monthly_archives', 'checksum', 'text', false, false),
      ('public.monthly_archives', 'transaction_count', 'int4', false, false),
      ('public.monthly_archives', 'archive_version', 'text', true, true),
      ('public.monthly_archives', 'created_by', 'uuid', false, false),
      ('public.monthly_archives', 'updated_by', 'uuid', false, false),
      ('public.monthly_archives', 'updated_at', 'timestamptz', true, true)
    ) AS req(tbl, col, expected_typname, expected_notnull, require_default)
  LOOP
    v_tbl_oid := to_regclass(v_col.tbl);
    IF v_tbl_oid IS NULL THEN
      RAISE EXCEPTION 'Catalog verification failed: required table % does not exist.', v_col.tbl;
    END IF;

    SELECT a.attnum, pt.typname, a.attnotnull, a.atthasdef
    INTO v_attnum, v_typname, v_notnull, v_hasdef
    FROM pg_attribute a
    JOIN pg_type pt ON pt.oid = a.atttypid
    WHERE a.attrelid = v_tbl_oid
      AND a.attname = v_col.col
      AND NOT a.attisdropped;

    IF v_attnum IS NULL THEN
      RAISE EXCEPTION 'Catalog verification failed: required column %.% is missing.', v_col.tbl, v_col.col;
    END IF;

    IF v_typname IS DISTINCT FROM v_col.expected_typname THEN
      RAISE EXCEPTION 'Catalog verification failed: column %.% has type %, expected %.',
        v_col.tbl, v_col.col, v_typname, v_col.expected_typname;
    END IF;

    IF v_col.expected_notnull IS NOT NULL AND v_notnull IS DISTINCT FROM v_col.expected_notnull THEN
      RAISE EXCEPTION 'Catalog verification failed: column %.% has NOT NULL = %, expected %.',
        v_col.tbl, v_col.col, v_notnull, v_col.expected_notnull;
    END IF;

    IF v_col.require_default AND v_hasdef IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Catalog verification failed: column %.% is missing a required DEFAULT value.',
        v_col.tbl, v_col.col;
    END IF;
  END LOOP;

  -- 10.2 Verify Primary Keys, required UNIQUE keys & CHECK constraints across all 12 tables
  FOR v_col IN
    SELECT * FROM (VALUES
      ('public.mandals', ARRAY['id']::name[]),
      ('public.profiles', ARRAY['id']::name[]),
      ('public.mandal_members', ARRAY['id']::name[]),
      ('public.programs', ARRAY['id']::name[]),
      ('public.transactions', ARRAY['id']::name[]),
      ('public.receipt_counters', ARRAY['mandal_id']::name[]),
      ('public.mandal_invitations', ARRAY['id']::name[]),
      ('public.monthly_archives', ARRAY['id']::name[]),
      ('public.admin_audit_log', ARRAY['id']::name[]),
      ('public.admin_approvals', ARRAY['id']::name[]),
      ('public.mandal_settings', ARRAY['mandal_id']::name[]),
      ('public.mandal_directory_members', ARRAY['id']::name[])
    ) AS req_pk(tbl, expected_cols)
  LOOP
    SELECT (SELECT array_agg(a.attname ORDER BY u.ord)
            FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum)
    INTO v_pk_cols
    FROM pg_constraint c
    WHERE c.conrelid = to_regclass(v_col.tbl) AND c.contype = 'p';

    IF v_pk_cols IS DISTINCT FROM v_col.expected_cols THEN
      RAISE EXCEPTION 'Catalog verification failed: % primary key is %, expected (%).',
        v_col.tbl, v_pk_cols, array_to_string(v_col.expected_cols, ', ');
    END IF;
  END LOOP;

  FOR v_col IN
    SELECT * FROM (VALUES
      ('public.mandal_members', ARRAY['mandal_id', 'user_id']::name[]),
      ('public.programs', ARRAY['mandal_id', 'id']::name[]),
      ('public.programs', ARRAY['mandal_id', 'name', 'date']::name[]),
      ('public.monthly_archives', ARRAY['mandal_id', 'month']::name[])
    ) AS req_uq(tbl, expected_cols)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint c
      JOIN pg_index i ON i.indexrelid = c.conindid
      WHERE c.conrelid = to_regclass(v_col.tbl)
        AND c.contype = 'u'
        AND c.convalidated = true
        AND c.condeferrable = false
        AND i.indisvalid = true
        AND i.indisready = true
        AND i.indexprs IS NULL
        AND i.indpred IS NULL
        AND (
          SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
        ) = v_col.expected_cols
    ) THEN
      RAISE EXCEPTION 'Catalog verification failed: required UNIQUE constraint on %(%) is missing or invalid.',
        v_col.tbl, array_to_string(v_col.expected_cols, ', ');
    END IF;
  END LOOP;

  -- Semantic verification for mandal_settings.default_payment_mode CHECK constraint
  SELECT count(*)
  INTO v_con_cnt
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.mandal_settings')
    AND c.contype = 'c'
    AND array_length(c.conkey, 1) = 1
    AND (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = c.conrelid AND a.attnum = c.conkey[1]) = 'default_payment_mode';
  IF v_con_cnt <> 1 THEN
    RAISE EXCEPTION 'Catalog verification failed: expected exactly 1 single-column CHECK constraint on public.mandal_settings.default_payment_mode, found %.', v_con_cnt;
  END IF;

  SELECT pg_get_constraintdef(c.oid)
  INTO v_pm_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.mandal_settings')
    AND c.contype = 'c'
    AND c.convalidated = true
    AND array_length(c.conkey, 1) = 1
    AND (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = c.conrelid AND a.attnum = c.conkey[1]) = 'default_payment_mode';
  v_pm_expr := substring(COALESCE(v_pm_con_def, '') FROM '^CHECK \((.*)\)$');
  IF v_pm_expr IS NULL OR v_pm_expr ~ '(--|/\*|;)'
     OR v_pm_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
    RAISE EXCEPTION 'Catalog verification failed: public.mandal_settings.default_payment_mode is missing a valid CHECK constraint (found: %).', v_pm_con_def;
  END IF;
  v_skel := regexp_replace(regexp_replace(regexp_replace(v_pm_expr, '''[^'']*''', '''''', 'g'), '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '\s+', ' ', 'g');
  IF v_skel !~ '^[\s()\[\],=''A-Za-z_]+$' THEN
    RAISE EXCEPTION 'Catalog verification failed: public.mandal_settings.default_payment_mode CHECK contains unsupported operators: %', v_pm_con_def;
  END IF;
  SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO v_lits FROM regexp_matches(v_pm_expr, '''([^'']*)''', 'g') AS m;
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(default_payment_mode)', v_pm_expr) INTO v_b1 USING 'CASH';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(default_payment_mode)', v_pm_expr) INTO v_b2 USING 'BANK';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(default_payment_mode)', v_pm_expr) INTO v_b3 USING 'UPI';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(default_payment_mode)', v_pm_expr) INTO v_b4 USING 'CARD';
  IF v_lits IS DISTINCT FROM ARRAY['BANK', 'CASH', 'UPI']::text[]
     OR v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM true OR v_b3 IS DISTINCT FROM true OR v_b4 IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Catalog verification failed: public.mandal_settings.default_payment_mode CHECK failed semantic verification: %', v_pm_con_def;
  END IF;

  -- Semantic verification for mandal_settings.default_scope CHECK constraint
  SELECT count(*)
  INTO v_con_cnt
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.mandal_settings')
    AND c.contype = 'c'
    AND array_length(c.conkey, 1) = 1
    AND (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = c.conrelid AND a.attnum = c.conkey[1]) = 'default_scope';
  IF v_con_cnt <> 1 THEN
    RAISE EXCEPTION 'Catalog verification failed: expected exactly 1 single-column CHECK constraint on public.mandal_settings.default_scope, found %.', v_con_cnt;
  END IF;

  SELECT pg_get_constraintdef(c.oid)
  INTO v_sc_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.mandal_settings')
    AND c.contype = 'c'
    AND c.convalidated = true
    AND array_length(c.conkey, 1) = 1
    AND (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = c.conrelid AND a.attnum = c.conkey[1]) = 'default_scope';
  v_sc_expr := substring(COALESCE(v_sc_con_def, '') FROM '^CHECK \((.*)\)$');
  IF v_sc_expr IS NULL OR v_sc_expr ~ '(--|/\*|;)'
     OR v_sc_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
    RAISE EXCEPTION 'Catalog verification failed: public.mandal_settings.default_scope is missing a valid CHECK constraint (found: %).', v_sc_con_def;
  END IF;
  v_skel := regexp_replace(regexp_replace(regexp_replace(v_sc_expr, '''[^'']*''', '''''', 'g'), '::(?:text|character varying|varchar|bpchar)', '', 'gi'), '\s+', ' ', 'g');
  IF v_skel !~ '^[\s()\[\],=''A-Za-z_]+$' THEN
    RAISE EXCEPTION 'Catalog verification failed: public.mandal_settings.default_scope CHECK contains unsupported operators: %', v_sc_con_def;
  END IF;
  SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO v_lits FROM regexp_matches(v_sc_expr, '''([^'']*)''', 'g') AS m;
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(default_scope)', v_sc_expr) INTO v_b1 USING 'REGULAR';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(default_scope)', v_sc_expr) INTO v_b2 USING 'PROGRAM';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _p(default_scope)', v_sc_expr) INTO v_b3 USING 'OTHER';
  IF v_lits IS DISTINCT FROM ARRAY['PROGRAM', 'REGULAR']::text[]
     OR v_b1 IS DISTINCT FROM true OR v_b2 IS DISTINCT FROM true OR v_b3 IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Catalog verification failed: public.mandal_settings.default_scope CHECK failed semantic verification: %', v_sc_con_def;
  END IF;

  -- Verify critical column defaults evaluate to expected constant values
  FOR v_def_row IN
    SELECT * FROM (VALUES
      ('public.mandals', 'max_authorized_members', '5'),
      ('public.mandal_members', 'is_active', 'true'),
      ('public.transactions', 'approval_status', 'APPROVED'),
      ('public.mandal_settings', 'default_payment_mode', 'CASH'),
      ('public.mandal_settings', 'default_scope', 'REGULAR'),
      ('public.mandal_settings', 'show_cancelled_in_reports', 'true'),
      ('public.mandal_settings', 'include_payment_breakdown_in_export', 'true'),
      ('public.mandal_directory_members', 'active', 'true'),
      ('public.monthly_archives', 'archive_version', '1.0.0')
    ) AS req_def(tbl, col, expected_val)
  LOOP
    SELECT pg_get_expr(d.adbin, d.adrelid)
    INTO v_def_expr
    FROM pg_attribute a
    JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attrelid = to_regclass(v_def_row.tbl)
      AND a.attname = v_def_row.col
      AND NOT a.attisdropped;

    IF v_def_expr IS NULL
       OR v_def_expr ~ '(--|/\*|;)'
       OR v_def_expr ~* '\m(SELECT|EXISTS|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXECUTE|PERFORM|PG_[A-Z0-9_]*|SET_CONFIG)\M' THEN
      RAISE EXCEPTION 'Catalog verification failed: invalid or missing DEFAULT on %.% (found: %).',
        v_def_row.tbl, v_def_row.col, v_def_expr;
    END IF;

    v_skel := regexp_replace(regexp_replace(regexp_replace(v_def_expr, '''[^'']*''', '''''', 'g'), '::(?:text|character varying|varchar|bpchar|integer|boolean)', '', 'gi'), '\s+', ' ', 'g');
    IF v_skel !~ '^[\s''A-Za-z0-9._-]+$' THEN
      RAISE EXCEPTION 'Catalog verification failed: unexpected DEFAULT expression on %.%: %',
        v_def_row.tbl, v_def_row.col, v_def_expr;
    END IF;

    EXECUTE format('SELECT (%s)::text', v_def_expr) INTO v_def_val;
    IF v_def_val IS DISTINCT FROM v_def_row.expected_val THEN
      RAISE EXCEPTION 'Catalog verification failed: DEFAULT on %.% evaluated to %, expected %.',
        v_def_row.tbl, v_def_row.col, v_def_val, v_def_row.expected_val;
    END IF;
  END LOOP;

  -- 10.3 Verify every required Foreign Key (even when columns pre-existed before Migration 05)
  --      confdeltype codes: 'c' = CASCADE, 'n' = SET NULL, 'r' = RESTRICT
  FOR v_fk IN
    SELECT * FROM (VALUES
      ('public.profiles', ARRAY['id']::name[], 'auth.users', ARRAY['id']::name[], 'c'::"char", false),
      ('public.mandal_members', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'c'::"char", false),
      ('public.mandal_members', ARRAY['user_id']::name[], 'auth.users', ARRAY['id']::name[], 'c'::"char", false),
      ('public.mandal_members', ARRAY['deactivated_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.programs', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'c'::"char", false),
      ('public.programs', ARRAY['created_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.programs', ARRAY['updated_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.transactions', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'c'::"char", false),
      ('public.transactions', ARRAY['program_id']::name[], 'public.programs', ARRAY['id']::name[], 'r'::"char", false),
      ('public.transactions', ARRAY['mandal_id', 'program_id']::name[], 'public.programs', ARRAY['mandal_id', 'id']::name[], 'r'::"char", true),
      ('public.transactions', ARRAY['created_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.transactions', ARRAY['approved_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.transactions', ARRAY['updated_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.transactions', ARRAY['cancelled_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.transactions', ARRAY['legacy_classified_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.receipt_counters', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'c'::"char", false),
      ('public.mandal_invitations', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'c'::"char", false),
      ('public.mandal_invitations', ARRAY['invited_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.mandal_invitations', ARRAY['revoked_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.mandal_invitations', ARRAY['accepted_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.admin_audit_log', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'n'::"char", false),
      ('public.admin_audit_log', ARRAY['actor_user_id']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.admin_audit_log', ARRAY['target_user_id']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.admin_approvals', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'n'::"char", false),
      ('public.admin_approvals', ARRAY['target_user_id']::name[], 'auth.users', ARRAY['id']::name[], 'c'::"char", false),
      ('public.admin_approvals', ARRAY['requested_by']::name[], 'auth.users', ARRAY['id']::name[], 'c'::"char", false),
      ('public.admin_approvals', ARRAY['approved_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.mandal_settings', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'c'::"char", false),
      ('public.mandal_settings', ARRAY['updated_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.mandal_directory_members', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'c'::"char", false),
      ('public.mandal_directory_members', ARRAY['created_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.mandal_directory_members', ARRAY['updated_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.monthly_archives', ARRAY['mandal_id']::name[], 'public.mandals', ARRAY['id']::name[], 'c'::"char", false),
      ('public.monthly_archives', ARRAY['created_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false),
      ('public.monthly_archives', ARRAY['updated_by']::name[], 'auth.users', ARRAY['id']::name[], 'n'::"char", false)
    ) AS req_fk(tbl, cols, ref_tbl, ref_cols, expected_deltype, allow_not_valid)
  LOOP
    v_tbl_oid := to_regclass(v_fk.tbl);
    v_ref_oid := to_regclass(v_fk.ref_tbl);
    IF v_tbl_oid IS NULL OR v_ref_oid IS NULL THEN
      RAISE EXCEPTION 'Foreign key verification failed: table % or referenced table % not found.', v_fk.tbl, v_fk.ref_tbl;
    END IF;

    -- Fail immediately if any FK on those exact columns has wrong target, action, deferrability, or validation
    SELECT c.conname, pg_get_constraintdef(c.oid) AS condef
    INTO v_bad_fk
    FROM pg_constraint c
    WHERE c.conrelid = v_tbl_oid
      AND c.contype = 'f'
      AND (
        SELECT array_agg(a.attname ORDER BY u.ord)
        FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
      ) = v_fk.cols
      AND (
        c.confrelid IS DISTINCT FROM v_ref_oid
        OR c.confdeltype IS DISTINCT FROM v_fk.expected_deltype
        OR c.condeferrable IS DISTINCT FROM false
        OR (NOT v_fk.allow_not_valid AND c.convalidated IS DISTINCT FROM true)
        OR (
          SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.confkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = u.attnum
        ) IS DISTINCT FROM v_fk.ref_cols
      )
    LIMIT 1;

    IF v_bad_fk.conname IS NOT NULL THEN
      RAISE EXCEPTION 'Foreign key verification failed on %(%): existing constraint % has incompatible definition (%). Expected REFERENCES %(%) ON DELETE %.',
        v_fk.tbl, array_to_string(v_fk.cols, ', '), v_bad_fk.conname, v_bad_fk.condef, v_fk.ref_tbl, array_to_string(v_fk.ref_cols, ', '), v_fk.expected_deltype;
    END IF;

    -- Fail if required FK is missing completely (e.g., pre-existing column without FK)
    SELECT EXISTS (
      SELECT 1
      FROM pg_constraint c
      WHERE c.conrelid = v_tbl_oid
        AND c.contype = 'f'
        AND c.confrelid = v_ref_oid
        AND c.confdeltype = v_fk.expected_deltype
        AND c.condeferrable = false
        AND (v_fk.allow_not_valid OR c.convalidated = true)
        AND (
          SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
        ) = v_fk.cols
        AND (
          SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.confkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = u.attnum
        ) = v_fk.ref_cols
    ) INTO v_has_valid_fk;

    IF NOT v_has_valid_fk THEN
      RAISE EXCEPTION 'Foreign key verification failed: missing required FK on %(%) -> %(%). Add or repair the foreign key before completing migration.',
        v_fk.tbl, array_to_string(v_fk.cols, ', '), v_fk.ref_tbl, array_to_string(v_fk.ref_cols, ', ');
    END IF;
  END LOOP;

  -- 10.4 Verify post-DDL required indexes and RLS enabled on every public application table
  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
    JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
    WHERE ns.nspname = 'public'
      AND idx_cls.relname = 'idx_mandal_directory_members_mandal'
      AND i.indrelid = to_regclass('public.mandal_directory_members')
      AND i.indisvalid = true
      AND i.indisready = true
      AND i.indisunique = false
      AND i.indnatts = 3::smallint
      AND i.indnkeyatts = 3::smallint
      AND i.indexprs IS NULL
      AND i.indpred IS NULL
      AND (
        SELECT array_agg(a.attname ORDER BY u.ord)
        FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum
        WHERE u.ord <= i.indnkeyatts
      ) = ARRAY['mandal_id', 'active', 'name']::name[]
  ) THEN
    RAISE EXCEPTION 'Catalog verification failed: index idx_mandal_directory_members_mandal is missing or invalid.';
  END IF;

  FOREACH v_rls_tbl IN ARRAY ARRAY[
    'public.mandals',
    'public.profiles',
    'public.mandal_members',
    'public.programs',
    'public.transactions',
    'public.receipt_counters',
    'public.mandal_invitations',
    'public.monthly_archives',
    'public.admin_audit_log',
    'public.admin_approvals',
    'public.mandal_settings',
    'public.mandal_directory_members'
  ]
  LOOP
    SELECT relrowsecurity INTO v_rls_enabled
    FROM pg_class
    WHERE oid = to_regclass(v_rls_tbl);

    IF v_rls_enabled IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Catalog verification failed: Row Level Security is not enabled on %.', v_rls_tbl;
    END IF;
  END LOOP;
END $$;

COMMIT;
