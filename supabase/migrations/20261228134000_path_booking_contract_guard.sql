-- Production/Staging contract guard for the V2 Path Booking schema.
-- The canonical table and RPC definitions are introduced by
-- 20261224100000_v2_path_booking_and_program_read_access.sql and refined by
-- 20261228100000_path_booking_calendar_audit_fixes.sql.
-- Production was upgraded from the legacy persistence model with an additive,
-- data-preserving rollout on 28 Dec 2026. This guard keeps both environments
-- aligned and fails CI/deployment if the frontend contract regresses.

DO $guard$
DECLARE
  v_missing text[];
  v_calendar_result text;
BEGIN
  SELECT array_agg(required.column_name ORDER BY required.column_name)
  INTO v_missing
  FROM (VALUES
    ('path_booking_slots','id'),
    ('path_booking_slots','mandal_id'),
    ('path_booking_slots','service_date'),
    ('path_booking_slots','booking_type'),
    ('path_booking_slots','start_time'),
    ('path_booking_slots','end_time'),
    ('path_booking_slots','is_active'),
    ('path_bookings','id'),
    ('path_bookings','mandal_id'),
    ('path_bookings','slot_id'),
    ('path_bookings','booked_by'),
    ('path_bookings','family_name'),
    ('path_bookings','mobile'),
    ('path_bookings','address'),
    ('path_bookings','special_instructions'),
    ('path_bookings','status'),
    ('path_bookings','admin_notes'),
    ('path_booking_settings','mandal_id'),
    ('path_booking_settings','travel_buffer_minutes')
  ) AS required(table_name,column_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema='public'
      AND c.table_name=required.table_name
      AND c.column_name=required.column_name
  );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'V2 Path Booking schema is incomplete. Missing table/column entries: %', v_missing;
  END IF;

  IF to_regprocedure('public.create_path_booking(uuid,text,text,text,text)') IS NULL
     OR to_regprocedure('public.review_path_booking(uuid,text,uuid,text)') IS NULL
     OR to_regprocedure('public.get_path_booking_calendar(date,date)') IS NULL
     OR to_regprocedure('public.get_path_booking_program_events(date,date)') IS NULL
     OR to_regprocedure('public.is_current_user_program_reader(uuid)') IS NULL THEN
    RAISE EXCEPTION 'V2 Path Booking secure RPC/helper contract is incomplete.';
  END IF;

  SELECT pg_get_function_result('public.get_path_booking_calendar(date,date)'::regprocedure)
  INTO v_calendar_result;
  IF v_calendar_result <> 'TABLE(service_date date, start_time time without time zone, end_time time without time zone, availability text)' THEN
    RAISE EXCEPTION 'Calendar RPC return shape does not match the frontend contract: %', v_calendar_result;
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.path_booking_slots'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.path_booking_settings'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.path_bookings'::regclass) THEN
    RAISE EXCEPTION 'RLS must be enabled on all V2 Path Booking tables.';
  END IF;

  IF has_table_privilege('authenticated','public.path_bookings','INSERT')
     OR has_table_privilege('authenticated','public.path_bookings','UPDATE')
     OR has_table_privilege('authenticated','public.path_bookings','DELETE') THEN
    RAISE EXCEPTION 'Direct authenticated writes to path_bookings must remain revoked; use secure RPCs.';
  END IF;

  IF has_function_privilege('anon','public.create_path_booking(uuid,text,text,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.review_path_booking(uuid,text,uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.get_path_booking_calendar(date,date)','EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous execution of Path Booking RPCs must remain revoked.';
  END IF;
END;
$guard$;
