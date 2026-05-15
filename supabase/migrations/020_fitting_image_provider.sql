-- 020_fitting_image_provider.sql
-- Adds a provider column to fitting_images so ops can tell which try-on
-- backend produced each result. Motivated by the OpenAI -> FASHN fallback
-- introduced in the same slice: when OpenAI's safety classifier rejects an
-- otherwise-legitimate composite (~10% of fittings in prod, mostly sheer or
-- strapless dresses), the worker now falls back to FASHN. The column tells us
-- after the fact which provider succeeded for each generated image.
--
-- Default 'openai' matches every row written since the FASHN -> OpenAI cutover
-- in PR #45 (2026-04-30). Older rows backfill cleanly to 'openai' too, since
-- by then the application only writes OpenAI results into fitting_images; the
-- FASHN production path went through poll-tryon writing into the same column
-- but is no longer the primary code path.
--
-- Rollback:
--   ALTER TABLE fitting_images DROP COLUMN provider;

BEGIN;

ALTER TABLE fitting_images
  ADD COLUMN provider text NOT NULL DEFAULT 'openai'
    CHECK (provider IN ('openai', 'fashn'));

NOTIFY pgrst, 'reload schema';

COMMIT;
