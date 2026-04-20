-- 008_reload_schema.sql
-- After 007_dress_name.sql added `dresses.name`, PostgREST's cached
-- OpenAPI schema didn't pick up the new column, so `supabase-js`
-- queries returned rows without `name`. This NOTIFY forces PostgREST
-- to reload its schema definition.
--
-- Safe to re-run and cheap. No rollback needed.

NOTIFY pgrst, 'reload schema';
