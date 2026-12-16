BEGIN;

CREATE TABLE IF NOT EXISTS agent_recruitment_dossiers (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  title TEXT NOT NULL,
  recipient_club TEXT NOT NULL,
  recipient_contact TEXT NOT NULL DEFAULT '',
  target_season TEXT NOT NULL DEFAULT '',
  introduction TEXT NOT NULL DEFAULT '',
  cover_image_url TEXT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'shared', 'expired', 'revoked', 'archived')),
  created_by_clerk_user_id TEXT NOT NULL,
  updated_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ NULL,
  CONSTRAINT agent_recruitment_dossiers_agency_fk
    FOREIGN KEY (workspace_id, agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_recruitment_dossiers_scope_unique
    UNIQUE (workspace_id, agency_id, id),
  CONSTRAINT agent_recruitment_dossiers_values_check CHECK (
    NULLIF(btrim(title), '') IS NOT NULL
    AND NULLIF(btrim(recipient_club), '') IS NOT NULL
    AND (cover_image_url IS NULL OR cover_image_url ~* '^https?://[^[:space:]]+$')
  )
);

CREATE INDEX IF NOT EXISTS agent_recruitment_dossiers_scope_idx
  ON agent_recruitment_dossiers (workspace_id, agency_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS agent_recruitment_dossier_items (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  dossier_id UUID NOT NULL,
  athlete_identity_id UUID NOT NULL,
  position INTEGER NOT NULL,
  argument TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_recruitment_dossier_items_dossier_fk
    FOREIGN KEY (workspace_id, agency_id, dossier_id)
    REFERENCES agent_recruitment_dossiers (workspace_id, agency_id, id)
    ON DELETE CASCADE,
  CONSTRAINT agent_recruitment_dossier_items_portfolio_fk
    FOREIGN KEY (workspace_id, agency_id, athlete_identity_id)
    REFERENCES agency_portfolio_entries (workspace_id, agency_id, athlete_identity_id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_recruitment_dossier_items_unique
    UNIQUE (workspace_id, agency_id, dossier_id, athlete_identity_id),
  CONSTRAINT agent_recruitment_dossier_items_position_unique
    UNIQUE (workspace_id, agency_id, dossier_id, position),
  CONSTRAINT agent_recruitment_dossier_items_position_check CHECK (position >= 0)
);

CREATE TABLE IF NOT EXISTS agent_recruitment_dossier_versions (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  dossier_id UUID NOT NULL,
  version INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  created_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_recruitment_dossier_versions_dossier_fk
    FOREIGN KEY (workspace_id, agency_id, dossier_id)
    REFERENCES agent_recruitment_dossiers (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_recruitment_dossier_versions_scope_unique
    UNIQUE (workspace_id, agency_id, id),
  CONSTRAINT agent_recruitment_dossier_versions_unique
    UNIQUE (workspace_id, agency_id, dossier_id, version),
  CONSTRAINT agent_recruitment_dossier_versions_snapshot_check
    CHECK (jsonb_typeof(snapshot) = 'object' AND version >= 1)
);

CREATE OR REPLACE FUNCTION reject_agent_recruitment_dossier_version_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'agent_recruitment_dossier_versions est append-only';
END;
$$;

DROP TRIGGER IF EXISTS agent_recruitment_dossier_versions_append_only
  ON agent_recruitment_dossier_versions;

CREATE TRIGGER agent_recruitment_dossier_versions_append_only
  BEFORE UPDATE OR DELETE ON agent_recruitment_dossier_versions
  FOR EACH ROW
  EXECUTE FUNCTION reject_agent_recruitment_dossier_version_mutation();

CREATE TABLE IF NOT EXISTS agent_recruitment_dossier_shares (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  dossier_id UUID NOT NULL,
  version_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_viewed_at TIMESTAMPTZ NULL,
  view_count INTEGER NOT NULL DEFAULT 0,
  download_count INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT agent_recruitment_dossier_shares_dossier_fk
    FOREIGN KEY (workspace_id, agency_id, dossier_id)
    REFERENCES agent_recruitment_dossiers (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_recruitment_dossier_shares_version_fk
    FOREIGN KEY (workspace_id, agency_id, version_id)
    REFERENCES agent_recruitment_dossier_versions (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_recruitment_dossier_shares_counts_check
    CHECK (view_count >= 0 AND download_count >= 0)
);

CREATE INDEX IF NOT EXISTS agent_recruitment_dossier_shares_scope_idx
  ON agent_recruitment_dossier_shares (workspace_id, agency_id, dossier_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_recruitment_dossier_events (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  dossier_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'created', 'updated', 'duplicated', 'shared', 'viewed',
      'downloaded', 'expired', 'revoked', 'archived'
    )
  ),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('agent', 'recipient', 'system')),
  actor_clerk_user_id TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_recruitment_dossier_events_dossier_fk
    FOREIGN KEY (workspace_id, agency_id, dossier_id)
    REFERENCES agent_recruitment_dossiers (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_recruitment_dossier_events_metadata_check
    CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE INDEX IF NOT EXISTS agent_recruitment_dossier_events_scope_idx
  ON agent_recruitment_dossier_events (workspace_id, agency_id, dossier_id, created_at DESC);

CREATE OR REPLACE FUNCTION reject_agent_recruitment_dossier_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'agent_recruitment_dossier_events est append-only';
END;
$$;

DROP TRIGGER IF EXISTS agent_recruitment_dossier_events_append_only
  ON agent_recruitment_dossier_events;

CREATE TRIGGER agent_recruitment_dossier_events_append_only
  BEFORE UPDATE OR DELETE ON agent_recruitment_dossier_events
  FOR EACH ROW
  EXECUTE FUNCTION reject_agent_recruitment_dossier_event_mutation();

COMMIT;
