BEGIN;

CREATE TABLE IF NOT EXISTS agent_external_authorization_tokens (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  athlete_identity_id UUID NOT NULL,
  recipient_email TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'used', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_external_authorization_tokens_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_authorization_tokens_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_authorization_tokens_hash_unique UNIQUE (token_hash),
  CONSTRAINT agent_external_authorization_tokens_values_check CHECK (
    recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND NULLIF(btrim(token_hash), '') IS NOT NULL
    AND expires_at > created_at
    AND (
      (status = 'used' AND used_at IS NOT NULL AND revoked_at IS NULL)
      OR (status = 'revoked' AND revoked_at IS NOT NULL AND used_at IS NULL)
      OR (status IN ('active', 'expired') AND used_at IS NULL AND revoked_at IS NULL)
    )
  )
);

CREATE INDEX IF NOT EXISTS agent_external_authorization_tokens_lookup_idx
  ON agent_external_authorization_tokens (token_hash, status, expires_at);

CREATE INDEX IF NOT EXISTS agent_external_authorization_tokens_mandate_idx
  ON agent_external_authorization_tokens
  (workspace_id, mandate_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_external_authorization_outbox (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  authorization_token_id UUID NULL,
  recipient_email TEXT NOT NULL,
  recipient_kind TEXT NOT NULL CHECK (recipient_kind IN ('athlete', 'agency')),
  message_kind TEXT NOT NULL CHECK (
    message_kind IN (
      'accepted_confirmation',
      'management_link',
      'permissions_withdrawn',
      'agency_permissions_withdrawn',
      'refusal_confirmation',
      'agency_refusal_notice'
    )
  ),
  management_url TEXT NULL,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  removed_permissions TEXT[] NOT NULL DEFAULT '{}',
  valid_until TIMESTAMPTZ NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NULL,
  next_attempt_at TIMESTAMPTZ NULL,
  processing_started_at TIMESTAMPTZ NULL,
  sent_at TIMESTAMPTZ NULL,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_external_authorization_outbox_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_authorization_outbox_token_fk
    FOREIGN KEY (authorization_token_id)
    REFERENCES agent_external_authorization_tokens (id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_authorization_outbox_idempotency_unique
    UNIQUE (idempotency_key),
  CONSTRAINT agent_external_authorization_outbox_values_check CHECK (
    recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND NULLIF(btrim(idempotency_key), '') IS NOT NULL
    AND attempts >= 0
    AND (
      message_kind NOT IN ('accepted_confirmation', 'management_link')
      OR (
        authorization_token_id IS NOT NULL
        AND management_url ~ '^https?://[^[:space:]]+$'
        AND valid_until IS NOT NULL
      )
    )
  )
);

CREATE INDEX IF NOT EXISTS agent_external_authorization_outbox_ready_idx
  ON agent_external_authorization_outbox
  (status, next_attempt_at, created_at)
  WHERE status IN ('pending', 'failed');

CREATE TABLE IF NOT EXISTS agent_external_authorization_link_requests (
  id UUID PRIMARY KEY,
  mandate_id UUID NOT NULL,
  request_key_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_external_authorization_link_requests_mandate_fk
    FOREIGN KEY (mandate_id)
    REFERENCES agent_representation_mandates (id)
    ON DELETE CASCADE,
  CONSTRAINT agent_external_authorization_link_requests_values_check CHECK (
    NULLIF(btrim(request_key_hash), '') IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS agent_external_authorization_link_requests_rate_idx
  ON agent_external_authorization_link_requests
  (request_key_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_parental_authority_declarations (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  consent_id UUID NOT NULL,
  declaration_version TEXT NOT NULL,
  declaration_snapshot TEXT NOT NULL,
  declared_by_name TEXT NOT NULL,
  declared_by_email TEXT NOT NULL,
  declared_at TIMESTAMPTZ NOT NULL,
  authority_verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (authority_verification_status IN ('pending', 'verified', 'rejected')),
  guardian_verification_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_parental_authority_declarations_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_parental_authority_declarations_consent_fk
    FOREIGN KEY (consent_id)
    REFERENCES agent_mandate_consents (id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_parental_authority_declarations_guardian_fk
    FOREIGN KEY (guardian_verification_id)
    REFERENCES agent_guardian_verifications (id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_parental_authority_declarations_consent_unique UNIQUE (consent_id),
  CONSTRAINT agent_parental_authority_declarations_values_check CHECK (
    NULLIF(btrim(declaration_version), '') IS NOT NULL
    AND NULLIF(btrim(declaration_snapshot), '') IS NOT NULL
    AND NULLIF(btrim(declared_by_name), '') IS NOT NULL
    AND declared_by_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND (
      (
        authority_verification_status = 'verified'
        AND guardian_verification_id IS NOT NULL
        AND verified_at IS NOT NULL
      )
      OR (
        authority_verification_status <> 'verified'
        AND guardian_verification_id IS NULL
        AND verified_at IS NULL
      )
    )
  )
);

CREATE INDEX IF NOT EXISTS agent_parental_authority_declarations_mandate_idx
  ON agent_parental_authority_declarations
  (workspace_id, mandate_id, declared_at DESC);

COMMIT;
