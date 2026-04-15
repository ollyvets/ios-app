-- Bridal Studio — Initial Schema
-- Tables + RLS + Storage + RPC functions

----------------------------------------------------------------------
-- 1. TABLES
----------------------------------------------------------------------

-- Salon profiles (created manually by admin or via auth trigger)
CREATE TABLE salon_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_name text NOT NULL,
  tryons_limit integer NOT NULL DEFAULT 200,
  tryons_used integer NOT NULL DEFAULT 0 CHECK (tryons_used >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE salon_profiles ENABLE ROW LEVEL SECURITY;

-- Dress catalog per salon (max 50 enforced in app)
CREATE TABLE dresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES salon_profiles(id) ON DELETE CASCADE,
  image_path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz DEFAULT NULL
);

CREATE INDEX idx_dresses_salon ON dresses (salon_id, created_at DESC);
CREATE INDEX idx_dresses_active ON dresses (salon_id) WHERE deleted_at IS NULL;

ALTER TABLE dresses ENABLE ROW LEVEL SECURITY;

-- Fittings: 1 bride photo + N dresses
CREATE TABLE fittings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES salon_profiles(id) ON DELETE CASCADE,
  bride_photo_path text NOT NULL,
  status text NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'completed', 'partial_failed', 'failed', 'deleted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz DEFAULT NULL
);

CREATE INDEX idx_fittings_salon ON fittings (salon_id, created_at DESC);
CREATE INDEX idx_fittings_active ON fittings (salon_id) WHERE deleted_at IS NULL;

ALTER TABLE fittings ENABLE ROW LEVEL SECURITY;

-- Individual generated images within a fitting
CREATE TABLE fitting_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fitting_id uuid NOT NULL REFERENCES fittings(id) ON DELETE CASCADE,
  dress_id uuid NOT NULL REFERENCES dresses(id) ON DELETE CASCADE,
  generated_image_path text,
  status text NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'completed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_fitting_images_fitting ON fitting_images (fitting_id);

ALTER TABLE fitting_images ENABLE ROW LEVEL SECURITY;

-- Credit transaction audit log (append-only)
CREATE TABLE credit_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES salon_profiles(id) ON DELETE CASCADE,
  fitting_id uuid REFERENCES fittings(id) ON DELETE SET NULL,
  amount integer NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_credit_tx_salon ON credit_transactions (salon_id, created_at DESC);

ALTER TABLE credit_transactions ENABLE ROW LEVEL SECURITY;

-- Demo PINs for try-before-you-buy access
CREATE TABLE demo_pins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pin_code text NOT NULL,
  pin_hash text NOT NULL,
  credits_total integer NOT NULL DEFAULT 100,
  credits_used integer NOT NULL DEFAULT 0 CHECK (credits_used >= 0),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_demo_pins_code ON demo_pins (pin_code);

ALTER TABLE demo_pins ENABLE ROW LEVEL SECURITY;

----------------------------------------------------------------------
-- 2. RLS POLICIES
----------------------------------------------------------------------

-- salon_profiles: salon sees own profile
CREATE POLICY salon_profiles_select_own ON salon_profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY salon_profiles_update_own ON salon_profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- dresses: salon sees own, can insert/update/delete own
-- Note: deleted_at filtering is done in app queries, not RLS
-- (RLS filtering breaks soft-delete updates — updated row must pass SELECT policy)
CREATE POLICY dresses_select_own ON dresses
  FOR SELECT USING (salon_id = auth.uid());

CREATE POLICY dresses_insert_own ON dresses
  FOR INSERT WITH CHECK (salon_id = auth.uid());

CREATE POLICY dresses_update_own ON dresses
  FOR UPDATE USING (salon_id = auth.uid());

CREATE POLICY dresses_delete_own ON dresses
  FOR DELETE USING (salon_id = auth.uid());

-- fittings: salon sees own
-- Note: deleted_at filtering is done in app queries, not RLS
-- (RLS filtering breaks soft-delete updates — updated row must pass SELECT policy)
CREATE POLICY fittings_select_own ON fittings
  FOR SELECT USING (salon_id = auth.uid());

CREATE POLICY fittings_insert_own ON fittings
  FOR INSERT WITH CHECK (salon_id = auth.uid());

CREATE POLICY fittings_update_own ON fittings
  FOR UPDATE USING (salon_id = auth.uid());

-- fitting_images: salon sees own via fitting ownership
CREATE POLICY fitting_images_select_own ON fitting_images
  FOR SELECT USING (
    fitting_id IN (
      SELECT id FROM fittings WHERE salon_id = auth.uid()
    )
  );

CREATE POLICY fitting_images_insert_own ON fitting_images
  FOR INSERT WITH CHECK (
    fitting_id IN (
      SELECT id FROM fittings WHERE salon_id = auth.uid()
    )
  );

CREATE POLICY fitting_images_update_own ON fitting_images
  FOR UPDATE USING (
    fitting_id IN (
      SELECT id FROM fittings WHERE salon_id = auth.uid()
    )
  );

-- credit_transactions: salon reads own, no direct insert (RPC only)
CREATE POLICY credit_tx_select_own ON credit_transactions
  FOR SELECT USING (salon_id = auth.uid());

-- demo_pins: no direct access (validated via Edge Function)
-- No SELECT/INSERT/UPDATE/DELETE policies — only service_role accesses this table

----------------------------------------------------------------------
-- 3. RPC FUNCTIONS
----------------------------------------------------------------------

