import { randomUUID } from "node:crypto";
import {
  agentMandatePermissions,
  assertAgentPermission,
  type AgentAccessContext,
  type AgentMandate,
  type AgentMandatePermission,
} from "./domain";
import { hasValidAgentPermissionDependencies } from "./permission-descriptions";
import { getAgentSql } from "./postgres";
import { normalizeAgentDate } from "./dates";

const asString = (value: unknown): string => value === null || value === undefined
  ? ""
  : String(value);

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(String).filter(Boolean) : [];

export type ExternalAuthorizationSummary = {
  mandateId: string;
  athleteName: string;
  agencyName: string;
  agencyLegalName: string;
  agencyPresentation: string;
  agencyContactEmail: string;
  agencyPhone: string;
  agencyWebsite: string;
  agencyLogoUrl: string | null;
  sportScope: string[];
  territoryScope: string[];
  permissions: AgentMandatePermission[];
  minorStatus: AgentMandate["minorStatus"];
  startsOn: string | null;
  endsOn: string | null;
  managementExpiresAt: string;
};

export const sendExternalAuthorizationManagementLink = async (
  context: AgentAccessContext,
  actorClerkUserId: string,
  input: {
    mandateId: string;
    tokenHash: string;
    managementUrl: string;
    expiresAt: string;
  },
): Promise<void> => {
  assertAgentPermission(context, "portfolio_manage");
  if (!input.tokenHash || !input.managementUrl.startsWith("http")) {
    throw new Error("Invalid external management link");
  }
  const tokenId = randomUUID();
  const outboxId = randomUUID();
  const eventId = randomUUID();
  const rows = await getAgentSql()`
    WITH target AS (
      SELECT
        mandate.workspace_id,
        mandate.agency_id,
        mandate.id AS mandate_id,
        mandate.athlete_identity_id,
        mandate.permissions,
        (
          SELECT lower(consent.signer_email)
          FROM agent_mandate_consents consent
          WHERE consent.workspace_id = mandate.workspace_id
            AND consent.agency_id = mandate.agency_id
            AND consent.mandate_id = mandate.id
            AND consent.verification_status = 'verified'
            AND consent.verification_method = 'verified_email_link'
            AND NULLIF(btrim(consent.signer_email), '') IS NOT NULL
          ORDER BY consent.version DESC
          LIMIT 1
        ) AS verified_email
      FROM agent_representation_mandates mandate
      JOIN athlete_identities identity
        ON identity.workspace_id = mandate.workspace_id
        AND identity.id = mandate.athlete_identity_id
        AND identity.identity_kind = 'external'
      WHERE mandate.workspace_id = ${context.agency.workspaceId}
        AND mandate.agency_id = ${context.agency.id}::uuid
        AND mandate.id = ${input.mandateId}::uuid
        AND mandate.status IN ('requested', 'active', 'suspended')
      FOR UPDATE OF mandate
    ),
    eligible AS (
      SELECT * FROM target WHERE verified_email IS NOT NULL
    ),
    revoked AS (
      UPDATE agent_external_authorization_tokens token
      SET status = 'revoked', revoked_at = NOW()
      FROM eligible
      WHERE token.workspace_id = eligible.workspace_id
        AND token.mandate_id = eligible.mandate_id
        AND token.status = 'active'
      RETURNING token.id
    ),
    inserted_token AS (
      INSERT INTO agent_external_authorization_tokens (
        id, workspace_id, agency_id, mandate_id, athlete_identity_id,
        recipient_email, token_hash, expires_at
      )
      SELECT
        ${tokenId}::uuid,
        workspace_id,
        agency_id,
        mandate_id,
        athlete_identity_id,
        verified_email,
        ${input.tokenHash},
        ${input.expiresAt}::timestamptz
      FROM eligible
      RETURNING *
    ),
    queued AS (
      INSERT INTO agent_external_authorization_outbox (
        id, workspace_id, agency_id, mandate_id, authorization_token_id,
        recipient_email, recipient_kind, message_kind, management_url,
        permissions, valid_until, idempotency_key
      )
      SELECT
        ${outboxId}::uuid,
        inserted_token.workspace_id,
        inserted_token.agency_id,
        inserted_token.mandate_id,
        inserted_token.id,
        inserted_token.recipient_email,
        'athlete',
        'management_link',
        ${input.managementUrl},
        eligible.permissions,
        inserted_token.expires_at,
        ${`external-management-link:${tokenId}`}
      FROM inserted_token
      JOIN eligible ON eligible.mandate_id = inserted_token.mandate_id
      RETURNING mandate_id
    )
    INSERT INTO agent_mandate_events (
      id, workspace_id, agency_id, mandate_id, event_type, actor_type,
      actor_clerk_user_id, payload
    )
    SELECT
      ${eventId}::uuid,
      eligible.workspace_id,
      eligible.agency_id,
      eligible.mandate_id,
      'consent_requested',
      'agency',
      ${actorClerkUserId},
      jsonb_build_object(
        'action', 'management_link_queued',
        'recipientSource', 'verified_consent_email',
        'authorizationTokenRotated', TRUE
      )
    FROM eligible
    JOIN queued ON queued.mandate_id = eligible.mandate_id
    RETURNING mandate_id
  `;
  if (!rows[0]) throw new Error("Verified consent email required");
};

