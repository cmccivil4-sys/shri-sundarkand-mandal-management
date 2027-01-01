CREATE TABLE public.mandal_members (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL CONSTRAINT mandal_members_user_id_fkey
    REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE public.path_bookings (
  id uuid PRIMARY KEY,
  booked_by uuid NOT NULL CONSTRAINT path_bookings_booked_by_fkey
    REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_by uuid CONSTRAINT path_bookings_reviewed_by_fkey
    REFERENCES auth.users(id)
);

CREATE TABLE public.path_booking_slots (
  id uuid PRIMARY KEY,
  created_by uuid CONSTRAINT path_booking_slots_created_by_fkey
    REFERENCES auth.users(id)
);

CREATE TABLE public.path_booking_settings (
  id uuid PRIMARY KEY,
  updated_by uuid CONSTRAINT path_booking_settings_updated_by_fkey
    REFERENCES auth.users(id)
);

-- Historical actor snapshots intentionally have no FK so they survive account
-- deletion and remain attributable in immutable booking history.
CREATE TABLE public.path_booking_history (
  id uuid PRIMARY KEY,
  actor_user_id uuid NOT NULL,
  snapshot jsonb NOT NULL
);

INSERT INTO auth.users(id,email) VALUES
  ('11111111-1111-4111-8111-111111111111','deleted@example.invalid'),
  ('22222222-2222-4222-8222-222222222222','retained@example.invalid');

INSERT INTO public.mandal_members(id,user_id) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222');

INSERT INTO public.path_bookings(id,booked_by,reviewed_by) VALUES
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222');

INSERT INTO public.path_booking_slots(id,created_by) VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','11111111-1111-4111-8111-111111111111'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff','22222222-2222-4222-8222-222222222222');

INSERT INTO public.path_booking_settings(id,updated_by) VALUES
  ('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111'),
  ('88888888-8888-4888-8888-888888888888','22222222-2222-4222-8222-222222222222');

INSERT INTO public.path_booking_history(id,actor_user_id,snapshot) VALUES
  ('77777777-7777-4777-8777-777777777777','11111111-1111-4111-8111-111111111111','{"event":"booking-created"}'::jsonb);
