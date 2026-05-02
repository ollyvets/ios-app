-- 017_salon_suspension.sql
-- Adds `suspended_at timestamptz null` to salon_profiles. Admins flip this
-- via the admin-suspend-salon edge function to temporarily block a salon
-- from signing in. No data is touched — this is a pause, not a delete.
--
-- Unsuspend clears the column back to null. All existing rows stay active
-- (backfill is a no-op).
--
-- The client-side check lives in auth-context.signIn; defense-in-depth check
-- lives in generate-fitting. No RLS policy changes — RLS still sees
-- suspended rows as belonging to their owner (so an admin un-suspend still
-- works via RLS if we ever switched away from the service-role edge fn).
--
-- Rollback:
--   ALTER TABLE salon_profiles DROP COLUMN suspended_at;

BEGIN;

ALTER TABLE salon_profiles ADD COLUMN suspended_at timestamptz DEFAULT NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
