-- 005_brides.sql — Introduce brides as a first-class entity.
--
-- Every fitting is now tied to a bride. Brides belong to salons and own up to
-- 3 photos each (enforced by trigger). Pre-MVP, so existing fittings are
-- truncated — nothing real to migrate.
--
-- Rollback:
--   DROP TRIGGER trg_bride_photo_cap ON bride_photos;
--   DROP FUNCTION enforce_bride_photo_cap();
--   ALTER TABLE fittings DROP COLUMN bride_id;
--   DROP TABLE bride_photos;
--   DROP TABLE brides;
--   (fittings / fitting_images / credit_transactions row data is not recoverable.)

BEGIN;

----------------------------------------------------------------------
-- 1. Pre-MVP wipe
----------------------------------------------------------------------
-- CASCADE clears fitting_images (FK → fittings) and credit_transactions
-- (FK → fittings), so we only need to name fittings. Explicit is clearer.
TRUNCATE fitting_images, fittings RESTART IDENTITY CASCADE;

----------------------------------------------------------------------
-- 2. brides table
----------------------------------------------------------------------
CREATE TABLE brides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES salon_profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  phone text CHECK (phone IS NULL OR char_length(phone) BETWEEN 3 AND 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz DEFAULT NULL
);

CREATE INDEX idx_brides_salon ON brides (salon_id, created_at DESC);
CREATE INDEX idx_brides_active ON brides (salon_id) WHERE deleted_at IS NULL;

ALTER TABLE brides ENABLE ROW LEVEL SECURITY;

-- No deleted_at filter in RLS — Gotcha #2: breaks soft-delete UPDATE.
CREATE POLICY brides_select_own ON brides
  FOR SELECT USING (salon_id = auth.uid());

CREATE POLICY brides_insert_own ON brides
  FOR INSERT WITH CHECK (salon_id = auth.uid());

CREATE POLICY brides_update_own ON brides
  FOR UPDATE USING (salon_id = auth.uid());

----------------------------------------------------------------------
-- 3. bride_photos table
----------------------------------------------------------------------
CREATE TABLE bride_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bride_id uuid NOT NULL REFERENCES brides(id) ON DELETE CASCADE,
  image_path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz DEFAULT NULL
);

CREATE INDEX idx_bride_photos_bride ON bride_photos (bride_id, created_at DESC);
CREATE INDEX idx_bride_photos_active ON bride_photos (bride_id) WHERE deleted_at IS NULL;

ALTER TABLE bride_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY bride_photos_select_own ON bride_photos
  FOR SELECT USING (
    bride_id IN (SELECT id FROM brides WHERE salon_id = auth.uid())
  );

CREATE POLICY bride_photos_insert_own ON bride_photos
  FOR INSERT WITH CHECK (
    bride_id IN (SELECT id FROM brides WHERE salon_id = auth.uid())
  );

CREATE POLICY bride_photos_update_own ON bride_photos
  FOR UPDATE USING (
    bride_id IN (SELECT id FROM brides WHERE salon_id = auth.uid())
  );

----------------------------------------------------------------------
-- 4. 3-photo-per-bride cap (DB-level hard gate; client also pre-checks)
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_bride_photo_cap() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_count integer;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM bride_photos
  WHERE bride_id = NEW.bride_id AND deleted_at IS NULL;

  IF v_count >= 3 THEN
    RAISE EXCEPTION 'Bride photo limit (3) reached' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bride_photo_cap
  BEFORE INSERT ON bride_photos
  FOR EACH ROW EXECUTE FUNCTION enforce_bride_photo_cap();

----------------------------------------------------------------------
-- 5. fittings.bride_id
----------------------------------------------------------------------
-- NOT NULL is safe here because we truncated fittings above. Pre-MVP;
-- the demo flow that currently can't own a bride will be re-wired in
-- Slice 6 of the Brides feature.
ALTER TABLE fittings
  ADD COLUMN bride_id uuid NOT NULL REFERENCES brides(id) ON DELETE RESTRICT;

CREATE INDEX idx_fittings_bride ON fittings (bride_id, created_at DESC);

COMMIT;
