-- 007_dress_name.sql
-- Feature A: required per-dress name (1–60 chars), shown under each
-- catalog/try-on tile and used for client-side case-insensitive search.
--
-- Rollback:
--   ALTER TABLE dresses DROP CONSTRAINT dresses_name_len;
--   ALTER TABLE dresses DROP COLUMN name;

BEGIN;

-- Add with a throwaway DEFAULT so existing rows (staging debris only —
-- prod is pre-launch) satisfy NOT NULL. Then drop the default so new
-- inserts MUST provide a name.
ALTER TABLE dresses ADD COLUMN name TEXT NOT NULL DEFAULT 'Dress';
ALTER TABLE dresses ALTER COLUMN name DROP DEFAULT;

ALTER TABLE dresses
  ADD CONSTRAINT dresses_name_len CHECK (char_length(name) BETWEEN 1 AND 60);

COMMIT;
