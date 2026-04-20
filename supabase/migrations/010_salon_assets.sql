-- 010_salon_assets.sql
-- Feature B.1: salon profile gets an avatar + cover photo. Both live in
-- a new private `salon-assets` bucket at `{salon_id}/avatar-<uuid>.<ext>`
-- and `{salon_id}/cover-<uuid>.<ext>`. `salon_profiles` stores the
-- current paths; on replace, the app writes the new file first and then
-- best-effort-deletes the old one.
--
-- Rollback:
--   ALTER TABLE salon_profiles DROP COLUMN avatar_path;
--   ALTER TABLE salon_profiles DROP COLUMN cover_path;
--   DROP POLICY salon_assets_storage_select ON storage.objects;
--   DROP POLICY salon_assets_storage_insert ON storage.objects;
--   DROP POLICY salon_assets_storage_update ON storage.objects;
--   DROP POLICY salon_assets_storage_delete ON storage.objects;
--   DELETE FROM storage.objects WHERE bucket_id = 'salon-assets';
--   DELETE FROM storage.buckets WHERE id = 'salon-assets';

BEGIN;

ALTER TABLE salon_profiles ADD COLUMN avatar_path TEXT;
ALTER TABLE salon_profiles ADD COLUMN cover_path TEXT;

-- Private bucket; signed URLs only (Gotcha #3).
INSERT INTO storage.buckets (id, name, public)
VALUES ('salon-assets', 'salon-assets', false)
ON CONFLICT (id) DO NOTHING;

-- RLS: salon sees + writes inside its own folder (folder[1] = auth.uid()).
-- Same pattern as the other three buckets.
CREATE POLICY salon_assets_storage_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'salon-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY salon_assets_storage_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'salon-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY salon_assets_storage_update ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'salon-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY salon_assets_storage_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'salon-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
