-- 01_initial_schema.sql – Supabase initial schema for Shri Sundarkand Mandal Hisab Vyavasthapan
-- Do NOT execute in production until reviewed and approved.

CREATE EXTENSION IF NOT EXISTS citext;

-- 1. mandals – organization container
CREATE TABLE public.mandals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. profiles – one‑to‑one with auth.users
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. mandal_members – link users to mandals with a role
CREATE TABLE public.mandal_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin','member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mandal_id, user_id)
);

-- 4. programs – belongs to a mandal
CREATE TABLE public.programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals (id) ON DELETE CASCADE,
  name text NOT NULL,
  date date NOT NULL,
  description text,
  status text NOT NULL CHECK (status IN ('PLANNED','ONGOING','COMPLETED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. transactions – core ledger
CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals (id) ON DELETE CASCADE,
  date date NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),
  payment_mode text NOT NULL CHECK (payment_mode IN ('CASH','BANK','UPI')),
  scope text NOT NULL CHECK (scope IN ('REGULAR','PROGRAM')),
  program_id uuid REFERENCES public.programs (id) ON DELETE RESTRICT,
  notes text,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  cancelled boolean NOT NULL DEFAULT false,
  cancel_reason text,
  receipt_number text,
  receipt_required boolean,
  CONSTRAINT program_scope_chk CHECK (
    (scope = 'REGULAR' AND program_id IS NULL) OR
    (scope = 'PROGRAM' AND program_id IS NOT NULL)
  )
);

-- 6. receipt_counters – per‑mandal atomic counter for receipt numbers
CREATE TABLE public.receipt_counters (
  mandal_id uuid PRIMARY KEY REFERENCES public.mandals (id) ON DELETE CASCADE,
  next_counter bigint NOT NULL DEFAULT 1
);

-- 7. mandal_invitations – pending invites (hashed token, expiry)
CREATE TABLE public.mandal_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals (id) ON DELETE CASCADE,
  email citext NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','member')),
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used boolean NOT NULL DEFAULT false,
  UNIQUE (mandal_id, email)
);

-- 8. monthly_archives – optional immutable snapshot for UI optimisation
CREATE TABLE public.monthly_archives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals (id) ON DELETE CASCADE,
  month text NOT NULL, -- YYYY‑MM format
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mandal_id, month)
);

-- Indexes for common query patterns
CREATE INDEX idx_transactions_mandal_date ON public.transactions (mandal_id, date);
CREATE INDEX idx_transactions_mandal_program ON public.transactions (mandal_id, program_id);
CREATE INDEX idx_mandal_members_user ON public.mandal_members (user_id, mandal_id);

-- Enable Row Level Security on all tables that are exposed via the API
ALTER TABLE public.mandals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_archives ENABLE ROW LEVEL SECURITY;

-- (RLS policies are defined in the separate Supabase_RLS_SECURITY_REVIEW.md document)

-- Helper function for atomic receipt generation (security definer, owner should be a privileged role)
-- CREATE OR REPLACE FUNCTION public.generate_receipt_number(p_mandal uuid)
-- RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $$
--   DECLARE
--     new_counter bigint;
--   BEGIN
--     UPDATE public.receipt_counters
--       SET next_counter = next_counter + 1
--       WHERE mandal_id = p_mandal
--       RETURNING next_counter INTO new_counter;
--     IF NOT FOUND THEN
--       INSERT INTO public.receipt_counters (mandal_id, next_counter) VALUES (p_mandal, 2) RETURNING next_counter INTO new_counter;
--       RETURN format('REC-%04s', 1);
--     END IF;
--     RETURN format('REC-%04s', new_counter - 1);
--   END;
-- $$;

-- End of initial schema draft.
