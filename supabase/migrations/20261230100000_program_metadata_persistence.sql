-- Persist all event metadata already collected and displayed by Programs.tsx.
-- Additive and safe for existing Production rows; no existing values are rewritten.
BEGIN;

ALTER TABLE public.programs
  ADD COLUMN IF NOT EXISTS title_en text,
  ADD COLUMN IF NOT EXISTS end_date date,
  ADD COLUMN IF NOT EXISTS event_time text,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'MANDAL_PROGRAM',
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'PUBLIC',
  ADD COLUMN IF NOT EXISTS recurrence_rule text NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS notify_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notify_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS related_links jsonb;

DO $program_metadata_constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_title_en_length_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_title_en_length_check
      CHECK (title_en IS NULL OR length(btrim(title_en)) <= 200);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_end_date_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_end_date_check
      CHECK (end_date IS NULL OR end_date >= date);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_event_time_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_event_time_check
      CHECK (event_time IS NULL OR event_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_location_length_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_location_length_check
      CHECK (location IS NULL OR length(btrim(location)) <= 300);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_category_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_category_check
      CHECK (category IN ('MANDAL_PROGRAM', 'SUNDARKAND_PATH', 'SPECIAL_RELIGIOUS', 'IMPORTANT_DAY'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_visibility_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_visibility_check
      CHECK (visibility IN ('PUBLIC', 'INTERNAL'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_recurrence_rule_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_recurrence_rule_check
      CHECK (recurrence_rule IN ('NONE', 'WEEKLY', 'MONTHLY', 'YEARLY'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_notify_version_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_notify_version_check
      CHECK (notify_version >= 1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.programs'::regclass AND conname = 'programs_related_links_array_check') THEN
    ALTER TABLE public.programs ADD CONSTRAINT programs_related_links_array_check
      CHECK (related_links IS NULL OR jsonb_typeof(related_links) = 'array');
  END IF;
END;
$program_metadata_constraints$;

CREATE INDEX IF NOT EXISTS programs_mandal_date_idx
  ON public.programs (mandal_id, date);

COMMIT;
