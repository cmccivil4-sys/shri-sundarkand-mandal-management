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
  v_idx_oid oid;
  v_idx_unique boolean;
  v_idx_cols name[];
  v_idx_pred text;
  v_tbl_oid oid;
BEGIN
  -- 2.1 Preflight check for programs (mandal_id, name, date) before uq_programs_mandal_name_date
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_programs_mandal_name_date'
      AND conrelid = 'public.programs'::regclass
  ) THEN
    SELECT count(*),
           COALESCE(string_agg(format('(mandal=%s, name=%L, date=%s, count=%s)', mandal_id, name, date, cnt), '; '), '')
    INTO v_dup_program_groups, v_dup_program_sample
    FROM (
      SELECT mandal_id, name, date, count(*) AS cnt
      FROM public.programs
      GROUP BY mandal_id, name, date
      HAVING count(*) > 1
      ORDER BY mandal_id, date, name
      LIMIT 5
    ) d;

    IF v_dup_program_groups > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % duplicate program (mandal_id, name, date) group(s) detected before adding uq_programs_mandal_name_date. Resolve duplicates manually before migrating. Sample: %',
        v_dup_program_groups, v_dup_program_sample;
    END IF;
  END IF;

  -- 2.2 Preflight check for transactions (mandal_id, receipt_number) and bigint counter overflow
  SELECT count(*),
         COALESCE((
           SELECT string_agg(format('(id=%s, mandal=%s, receipt=%L)', s.id, s.mandal_id, s.receipt_number), '; ')
           FROM (
             SELECT id, mandal_id, receipt_number
             FROM public.transactions
             WHERE receipt_number ~ '^REC-[0-9]+$'
               AND (substring(receipt_number FROM '^REC-([0-9]+)$'))::numeric > 9223372036854775806
             ORDER BY created_at ASC, id ASC
             LIMIT 5
           ) s
         ), '')
  INTO v_overflow_receipt_count, v_overflow_receipt_sample
  FROM public.transactions
  WHERE receipt_number ~ '^REC-[0-9]+$'
    AND (substring(receipt_number FROM '^REC-([0-9]+)$'))::numeric > 9223372036854775806;

  IF v_overflow_receipt_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % transaction(s) have REC-<digits> receipt_number exceeding PostgreSQL bigint counter capacity (max 9223372036854775806 so max_num + 1 fits in bigint). Sample: %',
      v_overflow_receipt_count, v_overflow_receipt_sample;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'transactions'
      AND indexname = 'uq_transactions_mandal_receipt_number'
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
           COALESCE(string_agg(format('(mandal=%s, receipt=%L, count=%s)', mandal_id, receipt_number, cnt), '; '), '')
    INTO v_dup_receipt_groups, v_dup_receipt_sample
    FROM (
      SELECT mandal_id, receipt_number, count(*) AS cnt
      FROM public.transactions
      WHERE receipt_number IS NOT NULL
      GROUP BY mandal_id, receipt_number
      HAVING count(*) > 1
      ORDER BY mandal_id, receipt_number
      LIMIT 5
    ) r;

    IF v_dup_receipt_groups > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % duplicate (mandal_id, receipt_number) group(s) detected before adding uq_transactions_mandal_receipt_number. Reconcile duplicate receipt numbers manually before migrating. Sample: %',
        v_dup_receipt_groups, v_dup_receipt_sample;
    END IF;
  END IF;

  -- 2.3 Preflight check for duplicate active pending invitations before uq_mandal_invitations_active_email
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'mandal_invitations'
      AND indexname = 'uq_mandal_invitations_active_email'
  ) THEN
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'mandal_invitations'
        AND column_name = 'revoked_at'
    ) INTO v_has_revoked_at;

    IF v_has_revoked_at THEN
      SELECT count(*),
             COALESCE(string_agg(format('(mandal=%s, email=%L, count=%s)', mandal_id, email_norm, cnt), '; '), '')
      INTO v_dup_invite_groups, v_dup_invite_sample
      FROM (
        SELECT mandal_id, lower(email::text) AS email_norm, count(*) AS cnt
        FROM public.mandal_invitations
        WHERE used = false AND revoked_at IS NULL
        GROUP BY mandal_id, lower(email::text)
        HAVING count(*) > 1
        LIMIT 5
      ) inv;
    ELSE
      SELECT count(*),
             COALESCE(string_agg(format('(mandal=%s, email=%L, count=%s)', mandal_id, email_norm, cnt), '; '), '')
      INTO v_dup_invite_groups, v_dup_invite_sample
      FROM (
        SELECT mandal_id, lower(email::text) AS email_norm, count(*) AS cnt
        FROM public.mandal_invitations
        WHERE used = false
        GROUP BY mandal_id, lower(email::text)
        HAVING count(*) > 1
        LIMIT 5
      ) inv;
    END IF;

    IF v_dup_invite_groups > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % duplicate active invitation (mandal_id, email) group(s) detected. Clean up duplicate pending invitations before migrating. Sample: %',
        v_dup_invite_groups, v_dup_invite_sample;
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

  -- 2.5 Preflight catalog verification for pre-existing constraints/indexes sharing expected Migration 05 names
  --     Prevents IF NOT EXISTS guards from silently accepting an unrelated or broken prior definition.

  -- Constraint 1: public.mandals.chk_mandals_max_authorized_members
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.mandals')
    AND c.conname = 'chk_mandals_max_authorized_members';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'c'
    OR v_con_cols IS DISTINCT FROM ARRAY['max_authorized_members']::name[]
    OR v_con_def !~* 'max_authorized_members'
    OR v_con_def !~ '2'
    OR v_con_def !~ '5'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint chk_mandals_max_authorized_members on public.mandals has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Constraint 2: public.programs.uq_programs_mandal_id_id
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.programs')
    AND c.conname = 'uq_programs_mandal_id_id';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'u'
    OR v_con_cols IS DISTINCT FROM ARRAY['mandal_id', 'id']::name[]
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint uq_programs_mandal_id_id on public.programs has unexpected definition (%): %', v_con_type, v_con_def;
  ELSIF v_con_oid IS NULL AND EXISTS (
    SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_programs_mandal_id_id'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: standalone index named uq_programs_mandal_id_id already exists without backing UNIQUE constraint on public.programs.';
  END IF;

  -- Constraint 3: public.programs.uq_programs_mandal_name_date
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.programs')
    AND c.conname = 'uq_programs_mandal_name_date';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'u'
    OR v_con_cols IS DISTINCT FROM ARRAY['mandal_id', 'name', 'date']::name[]
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint uq_programs_mandal_name_date on public.programs has unexpected definition (%): %', v_con_type, v_con_def;
  ELSIF v_con_oid IS NULL AND EXISTS (
    SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_programs_mandal_name_date'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: standalone index named uq_programs_mandal_name_date already exists without backing UNIQUE constraint on public.programs.';
  END IF;

  -- Constraint 4: public.transactions.chk_transactions_tx_type
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_tx_type';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'c'
    OR v_con_cols IS DISTINCT FROM ARRAY['tx_type']::name[]
    OR v_con_def !~* 'INCOME'
    OR v_con_def !~* 'EXPENSE'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_tx_type on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Constraint 5: public.transactions.chk_transactions_approval_status
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_approval_status';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'c'
    OR v_con_cols IS DISTINCT FROM ARRAY['approval_status']::name[]
    OR v_con_def !~* 'PENDING'
    OR v_con_def !~* 'APPROVED'
    OR v_con_def !~* 'REJECTED'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_approval_status on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Constraint 6: public.transactions.chk_transactions_income_approved
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_income_approved';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'c'
    OR v_con_cols IS DISTINCT FROM ARRAY['approval_status', 'tx_type']::name[]
    OR v_con_def !~* 'INCOME'
    OR v_con_def !~* 'APPROVED'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_income_approved on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Constraint 7: public.transactions.chk_transactions_expense_no_receipt
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_expense_no_receipt';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'c'
    OR v_con_cols IS DISTINCT FROM ARRAY['receipt_number', 'tx_type']::name[]
    OR v_con_def !~* 'EXPENSE'
    OR v_con_def !~* 'receipt_number'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_expense_no_receipt on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Constraint 8: public.transactions.chk_transactions_cancel_reason
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'chk_transactions_cancel_reason';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'c'
    OR v_con_cols IS DISTINCT FROM ARRAY['cancel_reason', 'cancelled']::name[]
    OR v_con_def !~* 'cancelled'
    OR v_con_def !~* 'cancel_reason'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint chk_transactions_cancel_reason on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Constraint 9: public.transactions.fk_transactions_mandal_program
  SELECT c.oid, c.contype, c.confrelid, c.confdeltype,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum),
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.confkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = u.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_frel, v_con_fdel, v_con_cols, v_con_fcols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.transactions')
    AND c.conname = 'fk_transactions_mandal_program';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'f'
    OR v_con_frel IS DISTINCT FROM to_regclass('public.programs')
    OR v_con_fdel <> 'r'
    OR v_con_cols IS DISTINCT FROM ARRAY['mandal_id', 'program_id']::name[]
    OR v_con_fcols IS DISTINCT FROM ARRAY['mandal_id', 'id']::name[]
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint fk_transactions_mandal_program on public.transactions has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Constraint 10: public.monthly_archives.chk_monthly_archives_tx_count
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY a.attname)
          FROM unnest(c.conkey) AS ck(attnum)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ck.attnum),
         pg_get_constraintdef(c.oid)
  INTO v_con_oid, v_con_type, v_con_cols, v_con_def
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.monthly_archives')
    AND c.conname = 'chk_monthly_archives_tx_count';
  IF v_con_oid IS NOT NULL AND (
    v_con_type <> 'c'
    OR v_con_cols IS DISTINCT FROM ARRAY['transaction_count']::name[]
    OR v_con_def !~* 'transaction_count'
    OR v_con_def !~ '0'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing constraint chk_monthly_archives_tx_count on public.monthly_archives has unexpected definition (%): %', v_con_type, v_con_def;
  END IF;

  -- Index 1: idx_mandal_members_active_lookup
  SELECT i.indexrelid, i.indrelid, i.indisunique,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'idx_mandal_members_active_lookup';
  IF v_idx_oid IS NOT NULL AND (
    v_tbl_oid IS DISTINCT FROM to_regclass('public.mandal_members')
    OR v_idx_unique IS DISTINCT FROM false
    OR v_idx_cols IS DISTINCT FROM ARRAY['user_id', 'mandal_id']::name[]
    OR COALESCE(v_idx_pred, '') !~* 'is_active\s*=\s*true'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing index idx_mandal_members_active_lookup has unexpected definition: %', pg_get_indexdef(v_idx_oid);
  END IF;

  -- Index 2: uq_transactions_mandal_receipt_number
  SELECT i.indexrelid, i.indrelid, i.indisunique,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'uq_transactions_mandal_receipt_number';
  IF v_idx_oid IS NOT NULL AND (
    v_tbl_oid IS DISTINCT FROM to_regclass('public.transactions')
    OR v_idx_unique IS DISTINCT FROM true
    OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'receipt_number']::name[]
    OR COALESCE(v_idx_pred, '') !~* 'receipt_number\s+IS\s+NOT\s+NULL'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing index uq_transactions_mandal_receipt_number has unexpected definition: %', pg_get_indexdef(v_idx_oid);
  END IF;

  -- Index 3: idx_transactions_mandal_type_status
  SELECT i.indexrelid, i.indrelid, i.indisunique,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'idx_transactions_mandal_type_status';
  IF v_idx_oid IS NOT NULL AND (
    v_tbl_oid IS DISTINCT FROM to_regclass('public.transactions')
    OR v_idx_unique IS DISTINCT FROM false
    OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'tx_type', 'approval_status', 'cancelled']::name[]
    OR v_idx_pred IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing index idx_transactions_mandal_type_status has unexpected definition: %', pg_get_indexdef(v_idx_oid);
  END IF;

  -- Index 4: idx_transactions_unclassified_legacy
  SELECT i.indexrelid, i.indrelid, i.indisunique,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'idx_transactions_unclassified_legacy';
  IF v_idx_oid IS NOT NULL AND (
    v_tbl_oid IS DISTINCT FROM to_regclass('public.transactions')
    OR v_idx_unique IS DISTINCT FROM false
    OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'date', 'created_at']::name[]
    OR COALESCE(v_idx_pred, '') !~* 'tx_type\s+IS\s+NULL'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing index idx_transactions_unclassified_legacy has unexpected definition: %', pg_get_indexdef(v_idx_oid);
  END IF;

  -- Index 5: uq_mandal_invitations_active_email
  SELECT i.indexrelid, i.indrelid, i.indisunique,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'uq_mandal_invitations_active_email';
  IF v_idx_oid IS NOT NULL AND (
    v_tbl_oid IS DISTINCT FROM to_regclass('public.mandal_invitations')
    OR v_idx_unique IS DISTINCT FROM true
    OR v_idx_cols IS DISTINCT FROM ARRAY['mandal_id', 'email']::name[]
    OR COALESCE(v_idx_pred, '') !~* 'used\s*=\s*false'
    OR COALESCE(v_idx_pred, '') !~* 'revoked_at\s+IS\s+NULL'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing index uq_mandal_invitations_active_email has unexpected definition: %', pg_get_indexdef(v_idx_oid);
  END IF;

  -- Index 6: idx_mandal_directory_members_mandal (only if table exists or index exists)
  SELECT i.indexrelid, i.indrelid, i.indisunique,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_idx_oid, v_tbl_oid, v_idx_unique, v_idx_cols, v_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public' AND idx_cls.relname = 'idx_mandal_directory_members_mandal';
  IF v_idx_oid IS NOT NULL AND (
    v_tbl_oid IS DISTINCT FROM to_regclass('public.mandal_directory_members')
    OR v_idx_unique IS DISTINCT FROM false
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
    WHERE t.receipt_number ~ '^REC-[0-9]+$'
      AND (substring(t.receipt_number FROM '^REC-([0-9]+)$'))::numeric <= 9223372036854775806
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

-- Dynamically identify and drop any existing UNIQUE constraint or standalone full unique index
-- on (mandal_id, email) rather than assuming an auto-generated constraint name.
DO $$
DECLARE
  v_con record;
  v_idx record;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class tbl ON tbl.oid = c.conrelid
    JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
    WHERE ns.nspname = 'public'
      AND tbl.relname = 'mandal_invitations'
      AND c.contype = 'u'
      AND (
        SELECT array_agg(a.attname ORDER BY a.attname)
        FROM unnest(c.conkey) AS ck(attnum)
        JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = ck.attnum
      ) = ARRAY['email', 'mandal_id']::name[]
  LOOP
    EXECUTE format('ALTER TABLE public.mandal_invitations DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;

  FOR v_idx IN
    SELECT idx_cls.relname AS index_name
    FROM pg_index i
    JOIN pg_class tbl ON tbl.oid = i.indrelid
    JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
    JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
    LEFT JOIN pg_constraint con ON con.conindid = i.indexrelid
    WHERE ns.nspname = 'public'
      AND tbl.relname = 'mandal_invitations'
      AND i.indisunique = true
      AND i.indisprimary = false
      AND i.indpred IS NULL
      AND con.oid IS NULL
      AND idx_cls.relname <> 'uq_mandal_invitations_active_email'
      AND (
        SELECT array_agg(a.attname ORDER BY a.attname)
        FROM unnest(i.indkey::smallint[]) AS ik(attnum)
        JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = ik.attnum
      ) = ARRAY['email', 'mandal_id']::name[]
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS public.%I', v_idx.index_name);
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

COMMIT;
