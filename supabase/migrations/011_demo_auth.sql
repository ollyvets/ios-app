-- 011_demo_auth.sql — Slice 6: give demo users a real Supabase auth session.
--
-- Each demo_pins row gets a companion auth.users account via `auth_user_id`.
-- The validate-demo-pin Edge Function lazy-creates the auth user on the
-- first successful validation (simpler + safer than seeding auth.users
-- from a SQL migration), then signs it in and returns the session to the
-- browser. Every subsequent query carries a real auth.uid() and passes
-- the existing RLS policies — the /tryon band-aid goes away and demo
-- users flow through Brides like real salons.
--
-- `auth_password` stores the randomly-generated password in plaintext. The
-- demo auth user is synthetic (email `demo-<pin_id>@internal.bridal`),
-- demo_pins has no RLS read policies (service-role only), and the password
-- is never returned to clients. Leakage only matters if SERVICE_ROLE_KEY
-- also leaks, which is a bigger problem.
--
-- Rollback:
--   -- FK ON DELETE SET NULL means removing auth users first is safe.
--   DELETE FROM auth.users WHERE id IN (
--     SELECT auth_user_id FROM demo_pins WHERE auth_user_id IS NOT NULL
--   );
--   ALTER TABLE demo_pins DROP COLUMN auth_user_id;
--   ALTER TABLE demo_pins DROP COLUMN auth_password;

BEGIN;

ALTER TABLE demo_pins
  ADD COLUMN auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE demo_pins ADD COLUMN auth_password text;

COMMENT ON COLUMN demo_pins.auth_user_id IS
  'Companion auth.users row for this demo PIN. Lazy-created by the validate-demo-pin Edge Function on first successful validation.';

COMMENT ON COLUMN demo_pins.auth_password IS
  'Plaintext password for the synthetic demo auth user. Service-role-only (demo_pins has no RLS read policies).';

NOTIFY pgrst, 'reload schema';

COMMIT;
