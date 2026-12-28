-- Production-only Path Booking persistence and audited Admin/Co-Admin deletion.
BEGIN;

-- ── 1. Path Bookings Table ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.path_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  booking_type text NOT NULL CHECK (booking_type IN ('SATURDAY_MANDIR', 'OTHER_DAY')),
  venue_type text NOT NULL CHECK (venue_type IN ('MANDIR', 'HOME', 'OTHER_LOCATION')),
  applicant_name text NOT NULL CHECK (length(btrim(applicant_name)) >= 2),
  mobile text NOT NULL CHECK (mobile ~ '^[6-9][0-9]{9}$'),
  preferred_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  address text NOT NULL CHECK (length(btrim(address)) >= 5),
  participants_count integer NOT NULL DEFAULT 1 CHECK (participants_count >= 1 AND participants_count <= 2000),
  additional_info text,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'RESCHEDULED')),
  admin_note text,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT path_bookings_time_order CHECK (end_time > start_time),
  CONSTRAINT path_bookings_saturday_mandir_rule CHECK (
    (booking_type = 'SATURDAY_MANDIR' AND EXTRACT(DOW FROM preferred_date) = 6 AND venue_type = 'MANDIR')
    OR (booking_type = 'OTHER_DAY' AND EXTRACT(DOW FROM preferred_date) <> 6 AND venue_type IN ('HOME', 'OTHER_LOCATION'))
  )
);

CREATE INDEX IF NOT EXISTS idx_path_bookings_mandal_date
  ON public.path_bookings (mandal_id, preferred_date, booking_type, status);

CREATE INDEX IF NOT EXISTS idx_path_bookings_requested_by
  ON public.path_bookings (requested_by);

-- Server-side trigger enforcing:
--  1. Today and past dates cannot be newly booked.
--  2. Saturday Mandir vs Other-Day (Sun-Fri) rules.
--  3. Pending requests do NOT block dates.
--  4. Only APPROVED bookings block overlapping slots (advisory lock prevents race conditions).
--  5. Rejected/Cancelled bookings release the slot automatically.
CREATE OR REPLACE FUNCTION public.validate_path_booking_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_conflict_id uuid;
BEGIN
  NEW.updated_at := now();

  IF TG_OP = 'INSERT' AND NEW.preferred_date <= CURRENT_DATE THEN
    RAISE EXCEPTION 'आजची किंवा मागील तारीख बुक करता येत नाही. कृपया पुढील उपलब्ध तारीख निवडा.';
  END IF;

  IF NEW.booking_type = 'SATURDAY_MANDIR' THEN
    IF EXTRACT(DOW FROM NEW.preferred_date) <> 6 THEN
      RAISE EXCEPTION 'मंदिर पाठ बुकिंग केवळ शनिवारसाठीच उपलब्ध आहे.';
    END IF;
    NEW.venue_type := 'MANDIR';
  ELSIF NEW.booking_type = 'OTHER_DAY' THEN
    IF EXTRACT(DOW FROM NEW.preferred_date) = 6 THEN
      RAISE EXCEPTION 'शनिवारचा दिवस मंदिर पाठासाठी राखीव आहे. कृपया शनिवार सोडून इतर तारीख निवडा.';
    END IF;
    IF NEW.venue_type NOT IN ('HOME', 'OTHER_LOCATION') THEN
      RAISE EXCEPTION 'इतर दिवस पाठासाठी ठिकाण प्रकार HOME किंवा OTHER_LOCATION आवश्यक आहे.';
    END IF;
  END IF;

  IF NEW.status = 'APPROVED' THEN
    PERFORM pg_advisory_xact_lock(
      hashtext(NEW.mandal_id::text || ':' || NEW.preferred_date::text)
    );

    SELECT pb.id INTO v_conflict_id
    FROM public.path_bookings pb
    WHERE pb.mandal_id = NEW.mandal_id
      AND pb.preferred_date = NEW.preferred_date
      AND pb.status = 'APPROVED'
      AND pb.id IS DISTINCT FROM NEW.id
      AND NEW.start_time < pb.end_time
      AND pb.start_time < NEW.end_time
    LIMIT 1;

    IF v_conflict_id IS NOT NULL THEN
      RAISE EXCEPTION 'या तारखेस व वेळेत आधीच मंजूर (Approved) पाठ बुकिंग आहे. कृपया दुसरी वेळ किंवा तारीख निवडा.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_validate_path_booking_rules ON public.path_bookings;
CREATE TRIGGER trg_validate_path_booking_rules
  BEFORE INSERT OR UPDATE ON public.path_bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_path_booking_rules();

ALTER TABLE public.path_bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS path_bookings_select ON public.path_bookings;
CREATE POLICY path_bookings_select ON public.path_bookings
  FOR SELECT TO authenticated
  USING (
    requested_by = (SELECT auth.uid())
    OR public.is_current_user_account_manager(mandal_id)
  );

