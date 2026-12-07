BEGIN;

CREATE TABLE IF NOT EXISTS athlete_passports (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  visibility TEXT NOT NULL DEFAULT 'private',
  athlete_name TEXT NOT NULL,
  sport TEXT NOT NULL,
  club_team TEXT NOT NULL,
  position_discipline TEXT NOT NULL,
  short_presentation TEXT NOT NULL,
  portrait_url TEXT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_by_clerk_user_id TEXT NOT NULL,
  updated_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_passports_workspace_athlete_unique UNIQUE (workspace_id, athlete_id),
  CONSTRAINT athlete_passports_status_check CHECK (status = 'draft'),
  CONSTRAINT athlete_passports_visibility_check CHECK (visibility = 'private'),
  CONSTRAINT athlete_passports_identity_check CHECK (
    NULLIF(btrim(workspace_id), '') IS NOT NULL
    AND NULLIF(btrim(athlete_id), '') IS NOT NULL
    AND NULLIF(btrim(athlete_name), '') IS NOT NULL
  ),
  CONSTRAINT athlete_passports_data_lengths_check CHECK (
    char_length(athlete_name) <= 160
    AND char_length(sport) <= 160
    AND char_length(club_team) <= 200
    AND char_length(position_discipline) <= 200
    AND char_length(short_presentation) <= 1200
    AND (portrait_url IS NULL OR char_length(portrait_url) <= 2048)
  ),
  CONSTRAINT athlete_passports_version_check CHECK (version >= 1),
  CONSTRAINT athlete_passports_authors_check CHECK (
    NULLIF(btrim(created_by_clerk_user_id), '') IS NOT NULL
    AND NULLIF(btrim(updated_by_clerk_user_id), '') IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS athlete_passports_workspace_updated_idx
  ON athlete_passports (workspace_id, updated_at DESC);

COMMIT;
