-- Durable Path Booking lifecycle: requester cancellation, immutable history and notification events.
-- This migration records lifecycle events only. It does not send push, SMS, email or WhatsApp.
BEGIN;

CREATE TABLE IF NOT EXISTS public.path_booking_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id uuid NOT NULL,
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE RESTRICT,
  requester_user_id uuid NOT NULL,
  actor_user_id uuid,
  event_type text NOT NULL CHECK (event_type IN (
    'REQUEST_RECEIVED', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'CANCELLED', 'DETAILS_UPDATED', 'RECORD_REMOVED'
  )),
  previous_status text,
  new_status text,
  previous_slot_id uuid,
  new_slot_id uuid,
  booking_snapshot jsonb NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS path_booking_history_mandal_time_idx
  ON public.path_booking_history (mandal_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS path_booking_history_requester_time_idx
  ON public.path_booking_history (mandal_id, requester_user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS path_booking_history_booking_time_idx
  ON public.path_booking_history (booking_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.path_booking_notification_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id uuid NOT NULL,
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE RESTRICT,
  recipient_user_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'REQUEST_RECEIVED', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'CANCELLED'
  )),
  channel text NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP', 'PUSH', 'SMS', 'EMAIL', 'WHATSAPP')),
  delivery_status text NOT NULL DEFAULT 'EVENT_RECORDED' CHECK (delivery_status IN (
    'EVENT_RECORDED', 'QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'NOT_CONFIGURED'
  )),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS path_booking_notification_recipient_idx
  ON public.path_booking_notification_events (mandal_id, recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS path_booking_notification_pending_idx
  ON public.path_booking_notification_events (delivery_status, created_at)
  WHERE delivery_status IN ('QUEUED', 'FAILED');

ALTER TABLE public.path_booking_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.path_booking_notification_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.path_booking_history, public.path_booking_notification_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.path_booking_history, public.path_booking_notification_events TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.path_booking_history_id_seq,
  public.path_booking_notification_events_id_seq TO service_role;

DROP POLICY IF EXISTS path_booking_history_owner_or_manager ON public.path_booking_history;
CREATE POLICY path_booking_history_owner_or_manager
ON public.path_booking_history FOR SELECT TO authenticated
USING (
  requester_user_id = (SELECT auth.uid())
  OR public.is_current_user_account_manager(mandal_id)
);

DROP POLICY IF EXISTS path_booking_notification_owner_or_manager ON public.path_booking_notification_events;
CREATE POLICY path_booking_notification_owner_or_manager
ON public.path_booking_notification_events FOR SELECT TO authenticated
USING (
  recipient_user_id = (SELECT auth.uid())
  OR public.is_current_user_account_manager(mandal_id)
);

CREATE OR REPLACE FUNCTION public.record_path_booking_lifecycle_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_event_type text;
  v_old_status text;
  v_new_status text;
  v_requester uuid;
  v_mandal_id uuid;
  v_booking_id uuid;
  v_old_slot uuid;
  v_new_slot uuid;
  v_snapshot jsonb;
  v_actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_event_type := 'REQUEST_RECEIVED';
    v_requester := NEW.booked_by;
    v_mandal_id := NEW.mandal_id;
    v_booking_id := NEW.id;
    v_new_status := NEW.status;
    v_new_slot := NEW.slot_id;
    v_snapshot := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status IS NOT DISTINCT FROM NEW.status
       AND OLD.slot_id IS NOT DISTINCT FROM NEW.slot_id
       AND OLD.admin_notes IS NOT DISTINCT FROM NEW.admin_notes
       AND OLD.participants_count IS NOT DISTINCT FROM NEW.participants_count
       AND OLD.family_name IS NOT DISTINCT FROM NEW.family_name
       AND OLD.mobile IS NOT DISTINCT FROM NEW.mobile
       AND OLD.address IS NOT DISTINCT FROM NEW.address
       AND OLD.special_instructions IS NOT DISTINCT FROM NEW.special_instructions THEN
      RETURN NEW;
    END IF;

    v_old_status := OLD.status;
    v_new_status := NEW.status;
    v_requester := NEW.booked_by;
    v_mandal_id := NEW.mandal_id;
    v_booking_id := NEW.id;
    v_old_slot := OLD.slot_id;
    v_new_slot := NEW.slot_id;
    v_snapshot := to_jsonb(NEW);

    IF NEW.status = 'APPROVED' AND OLD.status IS DISTINCT FROM 'APPROVED' THEN
      v_event_type := 'APPROVED';
    ELSIF NEW.status = 'REJECTED' AND OLD.status IS DISTINCT FROM 'REJECTED' THEN
      v_event_type := 'REJECTED';
    ELSIF NEW.status = 'CANCELLED' AND OLD.status IS DISTINCT FROM 'CANCELLED' THEN
      v_event_type := 'CANCELLED';
    ELSIF NEW.status = 'RESCHEDULED' OR NEW.slot_id IS DISTINCT FROM OLD.slot_id THEN
      v_event_type := 'RESCHEDULED';
    ELSE
      v_event_type := 'DETAILS_UPDATED';
    END IF;
  ELSE
    v_event_type := 'RECORD_REMOVED';
    v_requester := OLD.booked_by;
    v_mandal_id := OLD.mandal_id;
    v_booking_id := OLD.id;
    v_old_status := OLD.status;
    v_old_slot := OLD.slot_id;
    v_snapshot := to_jsonb(OLD);
  END IF;

  INSERT INTO public.path_booking_history (
    booking_id, mandal_id, requester_user_id, actor_user_id, event_type,
    previous_status, new_status, previous_slot_id, new_slot_id, booking_snapshot
  ) VALUES (
    v_booking_id, v_mandal_id, v_requester, v_actor, v_event_type,
    v_old_status, v_new_status, v_old_slot, v_new_slot, v_snapshot
  );

  IF v_event_type NOT IN ('RECORD_REMOVED', 'DETAILS_UPDATED') THEN
    INSERT INTO public.path_booking_notification_events (
      booking_id, mandal_id, recipient_user_id, event_type, channel,
      delivery_status, payload
    ) VALUES (
      v_booking_id, v_mandal_id, v_requester, v_event_type, 'IN_APP',
      'EVENT_RECORDED',
      jsonb_build_object(
        'bookingId', v_booking_id,
        'eventType', v_event_type,
        'previousStatus', v_old_status,
        'status', v_new_status,
        'slotId', v_new_slot
      )
    );
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_path_booking_lifecycle_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_path_booking_lifecycle_event ON public.path_bookings;
CREATE TRIGGER trg_path_booking_lifecycle_event
AFTER INSERT OR UPDATE OR DELETE ON public.path_bookings
FOR EACH ROW EXECUTE FUNCTION public.record_path_booking_lifecycle_event();

-- Do not allow direct row deletion: preserve the full booking record and transition history.
REVOKE DELETE ON public.path_bookings FROM authenticated;

CREATE OR REPLACE FUNCTION public.cancel_own_path_booking(p_booking_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.path_bookings%ROWTYPE;
  v_start timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_booking
  FROM public.path_bookings
  WHERE id = p_booking_id
    AND booked_by = v_actor
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found or you do not have permission to cancel it.';
  END IF;

  -- Idempotent retry: only the original requester may receive this success.
  IF v_booking.status = 'CANCELLED' THEN
    RETURN v_booking.id;
  END IF;

  IF v_booking.status NOT IN ('PENDING', 'APPROVED', 'RESCHEDULED') THEN
    RAISE EXCEPTION 'Only pending or confirmed bookings can be cancelled.';
  END IF;

  SELECT (s.service_date + s.start_time) AT TIME ZONE 'Asia/Kolkata'
    INTO v_start
  FROM public.path_booking_slots s
  WHERE s.id = v_booking.slot_id
    AND s.mandal_id = v_booking.mandal_id;

  IF v_start IS NULL OR v_start <= now() THEN
    RAISE EXCEPTION 'A booking cannot be cancelled after its scheduled start time.';
  END IF;

  UPDATE public.path_bookings
  SET status = 'CANCELLED',
      reviewed_by = v_actor,
      reviewed_at = now(),
      admin_notes = COALESCE(admin_notes, 'Cancelled by requester'),
      updated_at = now()
  WHERE id = v_booking.id;

  RETURN v_booking.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_own_path_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_own_path_booking(uuid) TO authenticated;

COMMIT;