export const refuseExternalConsent = async (
  tokenHash: string,
  signerName: string,
): Promise<{ agencyName: string }> => {
  const normalizedSignerName = signerName.trim();
  if (!normalizedSignerName) throw new Error("Invalid external refusal");
  const eventId = randomUUID();
  const athleteOutboxId = randomUUID();
  const agencyOutboxId = randomUUID();
  const rows = await getAgentSql()`
    WITH challenge AS (
      SELECT
        c.*,
        m.permissions,
        m.minor_status,
        a.display_name AS agency_name,
        a.contact_email AS agency_contact_email
      FROM agent_external_consent_challenges c
      JOIN agent_representation_mandates m
        ON m.workspace_id = c.workspace_id
        AND m.agency_id = c.agency_id
        AND m.id = c.mandate_id
      JOIN agent_agencies a
        ON a.workspace_id = c.workspace_id
        AND a.id = c.agency_id
      WHERE c.token_hash = ${tokenHash}
        AND c.status = 'pending'
        AND c.expires_at >= NOW()
        AND m.status = 'requested'
      FOR UPDATE OF c, m
    ),
    updated AS (
      UPDATE agent_representation_mandates mandate
      SET status = 'refused', refused_at = NOW(), updated_at = NOW()
      FROM challenge
      WHERE mandate.id = challenge.mandate_id
      RETURNING mandate.*
    ),
    used AS (
      UPDATE agent_external_consent_challenges consent_challenge
      SET status = 'used', used_at = NOW()
      FROM challenge
      WHERE consent_challenge.id = challenge.id
      RETURNING consent_challenge.id
    ),
    cancelled_delivery AS (
      UPDATE agent_external_consent_outbox outbox
      SET status = 'cancelled', processing_started_at = NULL
      FROM challenge
      WHERE outbox.challenge_id = challenge.id
        AND outbox.status IN ('pending', 'failed')
      RETURNING outbox.id
    ),
    event AS (
      INSERT INTO agent_mandate_events (
        id, workspace_id, agency_id, mandate_id, event_type, actor_type, payload
      )
      SELECT
        ${eventId}::uuid,
        updated.workspace_id,
        updated.agency_id,
        updated.id,
        'refused',
        CASE WHEN challenge.minor_status = 'adult' THEN 'athlete' ELSE 'guardian' END,
        jsonb_build_object(
          'signerName', ${normalizedSignerName}::text,
          'method', 'verified_email_link'
        )
      FROM updated
      JOIN challenge ON challenge.mandate_id = updated.id
      RETURNING mandate_id
    ),
    athlete_email AS (
      INSERT INTO agent_external_authorization_outbox (
        id, workspace_id, agency_id, mandate_id, recipient_email, recipient_kind,
        message_kind, permissions, idempotency_key
      )
      SELECT
        ${athleteOutboxId}::uuid,
        challenge.workspace_id,
        challenge.agency_id,
        challenge.mandate_id,
        challenge.recipient_email,
        'athlete',
        'refusal_confirmation',
        challenge.permissions,
        ${`external-refusal-athlete:${eventId}`}
      FROM challenge, event
      RETURNING id
    ),
    agency_email AS (
      INSERT INTO agent_external_authorization_outbox (
        id, workspace_id, agency_id, mandate_id, recipient_email, recipient_kind,
        message_kind, permissions, idempotency_key
      )
      SELECT
        ${agencyOutboxId}::uuid,
        challenge.workspace_id,
        challenge.agency_id,
        challenge.mandate_id,
        challenge.agency_contact_email,
        'agency',
        'agency_refusal_notice',
        challenge.permissions,
        ${`external-refusal-agency:${eventId}`}
      FROM challenge, event
      RETURNING id
    ),
    notifications AS (
      INSERT INTO agent_mandate_notifications (
        id, workspace_id, agency_id, mandate_id, recipient_clerk_user_id,
        type, title, body, action_href
      )
      SELECT
        gen_random_uuid(),
        updated.workspace_id,
        updated.agency_id,
        updated.id,
        membership.clerk_user_id,
        ${`external_refused_${eventId}`},
        'Demande refusée',
        'L’athlète externe a refusé la demande numérique.',
        '/agent/mandates'
      FROM updated
      JOIN agent_agency_memberships membership
        ON membership.workspace_id = updated.workspace_id
        AND membership.agency_id = updated.agency_id
        AND membership.status = 'active'
    )
    SELECT challenge.agency_name
    FROM challenge, used, event, athlete_email, agency_email
  `;
  if (!rows[0]) throw new Error("External refusal conflict");
  return { agencyName: asString(rows[0].agency_name) };
};

