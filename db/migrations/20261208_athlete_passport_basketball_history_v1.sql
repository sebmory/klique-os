BEGIN;

CREATE TABLE IF NOT EXISTS athlete_passport_basketball_official_bindings (
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  official_person_id TEXT NOT NULL,
  official_name TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, athlete_id),
  CONSTRAINT athlete_passport_basketball_binding_person_unique
    UNIQUE (workspace_id, official_person_id),
  CONSTRAINT athlete_passport_basketball_binding_values_check CHECK (
    official_person_id ~ '^[0-9]+$'
    AND NULLIF(btrim(official_name), '') IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS athlete_passport_basketball_official_summaries (
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  official_person_id TEXT NOT NULL,
  season_id TEXT NOT NULL,
  season_name TEXT NOT NULL,
  league_id TEXT NOT NULL,
  league_name TEXT NOT NULL,
  team_id TEXT NOT NULL,
  team_name TEXT NOT NULL,
  official_game_count INTEGER NOT NULL,
  named_sheet_count INTEGER NOT NULL,
  established_participation_count INTEGER NOT NULL,
  phases JSONB NOT NULL,
  metrics JSONB NOT NULL,
  source_url TEXT NOT NULL,
  source_hash TEXT NOT NULL,
  imported_by_clerk_user_id TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, athlete_id, season_id, league_id, team_id),
  CONSTRAINT athlete_passport_basketball_summary_binding_fk
    FOREIGN KEY (workspace_id, athlete_id)
    REFERENCES athlete_passport_basketball_official_bindings (workspace_id, athlete_id)
    ON DELETE CASCADE,
  CONSTRAINT athlete_passport_basketball_summary_counts_check CHECK (
    official_game_count >= 0
    AND named_sheet_count >= 0
    AND established_participation_count >= 0
    AND established_participation_count <= named_sheet_count
  ),
  CONSTRAINT athlete_passport_basketball_summary_ids_check CHECK (
    official_person_id ~ '^[0-9]+$'
    AND season_id ~ '^[0-9]+$'
    AND league_id ~ '^[0-9]+$'
    AND team_id ~ '^[0-9]+$'
  )
);

CREATE INDEX IF NOT EXISTS athlete_passport_basketball_summaries_workspace_athlete_idx
  ON athlete_passport_basketball_official_summaries
  (workspace_id, athlete_id, season_id DESC, league_id, team_id);

COMMIT;
