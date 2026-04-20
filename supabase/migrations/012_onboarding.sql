-- 012_onboarding.sql
-- Adds `salon_profiles.onboarded_at` so we can route first-login users to
-- /settings/ (the Profile screen) for a brief welcome + setup flow, while
-- repeat users go straight to /home/ as before. New rows created by the
-- 006 auto-create trigger come in with NULL (no change needed there).
--
-- Existing rows get backfilled to NOW() so no one currently signed in sees
-- the onboarding again on their next login.
--
-- Rollback:
--   ALTER TABLE salon_profiles DROP COLUMN onboarded_at;

BEGIN;

ALTER TABLE salon_profiles ADD COLUMN onboarded_at TIMESTAMPTZ NULL;

COMMENT ON COLUMN salon_profiles.onboarded_at IS
  'NULL until the user has been through the first-login Profile onboarding. Set to NOW() the first time /settings/ loads (or when the user taps "Continue to Home").';

UPDATE salon_profiles
   SET onboarded_at = NOW()
 WHERE onboarded_at IS NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
