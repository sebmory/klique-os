BEGIN;

CREATE TABLE IF NOT EXISTS agent_mandate_permission_requests (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  recipient_email TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'partially_accepted', 'refused', 'expired', 'revoked')),
  requested_by_clerk_user_id TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  decided_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_mandate_permission_requests_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_mandate_permission_requests_scope_unique
    UNIQUE (workspace_id, agency_id, mandate_id, id, recipient_email),
  CONSTRAINT agent_mandate_permission_requests_values_check CHECK (
    recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND NULLIF(btrim(requested_by_clerk_user_id), '') IS NOT NULL
    AND char_length(message) <= 2000
    AND expires_at > created_at
    AND (
      (status = 'pending' AND decided_at IS NULL)
      OR (status <> 'pending' AND decided_at IS NOT NULL)
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS agent_mandate_permission_requests_pending_idx
  ON agent_mandate_permission_requests (workspace_id, mandate_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS agent_mandate_permission_requests_history_idx
  ON agent_mandate_permission_requests
  (workspace_id, agency_id, mandate_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_mandate_permission_request_items (
  request_id UUID NOT NULL,
  permission TEXT NOT NULL CHECK (
    permission IN (
      'profile',
      'statistics',
      'media',
      'contact',
      'availability',
      'documents',
      'exports',
      'third_party_presentation'
    )
  ),
  decision TEXT NOT NULL DEFAULT 'pending'
    CHECK (decision IN ('pending', 'accepted', 'refused')),
  decided_at TIMESTAMPTZ NULL,
  PRIMARY KEY (request_id, permission),
  CONSTRAINT agent_mandate_permission_request_items_request_fk
    FOREIGN KEY (request_id)
    REFERENCES agent_mandate_permission_requests (id)
    ON DELETE CASCADE,
  CONSTRAINT agent_mandate_permission_request_items_decision_state_check CHECK (
    (decision = 'pending' AND decided_at IS NULL)
    OR (decision <> 'pending' AND decided_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS agent_mandate_permission_request_tokens (
  id UUID PRIMARY KEY,
  request_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'used', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_mandate_permission_request_tokens_request_fk
    FOREIGN KEY (request_id)
    REFERENCES agent_mandate_permission_requests (id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_mandate_permission_request_tokens_scope_unique
    UNIQUE (request_id, id),
  CONSTRAINT agent_mandate_permission_request_tokens_values_check CHECK (
    NULLIF(btrim(token_hash), '') IS NOT NULL
    AND expires_at > created_at
    AND (
      (status = 'used' AND used_at IS NOT NULL AND revoked_at IS NULL)
      OR (status = 'revoked' AND revoked_at IS NOT NULL AND used_at IS NULL)
      OR (status IN ('active', 'expired') AND used_at IS NULL AND revoked_at IS NULL)
    )
  )
);

CREATE INDEX IF NOT EXISTS agent_mandate_permission_request_tokens_lookup_idx
  ON agent_mandate_permission_request_tokens (token_hash, status, expires_at);

CREATE TABLE IF NOT EXISTS agent_mandate_permission_request_outbox (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  request_id UUID NOT NULL,
  token_id UUID NOT NULL,
  recipient_email TEXT NOT NULL,
  request_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NULL,
  next_attempt_at TIMESTAMPTZ NULL,
  processing_started_at TIMESTAMPTZ NULL,
  sent_at TIMESTAMPTZ NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_mandate_permission_request_outbox_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_mandate_permission_request_outbox_request_fk
    FOREIGN KEY (
      workspace_id,
      agency_id,
      mandate_id,
      request_id,
      recipient_email
    )
    REFERENCES agent_mandate_permission_requests (
      workspace_id,
      agency_id,
      mandate_id,
      id,
      recipient_email
    )
    ON DELETE RESTRICT,
  CONSTRAINT agent_mandate_permission_request_outbox_token_fk
    FOREIGN KEY (request_id, token_id)
    REFERENCES agent_mandate_permission_request_tokens (request_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_mandate_permission_request_outbox_request_unique UNIQUE (request_id),
  CONSTRAINT agent_mandate_permission_request_outbox_token_unique UNIQUE (token_id),
  CONSTRAINT agent_mandate_permission_request_outbox_values_check CHECK (
    recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND request_url ~ '^https?://[^[:space:]]+$'
    AND NULLIF(btrim(idempotency_key), '') IS NOT NULL
    AND attempts >= 0
  )
);

CREATE INDEX IF NOT EXISTS agent_mandate_permission_request_outbox_ready_idx
  ON agent_mandate_permission_request_outbox
  (status, next_attempt_at, created_at)
  WHERE status IN ('pending', 'failed');

COMMIT;
