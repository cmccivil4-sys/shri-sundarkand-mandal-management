SELECT public.test_clear_pin_proofs();
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT set_config('test.is_manager', 'true', false);
SET ROLE authenticated;

DO $program_insert_requires_pin$
DECLARE v_message text;
BEGIN
  BEGIN
    INSERT INTO public.programs(mandal_id,title)
    VALUES ('22222222-2222-4222-8222-222222222222','No PIN');
    RAISE EXCEPTION 'Expected program insert without PIN to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$program_insert_requires_pin$;

SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
DO $program_insert_consumes_pin$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.programs(mandal_id,title)
  VALUES ('22222222-2222-4222-8222-222222222222','PIN approved')
  RETURNING id INTO v_id;
  PERFORM set_config('test.program_id', v_id::text, false);
END;
$program_insert_consumes_pin$;

DO $program_update_requires_pin$
DECLARE v_message text; v_id uuid;
BEGIN
  v_id := current_setting('test.program_id')::uuid;
  BEGIN
    UPDATE public.programs SET title='Update without PIN' WHERE id=v_id;
    RAISE EXCEPTION 'Expected program update without PIN to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$program_update_requires_pin$;

SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
DO $program_update_consumes_pin$
DECLARE v_id uuid; v_title text;
BEGIN
  v_id := current_setting('test.program_id')::uuid;
  UPDATE public.programs SET title='PIN approved update' WHERE id=v_id;
  SELECT title INTO v_title FROM public.programs WHERE id=v_id;
  IF v_title IS DISTINCT FROM 'PIN approved update' THEN
    RAISE EXCEPTION 'PIN-authorized program update did not persist';
  END IF;
END;
$program_update_consumes_pin$;

DO $program_update_replay_fails$
DECLARE v_message text; v_id uuid;
BEGIN
  v_id := current_setting('test.program_id')::uuid;
  BEGIN
    UPDATE public.programs SET title='Replay' WHERE id=v_id;
    RAISE EXCEPTION 'Expected program update PIN replay to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$program_update_replay_fails$;

RESET ROLE;

-- Trusted service-role writes are not interactive user actions and remain
-- available to server-side jobs without consuming a user PIN.
SELECT set_config('request.jwt.claim.role', 'service_role', false);
SET ROLE service_role;
INSERT INTO public.programs(mandal_id,title)
VALUES ('22222222-2222-4222-8222-222222222222','Trusted service update');
RESET ROLE;

SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT 'PIN program mutation contract tests passed' AS result;
