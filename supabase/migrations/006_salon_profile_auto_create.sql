-- 006_salon_profile_auto_create.sql
--
-- Auto-create a salon_profiles row whenever a new auth user is created. This
-- removes the "created manually by admin" footgun and makes signup flows
-- (automated or manual in dashboard) robust — tests, staging, and prod all
-- behave the same way.
--
-- The trigger reads an optional `salon_name` from auth user metadata (falling
-- back to 'Salon'). Default credit grant is 200 (matches the existing table
-- default, explicit here for clarity).
--
-- Backfill handles any existing auth.users row that doesn't already have a
-- salon_profiles row — notably `staging@bridal.test` created during Week 1.
--
-- Rollback:
--   DROP TRIGGER on_auth_user_created_salon ON auth.users;
--   DROP FUNCTION handle_new_salon_auth_user();
--   (Backfilled salon_profiles rows are left as-is — no recovery needed.)

BEGIN;

CREATE OR REPLACE FUNCTION handle_new_salon_auth_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp AS $$
BEGIN
  INSERT INTO salon_profiles (id, salon_name, tryons_limit, tryons_used)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'salon_name', ''), 'Salon'),
    200,
    0
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_salon ON auth.users;

CREATE TRIGGER on_auth_user_created_salon
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_salon_auth_user();

-- Backfill any auth.users that lack a salon_profiles row.
INSERT INTO salon_profiles (id, salon_name, tryons_limit, tryons_used)
SELECT u.id, 'Salon', 200, 0
FROM auth.users u
LEFT JOIN salon_profiles p ON p.id = u.id
WHERE p.id IS NULL;

COMMIT;
