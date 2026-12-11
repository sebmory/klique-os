BEGIN;

CREATE TABLE IF NOT EXISTS athlete_passport_refresh_state (
  workspace_id TEXT NOT NULL,
  athlete_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle',
  lease_token UUID NULL,
  lease_expires_at TIMESTAMPTZ NULL,
  last_attempt_at TIMESTAMPTZ NULL,
  last_successful_at TIMESTAMPTZ NULL,
  coverage TEXT NULL,
  created_count INTEGER NOT NULL DEFAULT 0,
  corrected_count INTEGER NOT NULL DEFAULT 0,
  error TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, athlete_id, source_key),
  FOREIGN KEY (workspace_id, athlete_id)
    REFERENCES athlete_passports (workspace_id, athlete_id) ON DELETE CASCADE,
  CONSTRAINT athlete_passport_refresh_source_check
    CHECK (source_key IN ('swiss-badminton', 'swiss-basketball')),
  CONSTRAINT athlete_passport_refresh_status_check
    CHECK (status IN ('idle', 'running', 'failed')),
  CONSTRAINT athlete_passport_refresh_coverage_check
    CHECK (coverage IS NULL OR coverage IN ('complete', 'partial', 'unverified')),
  CONSTRAINT athlete_passport_refresh_counts_check
    CHECK (created_count >= 0 AND corrected_count >= 0)
);

CREATE INDEX IF NOT EXISTS athlete_passport_refresh_state_workspace_idx
  ON athlete_passport_refresh_state (workspace_id, last_successful_at DESC);

COMMIT;
