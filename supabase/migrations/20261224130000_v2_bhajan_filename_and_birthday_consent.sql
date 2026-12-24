-- Version 2.0 Part 1D: finalize private library metadata and explicit birthday SMS consent.
ALTER TABLE public.bhajan_library_items
  ADD COLUMN IF NOT EXISTS file_name text;
UPDATE public.bhajan_library_items
SET file_name = title || CASE
  WHEN mime_type = 'application/pdf' THEN '.pdf'
  WHEN mime_type = 'application/msword' THEN '.doc'
  WHEN mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' THEN '.docx'
  WHEN mime_type = 'text/plain' THEN '.txt'
  WHEN mime_type = 'application/rtf' THEN '.rtf'
  ELSE ''
END
WHERE file_name IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'mandal_directory_birthday_consent_method_check'
      AND conrelid = 'public.mandal_directory_members'::regclass
  ) THEN
    ALTER TABLE public.mandal_directory_members
      ADD CONSTRAINT mandal_directory_birthday_consent_method_check
      CHECK (
        birthday_sms_consent_method IS NULL
        OR birthday_sms_consent_method IN ('WRITTEN', 'FORM', 'WHATSAPP', 'VERBAL')
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'mandal_directory_birthday_sms_consent_required'
      AND conrelid = 'public.mandal_directory_members'::regclass
  ) THEN
    ALTER TABLE public.mandal_directory_members
      ADD CONSTRAINT mandal_directory_birthday_sms_consent_required
      CHECK (
        birthday_sms_opt_in = false
        OR (birthday_sms_opt_in_at IS NOT NULL AND birthday_sms_consent_method IS NOT NULL)
      );
  END IF;
END $$;
