BEGIN;

CREATE TABLE IF NOT EXISTS athlete_passport_football_imports (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_observed_at TIMESTAMPTZ NOT NULL,
  evidence_level TEXT NOT NULL,
  coverage TEXT NOT NULL,
  coverage_note TEXT NOT NULL DEFAULT '',
  payload_hash TEXT NOT NULL,
  payload JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id UUID NULL REFERENCES athlete_passport_football_imports(id),
  imported_by_clerk_user_id TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_passport_football_import_values_check CHECK (
    NULLIF(btrim(workspace_id), '') IS NOT NULL
    AND NULLIF(btrim(athlete_id), '') IS NOT NULL
    AND source_kind IN ('manual', 'asf_api', 'aff_api', 'footstats_api')
    AND NULLIF(btrim(source_name), '') IS NOT NULL
    AND NULLIF(btrim(source_url), '') IS NOT NULL
    AND evidence_level IN ('declared', 'verified', 'official')
    AND coverage IN ('complete', 'partial', 'unknown')
    AND payload_hash ~ '^[0-9a-f]{64}$'
    AND jsonb_typeof(payload) = 'object'
    AND version >= 1
  ),
  CONSTRAINT athlete_passport_football_import_content_unique
    UNIQUE (workspace_id, athlete_id, payload_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS athlete_passport_football_import_supersedes_unique
  ON athlete_passport_football_imports (supersedes_id)
  WHERE supersedes_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS athlete_passport_football_import_athlete_idx
  ON athlete_passport_football_imports (
    workspace_id, athlete_id, imported_at DESC
  );

COMMIT;
