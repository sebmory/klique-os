BEGIN;

ALTER TABLE athlete_passport_basketball_official_games
  ADD COLUMN IF NOT EXISTS two_points_made INTEGER NULL,
  ADD COLUMN IF NOT EXISTS two_points_attempted INTEGER NULL,
  ADD COLUMN IF NOT EXISTS three_points_made INTEGER NULL,
  ADD COLUMN IF NOT EXISTS three_points_attempted INTEGER NULL,
  ADD COLUMN IF NOT EXISTS free_throws_made INTEGER NULL,
  ADD COLUMN IF NOT EXISTS free_throws_attempted INTEGER NULL;

ALTER TABLE athlete_passport_basketball_official_games
  DROP CONSTRAINT IF EXISTS athlete_passport_basketball_shooting_values_check,
  ADD CONSTRAINT athlete_passport_basketball_shooting_values_check CHECK (
    (two_points_made IS NULL OR two_points_made >= 0)
    AND (two_points_attempted IS NULL OR two_points_attempted >= 0)
    AND (three_points_made IS NULL OR three_points_made >= 0)
    AND (three_points_attempted IS NULL OR three_points_attempted >= 0)
    AND (free_throws_made IS NULL OR free_throws_made >= 0)
    AND (free_throws_attempted IS NULL OR free_throws_attempted >= 0)
    AND (
      two_points_made IS NULL
      OR two_points_attempted IS NULL
      OR two_points_made <= two_points_attempted
    )
    AND (
      three_points_made IS NULL
      OR three_points_attempted IS NULL
      OR three_points_made <= three_points_attempted
    )
    AND (
      free_throws_made IS NULL
      OR free_throws_attempted IS NULL
      OR free_throws_made <= free_throws_attempted
    )
  );

COMMIT;
