-- Require a fresh, one-time per-user PIN proof before permanently deleting a Mandal directory member.
CREATE OR REPLACE FUNCTION public.delete_mandal_directory_member(
  p_mandal_id uuid,
  p_member_id uuid,
  p_reason text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_member public.mandal_directory_members%ROWTYPE;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_main_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only the main administrator may permanently delete directory members.';
  END IF;

  PERFORM public.consume_recent_user_pin(p_mandal_id, auth.uid());

  IF p_member_id IS NULL THEN
    RAISE EXCEPTION 'Directory member ID is required.';
  END IF;

  SELECT * INTO v_member
  FROM public.mandal_directory_members
  WHERE id = p_member_id AND mandal_id = p_mandal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Directory member not found.';
  END IF;

  DELETE FROM public.mandal_directory_members
  WHERE id = v_member.id AND mandal_id = p_mandal_id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log(
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    p_mandal_id, auth.uid(), v_caller_email, 'DIRECTORY_MEMBER_DELETED',
    jsonb_build_object(
      'member_id', v_member.id,
      'name', v_member.name,
      'designation', v_member.designation,
      'reason', NULLIF(btrim(p_reason), ''),
      'pin_verified', true
    )
  );

  RETURN true;
END;
$function$;
