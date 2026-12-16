BEGIN;

CREATE TABLE IF NOT EXISTS agent_agencies (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  legal_name TEXT NOT NULL DEFAULT '',
  agency_kind TEXT NOT NULL CHECK (agency_kind IN ('independent', 'structured')),
  logo_url TEXT NULL,
  contact_email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  presentation TEXT NOT NULL DEFAULT '',
  sports TEXT[] NOT NULL DEFAULT '{}',
  countries TEXT[] NOT NULL DEFAULT '{}',
  licences JSONB NOT NULL DEFAULT '[]'::jsonb,
  social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  athlete_quota INTEGER NULL,
  external_athlete_quota INTEGER NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'suspended', 'archived')),
  created_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_agencies_workspace_id_id_key UNIQUE (workspace_id, id),
  CONSTRAINT agent_agencies_identity_check CHECK (
    NULLIF(btrim(workspace_id), '') IS NOT NULL
    AND NULLIF(btrim(display_name), '') IS NOT NULL
    AND NULLIF(btrim(contact_email), '') IS NOT NULL
    AND NULLIF(btrim(created_by_clerk_user_id), '') IS NOT NULL
  ),
  CONSTRAINT agent_agencies_email_check CHECK (
    contact_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  CONSTRAINT agent_agencies_url_check CHECK (
    (logo_url IS NULL OR logo_url ~* '^https?://[^[:space:]]+$')
    AND (website = '' OR website ~* '^https?://[^[:space:]]+$')
  ),
  CONSTRAINT agent_agencies_arrays_check CHECK (
    cardinality(sports) <= 24
    AND cardinality(countries) <= 64
    AND jsonb_typeof(licences) = 'array'
    AND jsonb_typeof(social_links) = 'array'
  ),
  CONSTRAINT agent_agencies_quota_check CHECK (
    (athlete_quota IS NULL OR athlete_quota >= 0)
    AND (external_athlete_quota IS NULL OR external_athlete_quota >= 0)
  )
);

CREATE INDEX IF NOT EXISTS agent_agencies_workspace_status_idx
  ON agent_agencies (workspace_id, status, lower(display_name));

