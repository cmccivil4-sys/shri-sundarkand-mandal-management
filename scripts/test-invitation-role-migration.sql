-- Disposable PostgreSQL contract tests for the member-only invitation RPC migration.
-- This file is executed after the migration against an isolated CI database.

INSERT INTO public.mandals (id)
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

INSERT INTO auth.users (id,email,email_confirmed_at) VALUES
  ('10000000-0000-4000-8000-000000000001','new-member@example.invalid',now()),
  ('10000000-0000-4000-8000-000000000002','inactive-member@example.invalid',now()),
  ('10000000-0000-4000-8000-000000000003','inactive-coadmin@example.invalid',now()),
  ('10000000-0000-4000-8000-000000000004','active-coadmin@example.invalid',now()),
  ('10000000-0000-4000-8000-000000000005','admin@example.invalid',now()),
  ('10000000-0000-4000-8000-000000000006','mismatch@example.invalid',now());

INSERT INTO public.mandal_members (
  mandal_id,user_id,role,is_active,deactivated_at,deactivation_reason
) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000002','member',false,now(),'test'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000003','sub_admin',false,now(),'test'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000004','sub_admin',true,NULL,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000005','admin',true,NULL,NULL);

INSERT INTO public.mandal_invitations (
  mandal_id,email,role,token_hash,expires_at,used,revoked_at
) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','new-member@example.invalid','member',repeat('a',64),now()+interval '1 day',false,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','inactive-member@example.invalid','member',repeat('b',64),now()+interval '1 day',false,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','inactive-coadmin@example.invalid','member',repeat('c',64),now()+interval '1 day',false,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','active-coadmin@example.invalid','member',repeat('d',64),now()+interval '1 day',false,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin@example.invalid','member',repeat('e',64),now()+interval '1 day',false,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','different-recipient@example.invalid','member',repeat('f',64),now()+interval '1 day',false,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','new-member@example.invalid','sub_admin',repeat('1',64),now()+interval '1 day',false,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','new-member@example.invalid','member',repeat('2',64),now()-interval '1 day',false,NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','new-member@example.invalid','member',repeat('3',64),now()+interval '1 day',false,now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','new-member@example.invalid','member',repeat('4',64),now()+interval '1 day',true,NULL);

DO $$
DECLARE
  v_rejected boolean;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
  PERFORM set_config('request.jwt.claims','{"user_metadata":{"full_name":"New Member"}}',true);
  IF NOT public.accept_invitation(repeat('a',64)) THEN RAISE EXCEPTION 'New member invitation was not accepted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mandal_members WHERE user_id='10000000-0000-4000-8000-000000000001' AND mandal_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND role='member' AND is_active) THEN
    RAISE EXCEPTION 'New invitee was not created as an active member';
  END IF;

  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
  IF NOT public.accept_invitation(repeat('b',64)) THEN RAISE EXCEPTION 'Inactive member invitation was not accepted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mandal_members WHERE user_id='10000000-0000-4000-8000-000000000002' AND role='member' AND is_active AND deactivated_at IS NULL) THEN
    RAISE EXCEPTION 'Inactive member was not correctly reactivated';
  END IF;

  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
  v_rejected := false;
  BEGIN PERFORM public.accept_invitation(repeat('c',64)); EXCEPTION WHEN OTHERS THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Inactive Co-Admin was unexpectedly reactivated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mandal_members WHERE user_id='10000000-0000-4000-8000-000000000003' AND role='sub_admin' AND NOT is_active) THEN
    RAISE EXCEPTION 'Rejected Co-Admin membership changed';
  END IF;
  IF (SELECT used FROM public.mandal_invitations WHERE token_hash=repeat('c',64)) THEN RAISE EXCEPTION 'Rejected Co-Admin invitation was consumed'; END IF;

  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
  v_rejected := false;
  BEGIN PERFORM public.accept_invitation(repeat('d',64)); EXCEPTION WHEN OTHERS THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Active Co-Admin unexpectedly accepted a member invite'; END IF;

  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
  v_rejected := false;
  BEGIN PERFORM public.accept_invitation(repeat('e',64)); EXCEPTION WHEN OTHERS THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Admin unexpectedly accepted a member invite'; END IF;

  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000006',true);
  v_rejected := false;
  BEGIN PERFORM public.accept_invitation(repeat('f',64)); EXCEPTION WHEN OTHERS THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Email-mismatched invitation was unexpectedly accepted'; END IF;

  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
  v_rejected := false;
  BEGIN PERFORM public.accept_invitation(repeat('1',64)); EXCEPTION WHEN OTHERS THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Non-member invitation role was unexpectedly accepted'; END IF;

  v_rejected := false;
  BEGIN PERFORM public.accept_invitation(repeat('2',64)); EXCEPTION WHEN OTHERS THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Expired invitation was unexpectedly accepted'; END IF;

  v_rejected := false;
  BEGIN PERFORM public.accept_invitation(repeat('3',64)); EXCEPTION WHEN OTHERS THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Revoked invitation was unexpectedly accepted'; END IF;

  v_rejected := false;
  BEGIN PERFORM public.accept_invitation(repeat('4',64)); EXCEPTION WHEN OTHERS THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Used invitation was unexpectedly accepted'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.admin_audit_log WHERE action='INVITATION_ACCEPTED' AND target_user_id='10000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'Successful invitation acceptance was not audited';
  END IF;
END;
$$;

SELECT 'Invitation role escalation contract tests passed.' AS result;
