-- Staging seed data for Bridal Studio E2E tests.
-- Apply to the staging Supabase DB after migrations:
--   psql "$STAGING_DB_URL" -f tests/fixtures/seed.sql
--
-- Fixtures:
--   1 test salon    → staging@bridal.test / password in STAGING_TEST_PW secret
--   3 demo PINs     → DEMO1234 (valid), EXPIRED5 (expired), EMPTY666 (0 credits)
--   5 preloaded dresses for the test salon (paths point at a test bucket)

BEGIN;

-- Idempotent cleanup (re-runnable seed)
DELETE FROM fitting_images WHERE fitting_id IN (SELECT id FROM fittings WHERE salon_id = '00000000-0000-0000-0000-000000000001');
DELETE FROM fittings WHERE salon_id = '00000000-0000-0000-0000-000000000001';
DELETE FROM dresses WHERE salon_id = '00000000-0000-0000-0000-000000000001';
DELETE FROM salon_profiles WHERE id = '00000000-0000-0000-0000-000000000001';
DELETE FROM demo_pins WHERE pin_code IN ('DEMO1234', 'EXPIRED5', 'EMPTY666');

-- NOTE: salon user creation happens via Supabase Auth API, not raw SQL.
-- This seed assumes the auth user with id 00000000-0000-0000-0000-000000000001
-- already exists (create once via supabase.auth.admin.createUser in a setup script).
INSERT INTO salon_profiles (id, salon_name, tryons_limit, tryons_used)
VALUES ('00000000-0000-0000-0000-000000000001', 'E2E Test Salon', 100, 0);

INSERT INTO dresses (id, salon_id, image_path)
VALUES
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', 'seed/dress-1.jpg'),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000001', 'seed/dress-2.jpg'),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000001', 'seed/dress-3.jpg'),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000001', 'seed/dress-4.jpg'),
  ('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-000000000001', 'seed/dress-5.jpg');

-- Demo PINs. pin_hash is a placeholder; Edge Function compares pin_code directly in staging.
INSERT INTO demo_pins (pin_code, pin_hash, credits_total, credits_used, expires_at)
VALUES
  ('DEMO1234', 'staging-hash-valid', 10, 0, (now() + interval '30 days')),
  ('EXPIRED5', 'staging-hash-expired', 10, 0, (now() - interval '1 day')),
  ('EMPTY666', 'staging-hash-empty', 5, 5, (now() + interval '30 days'));

COMMIT;
