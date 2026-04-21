-- 014_fittings_realtime.sql
-- Adds `public.fittings` to the supabase_realtime publication so clients can
-- subscribe to postgres_changes for end-of-processing notifications (see
-- src/lib/fittings-watcher.tsx). Idempotent: skips cleanly if the table is
-- already in the publication, and tolerates environments where the migrator
-- role lacks ALTER PUBLICATION privilege (fall back to enabling via the
-- Supabase dashboard → Database → Publications).

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.fittings;
EXCEPTION
  WHEN duplicate_object THEN
    NULL;
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'skipping ALTER PUBLICATION — enable fittings in Realtime via dashboard';
END $$;
