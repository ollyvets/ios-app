-- 016_admins.sql
-- Introduces the `admins` table, `is_admin()` helper, and admin-scoped
-- SELECT RLS policies across all salon-owned tables.
--
-- Admin writes (create salon, top up credits, suspend) go through edge
-- functions with the service-role key — they re-check is_admin() inside.
-- So there are no admin UPDATE/INSERT/DELETE policies here; only SELECT.
--
-- Seeding admins is environment-specific. After this migration ships,
-- manually insert the admin user UUIDs per env:
--   INSERT INTO admins (user_id) VALUES ('<uuid>') ON CONFLICT DO NOTHING;
--
-- Rollback:
--   DROP POLICY admins_select_self ON admins;
--   DROP POLICY salon_profiles_select_admin ON salon_profiles;
--   DROP POLICY dresses_select_admin ON dresses;
--   DROP POLICY brides_select_admin ON brides;
--   DROP POLICY bride_photos_select_admin ON bride_photos;
--   DROP POLICY fittings_select_admin ON fittings;
--   DROP POLICY fitting_images_select_admin ON fitting_images;
--   DROP POLICY credit_tx_select_admin ON credit_transactions;
--   DROP FUNCTION is_admin(uuid);
--   DROP TABLE admins;

BEGIN;

CREATE TABLE admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE admins ENABLE ROW LEVEL SECURITY;

-- Admins can see their own row — the app uses this to flip `isAdmin` in
-- the auth context. Non-admins get an empty result. No INSERT/UPDATE/DELETE
-- policies: admin membership is managed via SQL, not the app.
CREATE POLICY admins_select_self ON admins
  FOR SELECT USING (user_id = auth.uid());

-- SECURITY DEFINER bypasses RLS so the function is safe to call from other
-- policies without recursion. STABLE so the planner can memoize per query.
CREATE OR REPLACE FUNCTION is_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM admins WHERE user_id = p_user_id);
$$;

-- Admin-scoped SELECT policies. Kept separate from the existing
-- `*_select_own` policies so admin grants are explicit + auditable.
-- Postgres OR-combines policies for the same (table, command).

CREATE POLICY salon_profiles_select_admin ON salon_profiles
  FOR SELECT USING (is_admin(auth.uid()));

CREATE POLICY dresses_select_admin ON dresses
  FOR SELECT USING (is_admin(auth.uid()));

CREATE POLICY brides_select_admin ON brides
  FOR SELECT USING (is_admin(auth.uid()));

CREATE POLICY bride_photos_select_admin ON bride_photos
  FOR SELECT USING (is_admin(auth.uid()));

CREATE POLICY fittings_select_admin ON fittings
  FOR SELECT USING (is_admin(auth.uid()));

CREATE POLICY fitting_images_select_admin ON fitting_images
  FOR SELECT USING (is_admin(auth.uid()));

CREATE POLICY credit_tx_select_admin ON credit_transactions
  FOR SELECT USING (is_admin(auth.uid()));

NOTIFY pgrst, 'reload schema';

COMMIT;
