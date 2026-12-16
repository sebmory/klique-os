BEGIN;

CREATE TABLE IF NOT EXISTS agent_external_sport_bindings (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_identity_id UUID NOT NULL,
  source_key TEXT NOT NULL CHECK (source_key = 'swiss-basketball'),
  official_person_id TEXT NOT NULL,
  official_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed', 'revoked')),
  confirmed_by_clerk_user_id TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_external_sport_bindings_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_sport_bindings_identity_source_unique
    UNIQUE (workspace_id, athlete_identity_id, source_key),
  CONSTRAINT agent_external_sport_bindings_values_check CHECK (
    NULLIF(btrim(official_person_id), '') IS NOT NULL
    AND NULLIF(btrim(official_name), '') IS NOT NULL
    AND NULLIF(btrim(confirmed_by_clerk_user_id), '') IS NOT NULL
    AND (
      (status = 'confirmed' AND revoked_at IS NULL)
      OR (status = 'revoked' AND revoked_at IS NOT NULL)
    )
  )
);

CREATE TABLE IF NOT EXISTS agent_external_basketball_imports (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_identity_id UUID NOT NULL,
  binding_id UUID NOT NULL,
  version INTEGER NOT NULL,
  preview JSONB NOT NULL,
  collected_at TIMESTAMPTZ NOT NULL,
  confirmed_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_external_basketball_imports_binding_fk
    FOREIGN KEY (binding_id)
    REFERENCES agent_external_sport_bindings (id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_basketball_imports_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_basketball_imports_version_unique
    UNIQUE (workspace_id, athlete_identity_id, version),
  CONSTRAINT agent_external_basketball_imports_values_check CHECK (
    version >= 1
    AND jsonb_typeof(preview) = 'object'
    AND NULLIF(btrim(confirmed_by_clerk_user_id), '') IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS agent_external_basketball_imports_latest_idx
  ON agent_external_basketball_imports
  (workspace_id, athlete_identity_id, version DESC);

CREATE OR REPLACE FUNCTION reject_agent_external_basketball_import_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'agent_external_basketball_imports est append-only';
END;
$$;

DROP TRIGGER IF EXISTS agent_external_basketball_imports_append_only
  ON agent_external_basketball_imports;

CREATE TRIGGER agent_external_basketball_imports_append_only
  BEFORE UPDATE OR DELETE ON agent_external_basketball_imports
  FOR EACH ROW
  EXECUTE FUNCTION reject_agent_external_basketball_import_mutation();

ALTER TABLE agent_external_consent_outbox
  ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS agent_external_consent_outbox_delivery_idx
  ON agent_external_consent_outbox
  (status, next_attempt_at, created_at)
  WHERE status IN ('pending', 'failed');

COMMIT;
