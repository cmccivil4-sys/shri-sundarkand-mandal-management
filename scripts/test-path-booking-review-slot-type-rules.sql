-- Isolated PostgreSQL contract tests for Path Booking approval/reschedule rules.
\set ON_ERROR_STOP on

CREATE TABLE public.mandals (id uuid PRIMARY KEY);
CREATE TABLE public.path_booking_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id),
  service_date date NOT NULL,
  booking_type text NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.path_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id),
  slot_id uuid NOT NULL REFERENCES public.path_booking_slots(id),
  booked_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  reviewed_by uuid,
  reviewed_at timestamptz,
  admin_notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.path_booking_settings (
  mandal_id uuid PRIMARY KEY REFERENCES public.mandals(id),
  travel_buffer_minutes integer NOT NULL DEFAULT 0
);
CREATE TABLE public.admin_audit_log (
  mandal_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  action text NOT NULL,
  details jsonb NOT NULL
);
CREATE OR REPLACE FUNCTION public.is_current_user_account_manager(p_mandal_id uuid)
RETURNS boolean LANGUAGE sql STABLE
AS $function$ SELECT COALESCE(current_setting('test.is_manager', true), 'false') = 'true' $function$;

INSERT INTO public.mandals VALUES
 ('22222222-2222-4222-8222-222222222222'),
 ('33333333-3333-4333-8333-333333333333');
INSERT INTO public.path_booking_settings VALUES
 ('22222222-2222-4222-8222-222222222222', 0),
 ('33333333-3333-4333-8333-333333333333', 0);

-- Apply the forward migration after the minimum existing schema contract is present.
\ir ../supabase/migrations/20270101120000_path_booking_review_slot_type_rules.sql

SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SELECT set_config('test.is_manager', 'true', false);

DO $$
DECLARE
  v_sat date := CURRENT_DATE + ((6 - EXTRACT(ISODOW FROM CURRENT_DATE)::integer + 7) % 7) + 7;
  v_weekday date;
  v_temple uuid;
  v_home uuid;
  v_other uuid;
  v_wrong_type uuid;
  v_cross_mandal uuid;
  v_booking uuid;
BEGIN
  v_weekday := v_sat + 2;

  -- Valid Saturday temple slot is accepted and can be approved.
  INSERT INTO public.path_booking_slots (mandal_id, service_date, booking_type, start_time, end_time)
  VALUES ('22222222-2222-4222-8222-222222222222', v_sat, 'TEMPLE', TIME '18:00', TIME '21:30')
  RETURNING id INTO v_temple;
  INSERT INTO public.path_bookings (mandal_id, slot_id, booked_by)
  VALUES ('22222222-2222-4222-8222-222222222222', v_temple, '11111111-1111-4111-8111-111111111111')
  RETURNING id INTO v_booking;
  PERFORM public.review_path_booking(v_booking, 'APPROVE', NULL, NULL);

  -- Valid weekday custom-time HOME and OTHER slots remain supported.
  INSERT INTO public.path_booking_slots (mandal_id, service_date, booking_type, start_time, end_time)
  VALUES
   ('22222222-2222-4222-8222-222222222222', v_weekday, 'HOME', TIME '10:00', TIME '12:00'),
   ('22222222-2222-4222-8222-222222222222', v_weekday, 'OTHER', TIME '15:00', TIME '17:00')
  RETURNING id INTO v_home;
  INSERT INTO public.path_bookings (mandal_id, slot_id, booked_by)
  VALUES ('22222222-2222-4222-8222-222222222222', v_home, '11111111-1111-4111-8111-111111111111')
  RETURNING id INTO v_booking;
  PERFORM public.review_path_booking(v_booking, 'APPROVE', NULL, NULL);

  SELECT id INTO v_other FROM public.path_booking_slots
  WHERE mandal_id='22222222-2222-4222-8222-222222222222' AND booking_type='OTHER';
  INSERT INTO public.path_bookings (mandal_id, slot_id, booked_by)
  VALUES ('22222222-2222-4222-8222-222222222222', v_other, '11111111-1111-4111-8111-111111111111')
  RETURNING id INTO v_booking;
  PERFORM public.review_path_booking(v_booking, 'APPROVE', NULL, NULL);

  -- Wrong Saturday hours and wrong day/type are rejected by the slot constraint.
  BEGIN
    INSERT INTO public.path_booking_slots (mandal_id, service_date, booking_type, start_time, end_time)
    VALUES ('22222222-2222-4222-8222-222222222222', v_sat, 'TEMPLE', TIME '17:00', TIME '20:00');
    RAISE EXCEPTION 'Wrong Saturday temple hours were accepted.';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.path_booking_slots (mandal_id, service_date, booking_type, start_time, end_time)
    VALUES ('22222222-2222-4222-8222-222222222222', v_sat, 'HOME', TIME '10:00', TIME '12:00');
    RAISE EXCEPTION 'HOME slot on Saturday was accepted.';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.path_booking_slots (mandal_id, service_date, booking_type, start_time, end_time)
    VALUES ('22222222-2222-4222-8222-222222222222', v_weekday, 'TEMPLE', TIME '18:00', TIME '21:30');
    RAISE EXCEPTION 'TEMPLE slot on weekday was accepted.';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Cross-Mandal slot cannot be selected for a booking.
  INSERT INTO public.path_booking_slots (mandal_id, service_date, booking_type, start_time, end_time)
  VALUES ('33333333-3333-4333-8333-333333333333', v_weekday, 'HOME', TIME '11:00', TIME '13:00')
  RETURNING id INTO v_cross_mandal;
  INSERT INTO public.path_bookings (mandal_id, slot_id, booked_by)
  VALUES ('22222222-2222-4222-8222-222222222222', v_home, '11111111-1111-4111-8111-111111111111')
  RETURNING id INTO v_booking;
  BEGIN
    PERFORM public.review_path_booking(v_booking, 'RESCHEDULE', v_cross_mandal, NULL);
    RAISE EXCEPTION 'Cross-Mandal slot was accepted.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Cross-Mandal slot was accepted.' THEN RAISE; END IF;
  END;

  -- Reschedule cannot change a HOME request into an OTHER slot.
  INSERT INTO public.path_bookings (mandal_id, slot_id, booked_by)
  VALUES ('22222222-2222-4222-8222-222222222222', v_home, '11111111-1111-4111-8111-111111111111')
  RETURNING id INTO v_booking;
  BEGIN
    PERFORM public.review_path_booking(v_booking, 'RESCHEDULE', v_other, NULL);
    RAISE EXCEPTION 'Booking type mismatch was accepted.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Booking type mismatch was accepted.' THEN RAISE; END IF;
  END;

  IF (SELECT count(*) FROM public.admin_audit_log WHERE action IN ('PATH_BOOKING_APPROVE','PATH_BOOKING_RESCHEDULE')) <> 3 THEN
    RAISE EXCEPTION 'Expected three successful review audit events.';
  END IF;
END;
$$;
