-- Add indexed search for approved Sundarkand Reader sections and Bhajan Library first-line/title metadata.
ALTER TABLE public.sundarkand_reader_sections
  ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    to_tsvector('simple'::regconfig, coalesce(title,'') || ' ' || coalesce(section_key,'') || ' ' || coalesce(content,''))
  ) STORED;
CREATE INDEX IF NOT EXISTS sundarkand_reader_sections_search_idx
  ON public.sundarkand_reader_sections USING gin (search_vector);

ALTER TABLE public.bhajan_library_items
  ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    to_tsvector('simple'::regconfig, coalesce(title,'') || ' ' || coalesce(first_line,'') || ' ' || coalesce(category,'') || ' ' || coalesce(language,''))
  ) STORED;
CREATE INDEX IF NOT EXISTS bhajan_library_items_search_idx
  ON public.bhajan_library_items USING gin (search_vector);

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
    pg_catalog.ts_headline('simple'::regconfig,coalesce(s.content,''),
      pg_catalog.plainto_tsquery('simple'::regconfig,v_query),'MaxWords=24,MinWords=8'),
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

CREATE OR REPLACE FUNCTION public.search_bhajan_library(
  p_mandal_id uuid,
  p_query text,
  p_language text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_limit integer DEFAULT 30
)
RETURNS TABLE (id uuid,title text,language text,first_line text,category text,mime_type text,file_size_bytes bigint,file_name text,is_published boolean,sort_order integer)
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
  SELECT b.id,b.title,b.language,b.first_line,b.category,b.mime_type,b.file_size_bytes,b.file_name,b.is_published,b.sort_order
  FROM public.bhajan_library_items b
  WHERE b.mandal_id=p_mandal_id
    AND (v_is_manager OR b.is_published=true)
    AND (p_language IS NULL OR b.language=p_language)
    AND (p_category IS NULL OR b.category=p_category)
    AND (b.search_vector @@ pg_catalog.plainto_tsquery('simple'::regconfig,v_query)
      OR pg_catalog.strpos(pg_catalog.lower(coalesce(b.title,'') || ' ' || coalesce(b.first_line,'') || ' ' || coalesce(b.category,'')),pg_catalog.lower(v_query))>0)
  ORDER BY b.sort_order,b.title
  LIMIT v_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.search_sundarkand_reader(uuid,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.search_sundarkand_reader(uuid,text,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.search_bhajan_library(uuid,text,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.search_bhajan_library(uuid,text,text,text,integer) TO authenticated;
