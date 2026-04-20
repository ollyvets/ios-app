-- 009_force_schema_reload.sql
-- 008's `NOTIFY pgrst, 'reload schema';` did not propagate on our
-- staging project — PostgREST's OpenAPI schema still omits
-- `dresses.name` after migrations 007 + 008. A COMMENT is a DDL event
-- that Supabase's event triggers should pick up and translate into a
-- schema reload.
--
-- Safe to re-run; no rollback needed.

COMMENT ON COLUMN dresses.name IS 'Required dress name (1–60 chars). Added in migration 007.';
NOTIFY pgrst, 'reload schema';
