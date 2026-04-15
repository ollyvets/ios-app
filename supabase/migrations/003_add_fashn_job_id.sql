-- Store FASHN job ID so poll-tryon can check status later
ALTER TABLE fitting_images ADD COLUMN IF NOT EXISTS fashn_job_id text;