export const getExternalAuthorizationSummary = async (
  tokenHash: string,
): Promise<ExternalAuthorizationSummary | null> => {
  const rows = await getAgentSql()`
    SELECT
      mandate.id AS mandate_id,
      identity.display_name AS athlete_name,
      agency.display_name AS agency_name,
      agency.legal_name AS agency_legal_name,
      agency.presentation AS agency_presentation,
      agency.contact_email AS agency_contact_email,
      agency.phone AS agency_phone,
      agency.website AS agency_website,
      agency.logo_url AS agency_logo_url,
      mandate.sport_scope,
      mandate.territory_scope,
      mandate.permissions,
      mandate.minor_status,
      mandate.starts_on,
      mandate.ends_on,
      token.expires_at AS management_expires_at
    FROM agent_external_authorization_tokens token
    JOIN agent_representation_mandates mandate
      ON mandate.workspace_id = token.workspace_id
      AND mandate.agency_id = token.agency_id
      AND mandate.id = token.mandate_id
    JOIN athlete_identities identity
      ON identity.workspace_id = token.workspace_id
      AND identity.id = token.athlete_identity_id
      AND identity.identity_kind = 'external'
    JOIN agent_agencies agency
      ON agency.workspace_id = token.workspace_id
      AND agency.id = token.agency_id
      AND agency.status = 'active'
    WHERE token.token_hash = ${tokenHash}
      AND token.status = 'active'
      AND token.expires_at >= NOW()
      AND mandate.status IN ('requested', 'active', 'suspended')
    LIMIT 1
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    mandateId: asString(row.mandate_id),
    athleteName: asString(row.athlete_name),
    agencyName: asString(row.agency_name),
    agencyLegalName: asString(row.agency_legal_name),
    agencyPresentation: asString(row.agency_presentation),
    agencyContactEmail: asString(row.agency_contact_email),
    agencyPhone: asString(row.agency_phone),
    agencyWebsite: asString(row.agency_website),
    agencyLogoUrl: row.agency_logo_url ? asString(row.agency_logo_url) : null,
    sportScope: asStringArray(row.sport_scope),
    territoryScope: asStringArray(row.territory_scope),
    permissions: asStringArray(row.permissions) as AgentMandatePermission[],
    minorStatus: asString(row.minor_status) as AgentMandate["minorStatus"],
    startsOn: normalizeAgentDate(row.starts_on),
    endsOn: normalizeAgentDate(row.ends_on),
    managementExpiresAt: asString(row.management_expires_at),
  };
};

export const requestExternalAuthorizationLink = async (input: {
  previousTokenHash: string;
  email: string;
  requestKeyHash: string;
  tokenHash: string;
  managementUrl: string;
  expiresAt: string;
}): Promise<void> => {
  const email = input.email.trim().toLowerCase();
  const tokenId = randomUUID();
  const outboxId = randomUUID();
  const requestId = randomUUID();
  await getAgentSql()`
    WITH rate AS (
      SELECT COUNT(*)::int AS attempts
      FROM agent_external_authorization_link_requests
      WHERE request_key_hash = ${input.requestKeyHash}
        AND created_at >= NOW() - INTERVAL '15 minutes'
    ),
    target AS (
      SELECT
        mandate.workspace_id,
        mandate.agency_id,
        mandate.id AS mandate_id,
        mandate.athlete_identity_id,
        mandate.permissions,
        challenge.recipient_email
      FROM agent_external_authorization_tokens previous_token
      JOIN agent_representation_mandates mandate
        ON mandate.workspace_id = previous_token.workspace_id
        AND mandate.agency_id = previous_token.agency_id
        AND mandate.id = previous_token.mandate_id
      JOIN LATERAL (
        SELECT recipient_email
        FROM agent_external_consent_challenges
        WHERE workspace_id = mandate.workspace_id
          AND agency_id = mandate.agency_id
          AND mandate_id = mandate.id
          AND lower(recipient_email) = ${email}
        ORDER BY created_at DESC
        LIMIT 1
      ) challenge ON TRUE
      CROSS JOIN rate
      WHERE previous_token.token_hash = ${input.previousTokenHash}
        AND mandate.status IN ('requested', 'active', 'suspended')
        AND rate.attempts < 3
    ),
    attempt AS (
      INSERT INTO agent_external_authorization_link_requests (
        id, mandate_id, request_key_hash
      )
      SELECT ${requestId}::uuid, mandate_id, ${input.requestKeyHash}
      FROM target
      RETURNING id
    ),
    revoked AS (
      UPDATE agent_external_authorization_tokens token
      SET status = 'revoked', revoked_at = NOW()
      FROM target, attempt
      WHERE token.workspace_id = target.workspace_id
        AND token.mandate_id = target.mandate_id
        AND token.status = 'active'
      RETURNING token.id
    ),
    inserted_token AS (
      INSERT INTO agent_external_authorization_tokens (
        id, workspace_id, agency_id, mandate_id, athlete_identity_id,
        recipient_email, token_hash, expires_at
      )
      SELECT
        ${tokenId}::uuid,
        workspace_id,
        agency_id,
        mandate_id,
        athlete_identity_id,
        recipient_email,
        ${input.tokenHash},
        ${input.expiresAt}::timestamptz
      FROM target, attempt
      RETURNING *
    )
    INSERT INTO agent_external_authorization_outbox (
      id, workspace_id, agency_id, mandate_id, authorization_token_id,
      recipient_email, recipient_kind, message_kind, management_url,
      permissions, valid_until, idempotency_key
    )
    SELECT
      ${outboxId}::uuid,
      workspace_id,
      agency_id,
      mandate_id,
      id,
      recipient_email,
      'athlete',
      'management_link',
      ${input.managementUrl},
      permissions,
      expires_at,
      ${`external-management-link:${tokenId}`}
    FROM inserted_token
  `;
};

export const withdrawExternalAuthorization = async (
  tokenHash: string,
  remainingPermissions: AgentMandatePermission[],
  replacement?: {
    tokenHash: string;
    managementUrl: string;
    expiresAt: string;
  },
): Promise<{
  agencyName: string;
  removedPermissions: AgentMandatePermission[];
  remainingPermissions: AgentMandatePermission[];
  fullyRevoked: boolean;
}> => {
  const permissions = [...new Set(remainingPermissions)];
  if (
    permissions.some((permission) => !agentMandatePermissions.includes(permission))
    || !hasValidAgentPermissionDependencies(permissions)
  ) {
    throw new Error("Invalid external authorization update");
  }
  const eventId = randomUUID();
  const athleteOutboxId = randomUUID();
  const agencyOutboxId = randomUUID();
  const replacementTokenId = randomUUID();
  const replacementOutboxId = randomUUID();
  const rows = await getAgentSql()`
    WITH token AS (
      SELECT authorization_token.*
      FROM agent_external_authorization_tokens authorization_token
      JOIN agent_representation_mandates mandate
        ON mandate.workspace_id = authorization_token.workspace_id
        AND mandate.agency_id = authorization_token.agency_id
        AND mandate.id = authorization_token.mandate_id
      WHERE authorization_token.token_hash = ${tokenHash}
        AND authorization_token.status = 'active'
        AND authorization_token.expires_at >= NOW()
        AND mandate.status IN ('requested', 'active', 'suspended')
        AND ${permissions} <@ mandate.permissions
      FOR UPDATE OF authorization_token, mandate
    ),
    target AS (
      SELECT
        mandate.*,
        token.recipient_email,
        agency.display_name AS agency_name,
        agency.contact_email AS agency_contact_email,
        ARRAY(
          SELECT permission
          FROM unnest(mandate.permissions) permission
          WHERE NOT (permission = ANY(${permissions}))
        ) AS removed_permissions
      FROM token
      JOIN agent_representation_mandates mandate
        ON mandate.id = token.mandate_id
      JOIN agent_agencies agency
        ON agency.workspace_id = token.workspace_id
        AND agency.id = token.agency_id
      WHERE cardinality(ARRAY(
        SELECT permission
        FROM unnest(mandate.permissions) permission
        WHERE NOT (permission = ANY(${permissions}))
      )) > 0
    ),
    updated AS (
      UPDATE agent_representation_mandates mandate
      SET
        permissions = ${permissions},
        status = CASE WHEN cardinality(${permissions}::text[]) = 0 THEN 'revoked' ELSE mandate.status END,
        revoked_at = CASE WHEN cardinality(${permissions}::text[]) = 0 THEN NOW() ELSE mandate.revoked_at END,
        updated_at = NOW()
      FROM target
      WHERE mandate.id = target.id
      RETURNING mandate.*
    ),
    used AS (
      UPDATE agent_external_authorization_tokens authorization_token
      SET status = 'used', used_at = NOW()
      FROM token, target
      WHERE authorization_token.id = token.id
      RETURNING authorization_token.id
    ),
    revoked_tokens AS (
      UPDATE agent_external_authorization_tokens authorization_token
      SET status = 'revoked', revoked_at = NOW()
      FROM target, token
      WHERE authorization_token.workspace_id = target.workspace_id
        AND authorization_token.mandate_id = target.id
        AND authorization_token.status = 'active'
        AND authorization_token.id <> token.id
      RETURNING authorization_token.id
    ),
    revoked_shares AS (
      UPDATE agent_recruitment_dossier_shares share
      SET status = 'revoked', revoked_at = NOW()
      FROM target
      JOIN agent_recruitment_dossier_versions version
        ON version.workspace_id = target.workspace_id
        AND version.agency_id = target.agency_id
      WHERE share.workspace_id = target.workspace_id
        AND share.agency_id = target.agency_id
        AND share.version_id = version.id
        AND share.status = 'active'
        AND version.snapshot -> 'items' @> jsonb_build_array(
          jsonb_build_object('athleteIdentityId', target.athlete_identity_id::text)
        )
      RETURNING
        share.id,
        share.workspace_id,
        share.agency_id,
        share.dossier_id
    ),
    revoked_share_events AS (
      INSERT INTO agent_recruitment_dossier_events (
        id, workspace_id, agency_id, dossier_id, event_type, actor_type, metadata
      )
      SELECT
        gen_random_uuid(),
        revoked_shares.workspace_id,
        revoked_shares.agency_id,
        revoked_shares.dossier_id,
        'revoked',
        'system',
        jsonb_build_object(
          'reason', 'external_authorization_withdrawn',
          'mandateId', target.id
        )
      FROM revoked_shares
      CROSS JOIN target
      RETURNING id
    ),
    event AS (
      INSERT INTO agent_mandate_events (
        id, workspace_id, agency_id, mandate_id, event_type, actor_type, payload
      )
      SELECT
        ${eventId}::uuid,
        updated.workspace_id,
        updated.agency_id,
        updated.id,
        CASE WHEN cardinality(${permissions}::text[]) = 0 THEN 'revoked' ELSE 'permissions_changed' END,
        CASE WHEN target.minor_status = 'adult' THEN 'athlete' ELSE 'guardian' END,
        jsonb_build_object(
          'removedPermissions', target.removed_permissions,
          'remainingPermissions', ${permissions}::text[],
          'method', 'external_management_link',
          'legalContractUnaffected', TRUE,
          'sharedLinksRechecked', TRUE
        )
      FROM updated
      JOIN target ON target.id = updated.id
      RETURNING mandate_id
    ),
    athlete_email AS (
      INSERT INTO agent_external_authorization_outbox (
        id, workspace_id, agency_id, mandate_id, recipient_email, recipient_kind,
        message_kind, permissions, removed_permissions, idempotency_key
      )
      SELECT
        ${athleteOutboxId}::uuid,
        updated.workspace_id,
        updated.agency_id,
        updated.id,
        target.recipient_email,
        'athlete',
        'permissions_withdrawn',
        ${permissions},
        target.removed_permissions,
        ${`external-withdrawal-athlete:${eventId}`}
      FROM updated
      JOIN target ON target.id = updated.id
      RETURNING id
    ),
    agency_email AS (
      INSERT INTO agent_external_authorization_outbox (
        id, workspace_id, agency_id, mandate_id, recipient_email, recipient_kind,
        message_kind, permissions, removed_permissions, idempotency_key
      )
      SELECT
        ${agencyOutboxId}::uuid,
        updated.workspace_id,
        updated.agency_id,
        updated.id,
        target.agency_contact_email,
        'agency',
        'agency_permissions_withdrawn',
        ${permissions},
        target.removed_permissions,
        ${`external-withdrawal-agency:${eventId}`}
      FROM updated
      JOIN target ON target.id = updated.id
      RETURNING id
    ),
    replacement_token AS (
      INSERT INTO agent_external_authorization_tokens (
        id, workspace_id, agency_id, mandate_id, athlete_identity_id,
        recipient_email, token_hash, expires_at
      )
      SELECT
        ${replacementTokenId}::uuid,
        updated.workspace_id,
        updated.agency_id,
        updated.id,
        updated.athlete_identity_id,
        target.recipient_email,
        ${replacement?.tokenHash ?? ""},
        ${replacement?.expiresAt ?? new Date(0).toISOString()}::timestamptz
      FROM updated
      JOIN target ON target.id = updated.id
      WHERE cardinality(${permissions}::text[]) > 0
        AND ${Boolean(replacement)}
      RETURNING *
    ),
    replacement_email AS (
      INSERT INTO agent_external_authorization_outbox (
        id, workspace_id, agency_id, mandate_id, authorization_token_id,
        recipient_email, recipient_kind, message_kind, management_url,
        permissions, valid_until, idempotency_key
      )
      SELECT
        ${replacementOutboxId}::uuid,
        workspace_id,
        agency_id,
        mandate_id,
        id,
        recipient_email,
        'athlete',
        'management_link',
        ${replacement?.managementUrl ?? ""},
        ${permissions},
        expires_at,
        ${`external-management-link:${replacementTokenId}`}
      FROM replacement_token
      RETURNING id
    ),
    notifications AS (
      INSERT INTO agent_mandate_notifications (
        id, workspace_id, agency_id, mandate_id, recipient_clerk_user_id,
        type, title, body, action_href
      )
      SELECT
        gen_random_uuid(),
        updated.workspace_id,
        updated.agency_id,
        updated.id,
        membership.clerk_user_id,
        ${`external_permissions_withdrawn_${eventId}`},
        'Autorisations retirées',
        CASE
          WHEN cardinality(${permissions}::text[]) = 0
            THEN 'L’athlète externe a retiré toutes ses autorisations numériques.'
          ELSE 'L’athlète externe a réduit ses autorisations numériques.'
        END,
        '/agent/mandates'
      FROM updated
      JOIN agent_agency_memberships membership
        ON membership.workspace_id = updated.workspace_id
        AND membership.agency_id = updated.agency_id
        AND membership.status = 'active'
    )
    SELECT
      target.agency_name,
      target.removed_permissions,
      updated.permissions,
      updated.status = 'revoked' AS fully_revoked
    FROM target
    JOIN updated ON updated.id = target.id
    CROSS JOIN used
    CROSS JOIN event
    CROSS JOIN athlete_email
    CROSS JOIN agency_email
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("External authorization update conflict");
  return {
    agencyName: asString(row.agency_name),
    removedPermissions: asStringArray(row.removed_permissions) as AgentMandatePermission[],
    remainingPermissions: asStringArray(row.permissions) as AgentMandatePermission[],
    fullyRevoked: Boolean(row.fully_revoked),
  };
};
