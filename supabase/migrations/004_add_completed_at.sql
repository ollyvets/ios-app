-- Track when each image finished processing (success or failure)
ALTER TABLE fitting_images ADD COLUMN IF NOT EXISTS completed_at timestamptz;
