-- Add error_message columns to track failure reasons

ALTER TABLE fittings
  ADD COLUMN error_message text;

ALTER TABLE fitting_images
  ADD COLUMN error_message text;
