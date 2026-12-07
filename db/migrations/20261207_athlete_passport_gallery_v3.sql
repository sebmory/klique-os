BEGIN;

ALTER TABLE athlete_passports
  ADD COLUMN IF NOT EXISTS gallery JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE athlete_passports
  DROP CONSTRAINT IF EXISTS athlete_passports_gallery_array_check;

ALTER TABLE athlete_passports
  ADD CONSTRAINT athlete_passports_gallery_array_check
  CHECK (jsonb_typeof(gallery) = 'array');

COMMIT;
