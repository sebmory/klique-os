BEGIN;

ALTER TABLE athlete_passports
  ADD COLUMN IF NOT EXISTS sporting_project JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS wingspan_cm SMALLINT NULL,
  ADD COLUMN IF NOT EXISTS standing_reach_cm SMALLINT NULL;

ALTER TABLE athlete_passports
  DROP CONSTRAINT IF EXISTS athlete_passports_sporting_project_object_check,
  DROP CONSTRAINT IF EXISTS athlete_passports_wingspan_cm_check,
  DROP CONSTRAINT IF EXISTS athlete_passports_standing_reach_cm_check;

ALTER TABLE athlete_passports
  ADD CONSTRAINT athlete_passports_sporting_project_object_check
    CHECK (jsonb_typeof(sporting_project) = 'object'),
  ADD CONSTRAINT athlete_passports_wingspan_cm_check
    CHECK (wingspan_cm IS NULL OR wingspan_cm BETWEEN 50 AND 400),
  ADD CONSTRAINT athlete_passports_standing_reach_cm_check
    CHECK (standing_reach_cm IS NULL OR standing_reach_cm BETWEEN 50 AND 400);

COMMIT;
