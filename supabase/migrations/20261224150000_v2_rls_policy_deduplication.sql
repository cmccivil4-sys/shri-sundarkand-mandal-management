-- Remove redundant permissive SELECT paths: read policies already include manager visibility.
DROP POLICY IF EXISTS path_booking_settings_manage ON public.path_booking_settings;
CREATE POLICY path_booking_settings_manage_insert
ON public.path_booking_settings FOR INSERT TO authenticated
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY path_booking_settings_manage_update
ON public.path_booking_settings FOR UPDATE TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS bhajan_library_manage ON public.bhajan_library_items;
CREATE POLICY bhajan_library_manage_insert
ON public.bhajan_library_items FOR INSERT TO authenticated
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY bhajan_library_manage_update
ON public.bhajan_library_items FOR UPDATE TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY bhajan_library_manage_delete
ON public.bhajan_library_items FOR DELETE TO authenticated
USING (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS sundarkand_reader_sections_manage ON public.sundarkand_reader_sections;
CREATE POLICY sundarkand_reader_sections_manage_insert
ON public.sundarkand_reader_sections FOR INSERT TO authenticated
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY sundarkand_reader_sections_manage_update
ON public.sundarkand_reader_sections FOR UPDATE TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY sundarkand_reader_sections_manage_delete
ON public.sundarkand_reader_sections FOR DELETE TO authenticated
USING (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS mandal_music_playlists_manage ON public.mandal_music_playlists;
CREATE POLICY mandal_music_playlists_manage_insert
ON public.mandal_music_playlists FOR INSERT TO authenticated
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY mandal_music_playlists_manage_update
ON public.mandal_music_playlists FOR UPDATE TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY mandal_music_playlists_manage_delete
ON public.mandal_music_playlists FOR DELETE TO authenticated
USING (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS mandal_music_playlist_items_manage ON public.mandal_music_playlist_items;
CREATE POLICY mandal_music_playlist_items_manage_insert
ON public.mandal_music_playlist_items FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.mandal_music_playlists p
    WHERE p.id = playlist_id AND public.is_current_user_account_manager(p.mandal_id)
  )
);
CREATE POLICY mandal_music_playlist_items_manage_update
ON public.mandal_music_playlist_items FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.mandal_music_playlists p
    WHERE p.id = playlist_id AND public.is_current_user_account_manager(p.mandal_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.mandal_music_playlists p
    WHERE p.id = playlist_id AND public.is_current_user_account_manager(p.mandal_id)
  )
);
CREATE POLICY mandal_music_playlist_items_manage_delete
ON public.mandal_music_playlist_items FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.mandal_music_playlists p
    WHERE p.id = playlist_id AND public.is_current_user_account_manager(p.mandal_id)
  )
);

DROP POLICY IF EXISTS app_release_metadata_manage ON public.app_release_metadata;
CREATE POLICY app_release_metadata_manage_insert
ON public.app_release_metadata FOR INSERT TO authenticated
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY app_release_metadata_manage_update
ON public.app_release_metadata FOR UPDATE TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));
CREATE POLICY app_release_metadata_manage_delete
ON public.app_release_metadata FOR DELETE TO authenticated
USING (public.is_current_user_account_manager(mandal_id));
