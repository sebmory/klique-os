BEGIN;

ALTER TABLE athlete_passports
  ADD COLUMN IF NOT EXISTS honours JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE athlete_passports
  DROP CONSTRAINT IF EXISTS athlete_passports_honours_array_check;

ALTER TABLE athlete_passports
  ADD CONSTRAINT athlete_passports_honours_array_check
  CHECK (jsonb_typeof(honours) = 'array');

COMMIT;
