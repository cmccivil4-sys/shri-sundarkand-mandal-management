CREATE OR REPLACE FUNCTION public.search_sundarkand_reader(
  p_mandal_id uuid,
  p_query text,
  p_language text DEFAULT NULL,
  p_limit integer DEFAULT 30
)
RETURNS TABLE (id uuid,section_key text,title text,language text,snippet text,is_approved boolean,sort_order integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_query text := btrim(coalesce(p_query,''));
  v_limit integer := greatest(1, least(coalesce(p_limit,30),50));
  v_is_manager boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_user_program_reader(p_mandal_id) THEN
    RAISE EXCEPTION 'Approved Mandal reader access is required.';
  END IF;
  IF length(v_query) < 2 OR length(v_query) > 120 THEN
    RAISE EXCEPTION 'Search text must contain between 2 and 120 characters.';
  END IF;
  v_is_manager := public.is_current_user_account_manager(p_mandal_id);
  RETURN QUERY
  SELECT s.id,s.section_key,s.title,s.language,
    CASE
      WHEN pg_catalog.strpos(pg_catalog.lower(coalesce(s.content,'')),pg_catalog.lower(v_query))>0
      THEN substring(s.content FROM greatest(1,pg_catalog.strpos(pg_catalog.lower(coalesce(s.content,'')),pg_catalog.lower(v_query))-80) FOR 240)
      ELSE left(coalesce(s.content,''),240)
    END,
    s.is_approved,s.sort_order
  FROM public.sundarkand_reader_sections s
  WHERE s.mandal_id=p_mandal_id
    AND (v_is_manager OR s.is_approved=true)
    AND (p_language IS NULL OR s.language=p_language)
    AND (s.search_vector @@ pg_catalog.plainto_tsquery('simple'::regconfig,v_query)
      OR pg_catalog.strpos(pg_catalog.lower(coalesce(s.content,'') || ' ' || coalesce(s.title,'')),pg_catalog.lower(v_query))>0)
  ORDER BY s.sort_order,s.title
  LIMIT v_limit;
END;
$function$;
