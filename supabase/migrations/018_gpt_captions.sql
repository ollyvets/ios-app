-- 018_gpt_captions.sql
-- Adds gpt_caption jsonb columns to dresses + brides for the OpenAI try-on
-- pipeline. Captions are produced by gpt-4o-mini vision (a structured JSON
-- description of the photo) and reused across every fitting that references
-- the row. Caption is null until the first try-on call against that asset
-- triggers a lazy backfill.
--
-- The shape is enforced in application code (see _shared/openai.ts) — keeping
-- it as plain jsonb avoids a CHECK constraint that we'd have to migrate every
-- time we tweak the field set during prompt iteration.
--
-- Rollback:
--   ALTER TABLE dresses DROP COLUMN gpt_caption;
--   ALTER TABLE brides DROP COLUMN gpt_caption;

BEGIN;

ALTER TABLE dresses ADD COLUMN gpt_caption jsonb DEFAULT NULL;
ALTER TABLE brides ADD COLUMN gpt_caption jsonb DEFAULT NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