CREATE TABLE IF NOT EXISTS agent_agency_invitations (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'agent', 'analyst')),
  status TEXT NOT NULL DEFAULT 'invited'
    CHECK (status IN ('invited', 'accepted', 'expired', 'revoked')),
  clerk_invitation_id TEXT NULL,
  invited_by_clerk_user_id TEXT NOT NULL,
  accepted_clerk_user_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ NULL,
  expires_at TIMESTAMPTZ NULL,
  revoked_at TIMESTAMPTZ NULL,
  CONSTRAINT agent_agency_invitations_agency_fk
    FOREIGN KEY (workspace_id, agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_agency_invitations_scope_key
    UNIQUE (workspace_id, agency_id, id),
  CONSTRAINT agent_agency_invitations_identity_check CHECK (
    NULLIF(btrim(email), '') IS NOT NULL
    AND NULLIF(btrim(invited_by_clerk_user_id), '') IS NOT NULL
    AND (clerk_invitation_id IS NULL OR NULLIF(btrim(clerk_invitation_id), '') IS NOT NULL)
  ),
  CONSTRAINT agent_agency_invitations_email_check CHECK (
    email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  CONSTRAINT agent_agency_invitations_state_check CHECK (
    (status = 'invited' AND accepted_clerk_user_id IS NULL AND accepted_at IS NULL AND revoked_at IS NULL)
    OR (status = 'accepted' AND accepted_clerk_user_id IS NOT NULL AND accepted_at IS NOT NULL AND revoked_at IS NULL)
    OR (status = 'expired' AND accepted_clerk_user_id IS NULL AND accepted_at IS NULL)
    OR (status = 'revoked' AND revoked_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS agent_agency_invitations_pending_email_unique_idx
  ON agent_agency_invitations (workspace_id, agency_id, lower(btrim(email)))
  WHERE status = 'invited';

CREATE UNIQUE INDEX IF NOT EXISTS agent_agency_invitations_clerk_unique_idx
  ON agent_agency_invitations (clerk_invitation_id)
  WHERE clerk_invitation_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS agent_agency_memberships (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  clerk_user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'agent', 'analyst')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'revoked')),
  invitation_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  suspended_at TIMESTAMPTZ NULL,
  revoked_at TIMESTAMPTZ NULL,
  CONSTRAINT agent_agency_memberships_agency_fk
    FOREIGN KEY (workspace_id, agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_agency_memberships_invitation_fk
    FOREIGN KEY (workspace_id, agency_id, invitation_id)
    REFERENCES agent_agency_invitations (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_agency_memberships_identity_check CHECK (
    NULLIF(btrim(clerk_user_id), '') IS NOT NULL
  ),
  CONSTRAINT agent_agency_memberships_state_check CHECK (
    (status = 'active' AND suspended_at IS NULL AND revoked_at IS NULL)
    OR (status = 'suspended' AND suspended_at IS NOT NULL AND revoked_at IS NULL)
    OR (status = 'revoked' AND revoked_at IS NOT NULL)
  ),
  CONSTRAINT agent_agency_memberships_agency_user_unique
    UNIQUE (workspace_id, agency_id, clerk_user_id),
  CONSTRAINT agent_agency_memberships_scope_key
    UNIQUE (workspace_id, agency_id, id)
);

CREATE INDEX IF NOT EXISTS agent_agency_memberships_user_status_idx
  ON agent_agency_memberships (clerk_user_id, status, workspace_id);

CREATE INDEX IF NOT EXISTS agent_agency_memberships_agency_status_idx
  ON agent_agency_memberships (workspace_id, agency_id, status, role);

CREATE TABLE IF NOT EXISTS agent_agency_membership_permissions (
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  membership_id UUID NOT NULL,
  permission TEXT NOT NULL CHECK (
    permission IN (
      'agency_manage',
      'members_manage',
      'portfolio_read',
      'portfolio_manage',
      'notes_read',
      'notes_manage',
      'passport_read',
      'analytics_read'
    )
  ),
  allowed BOOLEAN NOT NULL,
  updated_by_clerk_user_id TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, agency_id, membership_id, permission),
  CONSTRAINT agent_agency_membership_permissions_membership_fk
    FOREIGN KEY (workspace_id, agency_id, membership_id)
    REFERENCES agent_agency_memberships (workspace_id, agency_id, id)
    ON DELETE CASCADE,
  CONSTRAINT agent_agency_membership_permissions_actor_check
    CHECK (NULLIF(btrim(updated_by_clerk_user_id), '') IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS athlete_identities (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  identity_kind TEXT NOT NULL CHECK (identity_kind IN ('klique', 'external')),
  klique_athlete_id TEXT NULL,
  display_name TEXT NOT NULL,
  sport TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'proposed'
    CHECK (verification_status IN ('proposed', 'verified', 'merged', 'archived')),
  merged_into_id UUID NULL REFERENCES athlete_identities(id) ON DELETE RESTRICT,
  created_by_agency_id UUID NULL,
  created_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_identities_workspace_id_id_key UNIQUE (workspace_id, id),
  CONSTRAINT athlete_identities_created_by_agency_fk
    FOREIGN KEY (workspace_id, created_by_agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT athlete_identities_identity_check CHECK (
    NULLIF(btrim(workspace_id), '') IS NOT NULL
    AND NULLIF(btrim(display_name), '') IS NOT NULL
    AND NULLIF(btrim(sport), '') IS NOT NULL
    AND NULLIF(btrim(created_by_clerk_user_id), '') IS NOT NULL
    AND (
      (identity_kind = 'klique' AND NULLIF(btrim(klique_athlete_id), '') IS NOT NULL)
      OR (identity_kind = 'external' AND klique_athlete_id IS NULL)
    )
  ),
  CONSTRAINT athlete_identities_merge_check CHECK (
    (verification_status = 'merged' AND merged_into_id IS NOT NULL)
    OR (verification_status <> 'merged' AND merged_into_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS athlete_identities_klique_athlete_unique_idx
  ON athlete_identities (workspace_id, klique_athlete_id)
  WHERE klique_athlete_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS athlete_identities_search_idx
  ON athlete_identities (workspace_id, lower(display_name), lower(sport), verification_status);

CREATE TABLE IF NOT EXISTS external_athlete_profile_versions (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_identity_id UUID NOT NULL,
  version INTEGER NOT NULL,
  club_team TEXT NOT NULL DEFAULT '',
  position_discipline TEXT NOT NULL DEFAULT '',
  birth_date DATE NULL,
  nationalities TEXT[] NOT NULL DEFAULT '{}',
  height_cm INTEGER NULL,
  weight_kg NUMERIC(5, 2) NULL,
  availability TEXT NOT NULL DEFAULT '',
  short_presentation TEXT NOT NULL DEFAULT '',
  sporting_situation TEXT NOT NULL DEFAULT '',
  objectives TEXT NOT NULL DEFAULT '',
  portrait_url TEXT NULL,
  declared_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  evidence_level TEXT NOT NULL DEFAULT 'declared'
    CHECK (evidence_level IN ('declared', 'verified', 'official')),
  source_label TEXT NOT NULL,
  created_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT external_athlete_profile_versions_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT external_athlete_profile_versions_unique
    UNIQUE (workspace_id, athlete_identity_id, version),
  CONSTRAINT external_athlete_profile_versions_values_check CHECK (
    version >= 1
    AND (height_cm IS NULL OR height_cm BETWEEN 50 AND 300)
    AND (weight_kg IS NULL OR weight_kg BETWEEN 20 AND 500)
    AND (portrait_url IS NULL OR portrait_url ~* '^https?://[^[:space:]]+$')
    AND cardinality(nationalities) <= 8
    AND jsonb_typeof(declared_data) = 'object'
    AND NULLIF(btrim(source_label), '') IS NOT NULL
    AND NULLIF(btrim(created_by_clerk_user_id), '') IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS external_athlete_profile_versions_latest_idx
  ON external_athlete_profile_versions
  (workspace_id, athlete_identity_id, version DESC);

CREATE TABLE IF NOT EXISTS agency_portfolio_entries (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  athlete_identity_id UUID NOT NULL,
  assigned_membership_id UUID NULL,
  status TEXT NOT NULL DEFAULT 'prospect'
    CHECK (status IN ('prospect', 'pending_mandate', 'represented', 'former')),
  joined_on DATE NOT NULL DEFAULT CURRENT_DATE,
  left_on DATE NULL,
  availability TEXT NOT NULL DEFAULT '',
  next_deadline DATE NULL,
  created_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agency_portfolio_entries_agency_fk
    FOREIGN KEY (workspace_id, agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agency_portfolio_entries_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agency_portfolio_entries_assignee_fk
    FOREIGN KEY (workspace_id, agency_id, assigned_membership_id)
    REFERENCES agent_agency_memberships (workspace_id, agency_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agency_portfolio_entries_unique
    UNIQUE (workspace_id, agency_id, athlete_identity_id),
  CONSTRAINT agency_portfolio_entries_dates_check CHECK (
    left_on IS NULL OR left_on >= joined_on
  ),
  CONSTRAINT agency_portfolio_entries_state_check CHECK (
    (status = 'former' AND left_on IS NOT NULL)
    OR (status <> 'former' AND left_on IS NULL)
  ),
  CONSTRAINT agency_portfolio_entries_actor_check
    CHECK (NULLIF(btrim(created_by_clerk_user_id), '') IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS agency_portfolio_entries_agency_status_idx
  ON agency_portfolio_entries
  (workspace_id, agency_id, status, next_deadline);

CREATE TABLE IF NOT EXISTS agency_private_notes (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agency_id UUID NOT NULL,
  athlete_identity_id UUID NOT NULL,
  body TEXT NOT NULL,
  author_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agency_private_notes_portfolio_fk
    FOREIGN KEY (workspace_id, agency_id, athlete_identity_id)
    REFERENCES agency_portfolio_entries (workspace_id, agency_id, athlete_identity_id)
    ON DELETE RESTRICT,
  CONSTRAINT agency_private_notes_values_check CHECK (
    NULLIF(btrim(body), '') IS NOT NULL
    AND char_length(body) <= 4000
    AND NULLIF(btrim(author_clerk_user_id), '') IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS agency_private_notes_identity_idx
  ON agency_private_notes
  (workspace_id, agency_id, athlete_identity_id, created_at DESC);

CREATE TABLE IF NOT EXISTS athlete_identity_merge_events (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  source_identity_id UUID NOT NULL,
  target_identity_id UUID NOT NULL,
  actor_clerk_user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT athlete_identity_merge_events_source_fk
    FOREIGN KEY (workspace_id, source_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT athlete_identity_merge_events_target_fk
    FOREIGN KEY (workspace_id, target_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT athlete_identity_merge_events_values_check CHECK (
    source_identity_id <> target_identity_id
    AND NULLIF(btrim(actor_clerk_user_id), '') IS NOT NULL
    AND NULLIF(btrim(reason), '') IS NOT NULL
  )
);

CREATE OR REPLACE FUNCTION reject_athlete_identity_merge_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'athlete_identity_merge_events est append-only';
END;
$$;

DROP TRIGGER IF EXISTS athlete_identity_merge_events_append_only
  ON athlete_identity_merge_events;

CREATE TRIGGER athlete_identity_merge_events_append_only
  BEFORE UPDATE OR DELETE ON athlete_identity_merge_events
  FOR EACH ROW
  EXECUTE FUNCTION reject_athlete_identity_merge_event_mutation();

CREATE TABLE IF NOT EXISTS agent_funded_passports (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  athlete_identity_id UUID NOT NULL,
  funding_agency_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'suspended', 'archived')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility = 'private'),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  eligibility_state TEXT NOT NULL DEFAULT 'pending_mandate'
    CHECK (eligibility_state IN ('pending_mandate', 'pending_consent', 'eligible', 'suspended', 'revoked')),
  created_by_clerk_user_id TEXT NOT NULL,
  updated_by_clerk_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_funded_passports_identity_fk
    FOREIGN KEY (workspace_id, athlete_identity_id)
    REFERENCES athlete_identities (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_funded_passports_agency_fk
    FOREIGN KEY (workspace_id, funding_agency_id)
    REFERENCES agent_agencies (workspace_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT agent_funded_passports_identity_unique
    UNIQUE (workspace_id, athlete_identity_id),
  CONSTRAINT agent_funded_passports_values_check CHECK (
    jsonb_typeof(data) = 'object'
    AND version >= 1
    AND NULLIF(btrim(created_by_clerk_user_id), '') IS NOT NULL
    AND NULLIF(btrim(updated_by_clerk_user_id), '') IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS agent_funded_passports_agency_eligibility_idx
  ON agent_funded_passports
  (workspace_id, funding_agency_id, eligibility_state, updated_at DESC);

COMMIT;
