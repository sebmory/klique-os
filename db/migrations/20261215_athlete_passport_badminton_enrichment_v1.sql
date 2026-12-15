BEGIN;

CREATE TABLE IF NOT EXISTS athlete_passport_badminton_imports (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_observed_at TIMESTAMPTZ NOT NULL,
  coverage TEXT NOT NULL,
  coverage_note TEXT NOT NULL DEFAULT '',
  payload_hash TEXT NOT NULL,
  payload JSONB NOT NULL,
  imported_by_clerk_user_id TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_passport_badminton_import_values_check CHECK (
    NULLIF(btrim(workspace_id), '') IS NOT NULL
    AND NULLIF(btrim(athlete_id), '') IS NOT NULL
    AND source_kind IN ('manual', 'official_api')
    AND NULLIF(btrim(source_name), '') IS NOT NULL
    AND NULLIF(btrim(source_url), '') IS NOT NULL
    AND coverage IN ('complete', 'partial', 'unknown')
    AND payload_hash ~ '^[0-9a-f]{64}$'
    AND jsonb_typeof(payload) = 'object'
  ),
  CONSTRAINT athlete_passport_badminton_import_content_unique
    UNIQUE (workspace_id, athlete_id, payload_hash)
);

CREATE TABLE IF NOT EXISTS athlete_passport_badminton_rankings (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  import_id UUID NOT NULL REFERENCES athlete_passport_badminton_imports(id),
  family TEXT NOT NULL,
  discipline TEXT NOT NULL,
  publication_id TEXT NOT NULL,
  week INTEGER NOT NULL,
  year INTEGER NOT NULL,
  rank INTEGER NULL,
  points NUMERIC(12, 2) NULL,
  level TEXT NULL,
  result_count INTEGER NULL,
  source_url TEXT NOT NULL,
  source_observed_at TIMESTAMPTZ NOT NULL,
  coverage TEXT NOT NULL,
  coverage_note TEXT NOT NULL DEFAULT '',
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  logical_key TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id UUID NULL REFERENCES athlete_passport_badminton_rankings(id),
  imported_by_clerk_user_id TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_passport_badminton_ranking_values_check CHECK (
    family IN ('national', 'junior')
    AND discipline IN ('simple', 'double', 'mixte')
    AND week BETWEEN 1 AND 53
    AND year BETWEEN 1900 AND 2200
    AND (rank IS NULL OR rank > 0)
    AND (points IS NULL OR points >= 0)
    AND (result_count IS NULL OR result_count >= 0)
    AND coverage IN ('complete', 'partial', 'unknown')
    AND jsonb_typeof(evidence) = 'object'
    AND content_hash ~ '^[0-9a-f]{64}$'
    AND version >= 1
  ),
  CONSTRAINT athlete_passport_badminton_ranking_content_unique
    UNIQUE (workspace_id, athlete_id, logical_key, content_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS athlete_passport_badminton_ranking_supersedes_unique
  ON athlete_passport_badminton_rankings (supersedes_id)
  WHERE supersedes_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS athlete_passport_badminton_ranking_timeline_idx
  ON athlete_passport_badminton_rankings (
    workspace_id, athlete_id, family, discipline, year, week
  );

CREATE TABLE IF NOT EXISTS athlete_passport_badminton_interclub_seasons (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  import_id UUID NOT NULL REFERENCES athlete_passport_badminton_imports(id),
  season TEXT NOT NULL,
  club TEXT NOT NULL,
  team TEXT NOT NULL,
  division TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_observed_at TIMESTAMPTZ NOT NULL,
  coverage TEXT NOT NULL,
  coverage_note TEXT NOT NULL DEFAULT '',
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  logical_key TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id UUID NULL REFERENCES athlete_passport_badminton_interclub_seasons(id),
  imported_by_clerk_user_id TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_passport_badminton_interclub_season_values_check CHECK (
    NULLIF(btrim(season), '') IS NOT NULL
    AND NULLIF(btrim(club), '') IS NOT NULL
    AND NULLIF(btrim(team), '') IS NOT NULL
    AND NULLIF(btrim(division), '') IS NOT NULL
    AND coverage IN ('complete', 'partial', 'unknown')
    AND jsonb_typeof(evidence) = 'object'
    AND content_hash ~ '^[0-9a-f]{64}$'
    AND version >= 1
  ),
  CONSTRAINT athlete_passport_badminton_interclub_season_content_unique
    UNIQUE (workspace_id, athlete_id, logical_key, content_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS athlete_passport_badminton_interclub_season_supersedes_unique
  ON athlete_passport_badminton_interclub_seasons (supersedes_id)
  WHERE supersedes_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS athlete_passport_badminton_interclub_season_idx
  ON athlete_passport_badminton_interclub_seasons (
    workspace_id, athlete_id, season DESC, club, team
  );

CREATE TABLE IF NOT EXISTS athlete_passport_badminton_interclub_matches (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  import_id UUID NOT NULL REFERENCES athlete_passport_badminton_imports(id),
  season_logical_key TEXT NOT NULL,
  official_match_id TEXT NOT NULL,
  event_date DATE NULL,
  discipline TEXT NOT NULL,
  partner TEXT NULL,
  opponents TEXT NOT NULL,
  outcome TEXT NOT NULL,
  athlete_score TEXT NOT NULL DEFAULT '',
  sets_won INTEGER NULL,
  sets_lost INTEGER NULL,
  source_url TEXT NOT NULL,
  source_observed_at TIMESTAMPTZ NOT NULL,
  coverage TEXT NOT NULL,
  coverage_note TEXT NOT NULL DEFAULT '',
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  logical_key TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id UUID NULL REFERENCES athlete_passport_badminton_interclub_matches(id),
  imported_by_clerk_user_id TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_passport_badminton_interclub_match_values_check CHECK (
    NULLIF(btrim(official_match_id), '') IS NOT NULL
    AND discipline IN ('simple', 'double', 'mixte')
    AND NULLIF(btrim(opponents), '') IS NOT NULL
    AND outcome IN ('victory', 'defeat', 'forfeit', 'retirement', 'unknown')
    AND (sets_won IS NULL OR sets_won >= 0)
    AND (sets_lost IS NULL OR sets_lost >= 0)
    AND coverage IN ('complete', 'partial', 'unknown')
    AND jsonb_typeof(evidence) = 'object'
    AND content_hash ~ '^[0-9a-f]{64}$'
    AND version >= 1
  ),
  CONSTRAINT athlete_passport_badminton_interclub_match_content_unique
    UNIQUE (workspace_id, athlete_id, logical_key, content_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS athlete_passport_badminton_interclub_match_supersedes_unique
  ON athlete_passport_badminton_interclub_matches (supersedes_id)
  WHERE supersedes_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS athlete_passport_badminton_interclub_match_date_idx
  ON athlete_passport_badminton_interclub_matches (
    workspace_id, athlete_id, event_date, discipline
  );

CREATE TABLE IF NOT EXISTS athlete_passport_badminton_documented_honours (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  import_id UUID NOT NULL REFERENCES athlete_passport_badminton_imports(id),
  year INTEGER NOT NULL,
  kind TEXT NOT NULL,
  tournament TEXT NOT NULL,
  event TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_observed_at TIMESTAMPTZ NOT NULL,
  coverage TEXT NOT NULL,
  coverage_note TEXT NOT NULL DEFAULT '',
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  logical_key TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id UUID NULL REFERENCES athlete_passport_badminton_documented_honours(id),
  imported_by_clerk_user_id TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_passport_badminton_honour_values_check CHECK (
    year BETWEEN 1900 AND 2200
    AND kind IN ('winner', 'finalist')
    AND NULLIF(btrim(tournament), '') IS NOT NULL
    AND NULLIF(btrim(event), '') IS NOT NULL
    AND coverage IN ('complete', 'partial', 'unknown')
    AND jsonb_typeof(evidence) = 'object'
    AND content_hash ~ '^[0-9a-f]{64}$'
    AND version >= 1
  ),
  CONSTRAINT athlete_passport_badminton_honour_content_unique
    UNIQUE (workspace_id, athlete_id, logical_key, content_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS athlete_passport_badminton_honour_supersedes_unique
  ON athlete_passport_badminton_documented_honours (supersedes_id)
  WHERE supersedes_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS athlete_passport_badminton_honour_year_idx
  ON athlete_passport_badminton_documented_honours (
    workspace_id, athlete_id, year DESC, kind
  );

COMMIT;
