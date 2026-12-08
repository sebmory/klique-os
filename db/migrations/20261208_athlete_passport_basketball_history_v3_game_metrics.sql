BEGIN;

ALTER TABLE athlete_passport_basketball_official_games
  ADD COLUMN IF NOT EXISTS minutes NUMERIC NULL,
  ADD COLUMN IF NOT EXISTS rebounds INTEGER NULL,
  ADD COLUMN IF NOT EXISTS assists INTEGER NULL,
  ADD COLUMN IF NOT EXISTS steals INTEGER NULL,
  ADD COLUMN IF NOT EXISTS blocks INTEGER NULL,
  ADD COLUMN IF NOT EXISTS field_goals_made INTEGER NULL,
  ADD COLUMN IF NOT EXISTS field_goals_attempted INTEGER NULL;

ALTER TABLE athlete_passport_basketball_official_games
  DROP CONSTRAINT IF EXISTS athlete_passport_basketball_game_metric_values_check,
  ADD CONSTRAINT athlete_passport_basketball_game_metric_values_check CHECK (
    (minutes IS NULL OR minutes >= 0)
    AND (rebounds IS NULL OR rebounds >= 0)
    AND (assists IS NULL OR assists >= 0)
    AND (steals IS NULL OR steals >= 0)
    AND (blocks IS NULL OR blocks >= 0)
    AND (field_goals_made IS NULL OR field_goals_made >= 0)
    AND (field_goals_attempted IS NULL OR field_goals_attempted >= 0)
    AND (
      field_goals_made IS NULL
      OR field_goals_attempted IS NULL
      OR field_goals_made <= field_goals_attempted
    )
  );

COMMIT;