DROP POLICY IF EXISTS path_bookings_insert ON public.path_bookings;
CREATE POLICY path_bookings_insert ON public.path_bookings
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'PENDING'
    AND (requested_by IS NULL OR requested_by = (SELECT auth.uid()))
    AND preferred_date > CURRENT_DATE
    AND (
      public.is_current_member(mandal_id)
      OR EXISTS (
        SELECT 1
        FROM public.registration_approval_requests rar
        WHERE rar.user_id = (SELECT auth.uid())
          AND rar.mandal_id = path_bookings.mandal_id
          AND rar.status = 'APPROVED'
      )
    )
  );

DROP POLICY IF EXISTS path_bookings_update ON public.path_bookings;
CREATE POLICY path_bookings_update ON public.path_bookings
  FOR UPDATE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id))
  WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS path_bookings_delete ON public.path_bookings;
CREATE POLICY path_bookings_delete ON public.path_bookings
  FOR DELETE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id));

-- Non-PII availability RPC (returns only APPROVED slots, no names/mobiles/addresses).
CREATE OR REPLACE FUNCTION public.get_path_booking_availability(
  p_mandal_id uuid,
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  booking_date date,
  booking_type text,
  start_time time,
  end_time time,
  status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT (
    public.is_current_member(p_mandal_id)
    OR public.is_current_user_account_manager(p_mandal_id)
    OR EXISTS (
      SELECT 1 FROM public.registration_approval_requests rar
      WHERE rar.user_id = auth.uid()
        AND rar.mandal_id = p_mandal_id
        AND rar.status = 'APPROVED'
    )
  ) THEN
    RAISE EXCEPTION 'Access denied for this Mandal availability.';
  END IF;

  RETURN QUERY
  SELECT
    pb.preferred_date,
    pb.booking_type,
    pb.start_time,
    pb.end_time,
    pb.status
  FROM public.path_bookings pb
  WHERE pb.mandal_id = p_mandal_id
    AND pb.preferred_date BETWEEN p_start_date AND p_end_date
    AND pb.status = 'APPROVED'
  ORDER BY pb.preferred_date ASC, pb.start_time ASC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_path_booking_availability(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_path_booking_availability(uuid, date, date) TO authenticated;

-- Atomic Admin/Co-Admin decision RPC with audit logging and conflict locking.
CREATE OR REPLACE FUNCTION public.decide_path_booking(
  p_booking_id uuid,
  p_status text,
  p_preferred_date date DEFAULT NULL,
  p_start_time time DEFAULT NULL,
  p_end_time time DEFAULT NULL,
  p_admin_note text DEFAULT NULL
)
RETURNS public.path_bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_old public.path_bookings;
  v_new public.path_bookings;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_status NOT IN ('APPROVED', 'REJECTED', 'CANCELLED', 'RESCHEDULED') THEN
    RAISE EXCEPTION 'Invalid booking decision status.';
  END IF;

  SELECT * INTO v_old
  FROM public.path_bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Path booking request not found.';
  END IF;

  IF NOT public.is_current_user_account_manager(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active Admin or Co-Admin accounts can manage bookings.';
  END IF;

  UPDATE public.path_bookings
  SET status = p_status,
      preferred_date = COALESCE(p_preferred_date, preferred_date),
      start_time = COALESCE(p_start_time, start_time),
      end_time = COALESCE(p_end_time, end_time),
      admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
      decided_by = auth.uid(),
      decided_at = now(),
      updated_at = now()
  WHERE id = v_old.id
  RETURNING * INTO v_new;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    v_old.mandal_id,
    auth.uid(),
    v_caller_email,
    'PATH_BOOKING_DECIDED',
    jsonb_build_object(
      'booking_id', v_new.id,
      'booking_type', v_new.booking_type,
      'preferred_date', v_new.preferred_date,
      'previous_status', v_old.status,
      'new_status', v_new.status
    )
  );

  RETURN v_new;
END;
$function$;

REVOKE ALL ON FUNCTION public.decide_path_booking(uuid, text, date, time, time, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_path_booking(uuid, text, date, time, time, text) TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.path_bookings TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_path_booking(p_booking_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_old public.path_bookings;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_old
  FROM public.path_bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Path booking request not found.';
  END IF;

  IF NOT public.is_current_user_account_manager(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active Admin or Co-Admin accounts can delete bookings.';
  END IF;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  DELETE FROM public.path_bookings WHERE id = v_old.id;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    v_old.mandal_id,
    auth.uid(),
    v_caller_email,
    'PATH_BOOKING_DELETED',
    jsonb_build_object(
      'booking_id', v_old.id,
      'booking_type', v_old.booking_type,
      'preferred_date', v_old.preferred_date,
      'previous_status', v_old.status
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_path_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_path_booking(uuid) TO authenticated;

COMMIT;
