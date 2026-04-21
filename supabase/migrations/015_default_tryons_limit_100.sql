-- 015_default_tryons_limit_100.sql
-- Drops the new-salon default credit grant from 200 to 100. Existing
-- salon_profiles rows are left at whatever they already hold — this only
-- changes the amount new auth users receive on signup.
--
-- Rollback: replace `100` with `200` and rerun.

BEGIN;

CREATE OR REPLACE FUNCTION handle_new_salon_auth_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp AS $$
BEGIN
  INSERT INTO salon_profiles (id, salon_name, tryons_limit, tryons_used)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'salon_name', ''), 'Salon'),
    100,
    0
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

COMMIT;