-- Get remaining credits for a salon
CREATE OR REPLACE FUNCTION get_remaining_credits(p_salon_id uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER STABLE
AS $$
DECLARE
  v_limit integer;
  v_used integer;
BEGIN
  SELECT tryons_limit, tryons_used INTO v_limit, v_used
  FROM salon_profiles WHERE id = p_salon_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found';
  END IF;

  RETURN GREATEST(v_limit - v_used, 0);
END;
$$;

-- Reserve credits atomically before generation starts
-- Returns remaining credits after reservation
CREATE OR REPLACE FUNCTION reserve_credits(p_salon_id uuid, p_amount integer)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_limit integer;
  v_used integer;
  v_remaining integer;
BEGIN
  IF p_amount < 1 OR p_amount > 10 THEN
    RAISE EXCEPTION 'Amount must be 1-10';
  END IF;

  -- Lock row to prevent concurrent double-deduction
  SELECT tryons_limit, tryons_used INTO v_limit, v_used
  FROM salon_profiles WHERE id = p_salon_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found';
  END IF;

  v_remaining := v_limit - v_used;

  IF v_remaining < p_amount THEN
    RAISE EXCEPTION 'Insufficient credits: have %, need %', v_remaining, p_amount;
  END IF;

  UPDATE salon_profiles
  SET tryons_used = tryons_used + p_amount
  WHERE id = p_salon_id;

  -- Log reservation
  INSERT INTO credit_transactions (salon_id, amount, reason)
  VALUES (p_salon_id, -p_amount, 'reserve');

  RETURN v_remaining - p_amount;
END;
$$;

-- Consume credits: record which fitting used them (called after success)
CREATE OR REPLACE FUNCTION consume_credits(p_salon_id uuid, p_fitting_id uuid, p_amount integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO credit_transactions (salon_id, fitting_id, amount, reason)
  VALUES (p_salon_id, p_fitting_id, 0, 'consume');
  -- Credits were already deducted in reserve_credits
  -- This just links the transaction to the fitting for audit
END;
$$;

-- Refund credits on generation failure
CREATE OR REPLACE FUNCTION refund_credits(p_salon_id uuid, p_fitting_id uuid, p_amount integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
AS $$
BEGIN
  IF p_amount < 1 OR p_amount > 10 THEN
    RAISE EXCEPTION 'Refund amount must be 1-10';
  END IF;

  UPDATE salon_profiles
  SET tryons_used = GREATEST(tryons_used - p_amount, 0)
  WHERE id = p_salon_id;

  INSERT INTO credit_transactions (salon_id, fitting_id, amount, reason)
  VALUES (p_salon_id, p_fitting_id, p_amount, 'refund');
END;
$$;

-- Demo PIN: validate and reserve credits atomically
-- Returns salon_id (demo PINs get a virtual salon_id from the pin record)
CREATE OR REPLACE FUNCTION validate_and_reserve_demo(p_pin text, p_count integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_pin_row demo_pins%ROWTYPE;
  v_remaining integer;
BEGIN
  IF p_count < 1 OR p_count > 10 THEN
    RAISE EXCEPTION 'Count must be 1-10';
  END IF;

  SELECT * INTO v_pin_row
  FROM demo_pins WHERE pin_code = UPPER(TRIM(p_pin))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid PIN';
  END IF;

  IF v_pin_row.expires_at < now() THEN
    RAISE EXCEPTION 'PIN expired';
  END IF;

  v_remaining := v_pin_row.credits_total - v_pin_row.credits_used;
  IF v_remaining < p_count THEN
    RAISE EXCEPTION 'credits_exhausted';
  END IF;

  UPDATE demo_pins
  SET credits_used = credits_used + p_count
  WHERE id = v_pin_row.id;

  -- Use pin ID as virtual salon_id for demo fittings
  RETURN jsonb_build_object(
    'salon_id', v_pin_row.id,
    'credits_remaining', v_remaining - p_count
  );
END;
$$;

-- Demo PIN: refund credits on failure
CREATE OR REPLACE FUNCTION refund_demo_credits(p_pin text, p_count integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
AS $$
BEGIN
  IF p_count < 1 OR p_count > 10 THEN
    RAISE EXCEPTION 'Refund count must be 1-10';
  END IF;

  UPDATE demo_pins
  SET credits_used = GREATEST(credits_used - p_count, 0)
  WHERE pin_code = UPPER(TRIM(p_pin));
END;
$$;

-- Restrict RPC access: reserve/consume/refund/demo only via service_role
REVOKE EXECUTE ON FUNCTION reserve_credits FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION consume_credits FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION refund_credits FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION validate_and_reserve_demo FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION refund_demo_credits FROM PUBLIC, anon, authenticated;

----------------------------------------------------------------------
-- 4. STORAGE BUCKETS
----------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public) VALUES ('dresses', 'dresses', false);
INSERT INTO storage.buckets (id, name, public) VALUES ('bride-photos', 'bride-photos', false);
INSERT INTO storage.buckets (id, name, public) VALUES ('fitting-results', 'fitting-results', false);

-- Storage RLS: salon sees own folder (folder = salon_id)

-- dresses bucket
CREATE POLICY dresses_storage_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'dresses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY dresses_storage_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'dresses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY dresses_storage_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'dresses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- bride-photos bucket
CREATE POLICY bride_photos_storage_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'bride-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY bride_photos_storage_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'bride-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- fitting-results bucket
CREATE POLICY fitting_results_storage_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'fitting-results'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY fitting_results_storage_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'fitting-results'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
