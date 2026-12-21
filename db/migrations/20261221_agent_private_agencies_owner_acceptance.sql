BEGIN;

ALTER TABLE agent_agencies
  ADD COLUMN IF NOT EXISTS directory_visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (directory_visibility IN ('public', 'private'));

ALTER TABLE agent_agency_invitations
  ADD COLUMN IF NOT EXISTS acceptance_token_hash TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS agent_agency_invitations_acceptance_token_unique_idx
  ON agent_agency_invitations (acceptance_token_hash)
  WHERE acceptance_token_hash IS NOT NULL;

COMMIT;
