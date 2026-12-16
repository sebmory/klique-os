BEGIN;

CREATE TABLE IF NOT EXISTS agent_representation_mandates (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  athlete_identity_id UUID NOT NULL,
  initiated_by_type TEXT NOT NULL CHECK (initiated_by_type IN ('agency', 'athlete')),
  initiated_by_clerk_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'active', 'refused', 'suspended', 'expired', 'revoked')),
  starts_on DATE NULL,
  ends_on DATE NULL,
  sport_scope TEXT[] NOT NULL DEFAULT '{}',
  territory_scope TEXT[] NOT NULL DEFAULT '{}',
  permissions TEXT[] NOT NULL DEFAULT '{}',
  minor_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (minor_status IN ('adult', 'minor', 'unknown')),
  platform_relation_accepted_at TIMESTAMPTZ NULL,
  legal_contract_status TEXT NOT NULL DEFAULT 'not_recorded'
    CHECK (legal_contract_status IN ('not_recorded', 'declared_external', 'verified_external', 'ended')),
  legal_contract_reference TEXT NULL,
  current_consent_version INTEGER NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  activated_at TIMESTAMPTZ NULL,
  refused_at TIMESTAMPTZ NULL,
  suspended_at TIMESTAMPTZ NULL,
  expired_at TIMESTAMPTZ NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_representation_mandates_agency_fk
    FOREIGN KEY (workspace_id, agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_representation_mandates_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_representation_mandates_scope_key
    UNIQUE (workspace_id, agency_id, id),
  CONSTRAINT agent_representation_mandates_actor_check
    CHECK (NULLIF(btrim(initiated_by_clerk_user_id), '') IS NOT NULL),
  CONSTRAINT agent_representation_mandates_dates_check
    CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT agent_representation_mandates_scope_check
    CHECK (
      cardinality(sport_scope) BETWEEN 1 AND 24
      AND cardinality(territory_scope) BETWEEN 1 AND 64
      AND permissions <@ ARRAY[
        'profile',
        'statistics',
        'media',
        'contact',
        'availability',
        'documents',
        'exports',
        'third_party_presentation'
      ]::TEXT[]
    ),
  CONSTRAINT agent_representation_mandates_consent_check
    CHECK (current_consent_version IS NULL OR current_consent_version >= 1),
  CONSTRAINT agent_representation_mandates_state_check CHECK (
    (status = 'requested'
      AND activated_at IS NULL
      AND refused_at IS NULL
      AND suspended_at IS NULL
      AND expired_at IS NULL
      AND revoked_at IS NULL)
    OR (status = 'active'
      AND platform_relation_accepted_at IS NOT NULL
      AND current_consent_version IS NOT NULL
      AND activated_at IS NOT NULL
      AND refused_at IS NULL
      AND suspended_at IS NULL
      AND expired_at IS NULL
      AND revoked_at IS NULL)
    OR (status = 'refused' AND refused_at IS NOT NULL)
    OR (status = 'suspended' AND suspended_at IS NOT NULL AND revoked_at IS NULL)
    OR (status = 'expired' AND expired_at IS NOT NULL)
    OR (status = 'revoked' AND revoked_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS agent_representation_mandates_open_unique_idx
  ON agent_representation_mandates (workspace_id, agency_id, athlete_identity_id)
  WHERE status IN ('requested', 'active', 'suspended');

CREATE INDEX IF NOT EXISTS agent_representation_mandates_agency_status_idx
  ON agent_representation_mandates
  (workspace_id, agency_id, status, ends_on);

CREATE INDEX IF NOT EXISTS agent_representation_mandates_athlete_status_idx
  ON agent_representation_mandates
  (workspace_id, athlete_identity_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS agent_mandate_consents (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  version INTEGER NOT NULL,
  signer_type TEXT NOT NULL CHECK (signer_type IN ('athlete', 'legal_representative')),
  signer_clerk_user_id TEXT NULL,
  signer_email TEXT NULL,
  signer_name TEXT NOT NULL,
  permissions TEXT[] NOT NULL,
  sport_scope TEXT[] NOT NULL,
  territory_scope TEXT[] NOT NULL,
  statement_version TEXT NOT NULL,
  statement_snapshot TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected', 'revoked', 'superseded')),
  verification_method TEXT NOT NULL
    CHECK (verification_method IN ('klique_session', 'verified_email_link', 'admin_review')),
  accepted_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ NULL,
  verified_by_clerk_user_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_mandate_consents_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_mandate_consents_version_unique
    UNIQUE (workspace_id, mandate_id, version),
  CONSTRAINT agent_mandate_consents_signer_check CHECK (
    NULLIF(btrim(signer_name), '') IS NOT NULL
    AND (
      NULLIF(btrim(COALESCE(signer_clerk_user_id, '')), '') IS NOT NULL
      OR NULLIF(btrim(COALESCE(signer_email, '')), '') IS NOT NULL
    )
  ),
  CONSTRAINT agent_mandate_consents_statement_check CHECK (
    NULLIF(btrim(statement_version), '') IS NOT NULL
    AND NULLIF(btrim(statement_snapshot), '') IS NOT NULL
  ),
  CONSTRAINT agent_mandate_consents_scope_check CHECK (
    cardinality(permissions) >= 1
    AND permissions <@ ARRAY[
      'profile',
      'statistics',
      'media',
      'contact',
      'availability',
      'documents',
      'exports',
      'third_party_presentation'
    ]::TEXT[]
    AND cardinality(sport_scope) >= 1
    AND cardinality(territory_scope) >= 1
  ),
  CONSTRAINT agent_mandate_consents_verification_check CHECK (
    (verification_status = 'verified' AND verified_at IS NOT NULL)
    OR (verification_status <> 'verified')
  )
);

CREATE INDEX IF NOT EXISTS agent_mandate_consents_mandate_latest_idx
  ON agent_mandate_consents (workspace_id, mandate_id, version DESC);

CREATE TABLE IF NOT EXISTS agent_guardian_verifications (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  consent_id UUID NOT NULL,
  representative_name TEXT NOT NULL,
  relationship_to_athlete TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected', 'revoked')),
  verification_method TEXT NOT NULL
    CHECK (verification_method IN ('verified_email_link', 'admin_review')),
  evidence_reference_hash TEXT NULL,
  verified_by_clerk_user_id TEXT NULL,
  verified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_guardian_verifications_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_guardian_verifications_consent_fk
    FOREIGN KEY (consent_id)
    REFERENCES agent_mandate_consents (id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_guardian_verifications_unique
    UNIQUE (workspace_id, mandate_id, consent_id),
  CONSTRAINT agent_guardian_verifications_identity_check CHECK (
    NULLIF(btrim(representative_name), '') IS NOT NULL
    AND NULLIF(btrim(relationship_to_athlete), '') IS NOT NULL
  ),
  CONSTRAINT agent_guardian_verifications_state_check CHECK (
    (verification_status = 'verified' AND verified_at IS NOT NULL)
    OR (verification_status <> 'verified')
  )
);

CREATE TABLE IF NOT EXISTS agent_external_identity_verifications (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_identity_id UUID NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected', 'expired')),
  verification_method TEXT NOT NULL
    CHECK (verification_method IN ('verified_email_link', 'admin_review')),
  verified_email TEXT NULL,
  evidence_reference_hash TEXT NULL,
  requested_by_agency_id UUID NOT NULL,
  verified_by_clerk_user_id TEXT NULL,
  verified_at TIMESTAMPTZ NULL,
  expires_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_external_identity_verifications_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_identity_verifications_agency_fk
    FOREIGN KEY (workspace_id, requested_by_agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_identity_verifications_state_check CHECK (
    (verification_status = 'verified'
      AND verified_at IS NOT NULL
      AND NULLIF(btrim(COALESCE(verified_email, '')), '') IS NOT NULL)
    OR verification_status <> 'verified'
  )
);

CREATE INDEX IF NOT EXISTS agent_external_identity_verifications_identity_idx
  ON agent_external_identity_verifications
  (workspace_id, athlete_identity_id, verification_status, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_external_consent_challenges (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  athlete_identity_id UUID NOT NULL,
  recipient_email TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'used', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_external_consent_challenges_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_consent_challenges_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_consent_challenges_token_unique UNIQUE (token_hash),
  CONSTRAINT agent_external_consent_challenges_values_check CHECK (
    recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND NULLIF(btrim(token_hash), '') IS NOT NULL
    AND expires_at > created_at
    AND (
      (status = 'used' AND used_at IS NOT NULL)
      OR (status <> 'used')
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS agent_external_consent_challenges_pending_unique_idx
  ON agent_external_consent_challenges (workspace_id, mandate_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS agent_external_consent_outbox (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  challenge_id UUID NOT NULL,
  recipient_email TEXT NOT NULL,
  consent_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ NULL,
  CONSTRAINT agent_external_consent_outbox_challenge_fk
    FOREIGN KEY (challenge_id)
    REFERENCES agent_external_consent_challenges (id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_consent_outbox_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_external_consent_outbox_unique UNIQUE (challenge_id),
  CONSTRAINT agent_external_consent_outbox_values_check CHECK (
    recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND consent_url ~ '^https?://[^[:space:]]+$'
    AND attempts >= 0
  )
);

CREATE TABLE IF NOT EXISTS agent_mandate_events (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'requested',
      'consent_requested',
      'consent_recorded',
      'guardian_verified',
      'identity_verified',
      'age_verified',
      'activated',
      'refused',
      'suspended',
      'resumed',
      'expired',
      'revoked',
      'permissions_changed'
    )
  ),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('agency', 'athlete', 'guardian', 'admin', 'system')),
  actor_clerk_user_id TEXT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_mandate_events_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_mandate_events_payload_check
    CHECK (jsonb_typeof(payload) = 'object')
);

CREATE INDEX IF NOT EXISTS agent_mandate_events_timeline_idx
  ON agent_mandate_events (workspace_id, mandate_id, occurred_at ASC, id ASC);

CREATE OR REPLACE FUNCTION reject_agent_mandate_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'agent_mandate_events est append-only';
END;
$$;

DROP TRIGGER IF EXISTS agent_mandate_events_append_only ON agent_mandate_events;

CREATE TRIGGER agent_mandate_events_append_only
  BEFORE UPDATE OR DELETE ON agent_mandate_events
  FOR EACH ROW
  EXECUTE FUNCTION reject_agent_mandate_event_mutation();

CREATE TABLE IF NOT EXISTS agent_mandate_notifications (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  mandate_id UUID NOT NULL,
  recipient_clerk_user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  action_href TEXT NOT NULL,
  read_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_mandate_notifications_mandate_fk
    FOREIGN KEY (workspace_id, agency_id, mandate_id)
    REFERENCES agent_representation_mandates (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_mandate_notifications_values_check CHECK (
    NULLIF(btrim(recipient_clerk_user_id), '') IS NOT NULL
    AND NULLIF(btrim(type), '') IS NOT NULL
    AND NULLIF(btrim(title), '') IS NOT NULL
    AND action_href ~ '^/[^/]'
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS agent_mandate_notifications_idempotency_idx
  ON agent_mandate_notifications
  (workspace_id, recipient_clerk_user_id, mandate_id, type);

CREATE TABLE IF NOT EXISTS agent_funded_passport_versions (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  passport_id UUID NOT NULL,
  athlete_identity_id UUID NOT NULL,
  funding_agency_id UUID NOT NULL,
  version INTEGER NOT NULL,
  data JSONB NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('agency_declared', 'verified', 'official')),
  created_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_funded_passport_versions_passport_fk
    FOREIGN KEY (passport_id)
    REFERENCES agent_funded_passports (id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_funded_passport_versions_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_funded_passport_versions_agency_fk
    FOREIGN KEY (workspace_id, funding_agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_funded_passport_versions_unique
    UNIQUE (workspace_id, passport_id, version),
  CONSTRAINT agent_funded_passport_versions_values_check CHECK (
    version >= 1
    AND jsonb_typeof(data) = 'object'
    AND NULLIF(btrim(created_by_clerk_user_id), '') IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS agent_funded_passport_versions_identity_idx
  ON agent_funded_passport_versions
  (workspace_id, athlete_identity_id, version DESC);

CREATE OR REPLACE FUNCTION reject_agent_funded_passport_version_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'agent_funded_passport_versions est append-only';
END;
$$;

DROP TRIGGER IF EXISTS agent_funded_passport_versions_append_only
  ON agent_funded_passport_versions;

CREATE TRIGGER agent_funded_passport_versions_append_only
  BEFORE UPDATE OR DELETE ON agent_funded_passport_versions
  FOR EACH ROW
  EXECUTE FUNCTION reject_agent_funded_passport_version_mutation();

COMMIT;
