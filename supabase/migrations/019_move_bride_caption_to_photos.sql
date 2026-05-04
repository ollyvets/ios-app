-- 019_move_bride_caption_to_photos.sql
-- Bride captions describe photo-specific properties (pose, lighting, background,
-- framing). A bride can have multiple photos, each with different captures.
-- Storing the caption on `brides` ties every fitting to whatever photo first
-- triggered the caption — wrong as soon as a second photo is uploaded.
--
-- Move the column to bride_photos. Drop the unused brides column. No data
-- preservation: captions are reproducible from gpt-4o-mini for a few cents
-- and slice 2 hasn't shipped, so nothing in production references this yet.
--
-- Rollback:
--   ALTER TABLE bride_photos DROP COLUMN gpt_caption;
--   ALTER TABLE brides ADD COLUMN gpt_caption jsonb DEFAULT NULL;

BEGIN;

ALTER TABLE bride_photos ADD COLUMN gpt_caption jsonb DEFAULT NULL;
ALTER TABLE brides DROP COLUMN gpt_caption;

NOTIFY pgrst, 'reload schema';

COMMIT;
