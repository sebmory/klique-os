BEGIN;

ALTER TABLE athlete_passport_basketball_official_summaries
  ADD COLUMN IF NOT EXISTS game_details_imported_at TIMESTAMPTZ NULL;

CREATE TABLE IF NOT EXISTS athlete_passport_basketball_official_games (
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  official_person_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  season_id TEXT NOT NULL,
  season_name TEXT NOT NULL,
  league_id TEXT NOT NULL,
  league_name TEXT NOT NULL,
  league_holding_id TEXT NOT NULL,
  team_id TEXT NOT NULL,
  team_name TEXT NOT NULL,
  event_date DATE NULL,
  opponent_team_id TEXT NULL,
  opponent_name TEXT NOT NULL,
  side TEXT NOT NULL,
  named_on_sheet BOOLEAN NOT NULL,
  participation_status TEXT NOT NULL,
  participation_evidence JSONB NULL,
  points INTEGER NULL,
  source_url TEXT NOT NULL,
  source_hash TEXT NOT NULL,
  imported_by_clerk_user_id TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, athlete_id, game_id),
  CONSTRAINT athlete_passport_basketball_game_summary_fk
    FOREIGN KEY (workspace_id, athlete_id, season_id, league_id, team_id)
    REFERENCES athlete_passport_basketball_official_summaries (
      workspace_id, athlete_id, season_id, league_id, team_id
    )
    ON DELETE CASCADE,
  CONSTRAINT athlete_passport_basketball_game_ids_check CHECK (
    official_person_id ~ '^[0-9]+$'
    AND game_id ~ '^[0-9]+$'
    AND season_id ~ '^[0-9]+$'
    AND league_id ~ '^[0-9]+$'
    AND league_holding_id ~ '^[0-9]+$'
    AND team_id ~ '^[0-9]+$'
    AND (opponent_team_id IS NULL OR opponent_team_id ~ '^[0-9]+$')
  ),
  CONSTRAINT athlete_passport_basketball_game_values_check CHECK (
    NULLIF(btrim(opponent_name), '') IS NOT NULL
    AND side IN ('home', 'away', 'unknown')
    AND named_on_sheet
    AND (points IS NULL OR points >= 0)
  ),
  CONSTRAINT athlete_passport_basketball_game_participation_check CHECK (
    (
      participation_status = 'established'
      AND jsonb_typeof(participation_evidence) = 'object'
      AND participation_evidence->>'field' IN (
        'points',
        'min',
        'assists',
        'blocks',
        'reboundsTotal',
        'recapturedBalles',
        'twoPointsSuccess',
        'threePointsSuccess',
        'freeThrowPointsSuccess'
      )
      AND jsonb_typeof(participation_evidence->'value') = 'number'
      AND (participation_evidence->>'value')::numeric > 0
    )
    OR (
      participation_status = 'not_established'
      AND participation_evidence IS NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS athlete_passport_basketball_games_scope_date_idx
  ON athlete_passport_basketball_official_games (
    workspace_id, athlete_id, season_id, league_id, team_id, event_date, game_id
  );

COMMIT;
