-- 013_reconcile_cron.sql
-- Schedules the cron-reconcile-fittings edge function to run every 20s via
-- pg_cron + pg_net, driving in-progress fittings to completion even when no
-- browser is open. See supabase/functions/cron-reconcile-fittings/ for the
-- function body and rationale.
--
-- Secrets live in Supabase Vault (named vault reads, not custom GUCs — Supabase
-- hosted Postgres blocks ALTER DATABASE SET for non-superusers):
--   reconcile_functions_base  — e.g. https://<project-ref>.functions.supabase.co
--   reconcile_cron_secret     — shared secret matching the function's
--                                RECONCILE_CRON_SECRET env var
--
-- Out-of-band provisioning (one-off, not in a migration to keep secrets out of git):
--   SELECT vault.create_secret('https://<ref>.functions.supabase.co', 'reconcile_functions_base');
--   SELECT vault.create_secret('<hex>',                               'reconcile_cron_secret');
-- Updates are via vault.update_secret(id, 'new_value').
--
-- Rollback:
--   SELECT cron.unschedule('reconcile-processing-fittings');

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Unschedule any prior incarnation so this migration is idempotent when rerun
-- on top of an existing install (pg_cron raises if the name collides).
DO $$
BEGIN
  PERFORM cron.unschedule('reconcile-processing-fittings');
EXCEPTION WHEN OTHERS THEN
  -- No prior schedule; ignore.
  NULL;
END $$;

SELECT cron.schedule(
  'reconcile-processing-fittings',
  '20 seconds',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'reconcile_functions_base' LIMIT 1) || '/cron-reconcile-fittings',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-reconcile-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'reconcile_cron_secret' LIMIT 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  );
  $$
);

COMMIT;
