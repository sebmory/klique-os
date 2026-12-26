import { randomUUID } from "node:crypto";
import {
  agentMandatePermissions,
  assertAgentPermission,
  type AgentAccessContext,
  type AgentMandate,
  type AgentMandatePermission,
} from "./domain";
import { hasValidAgentPermissionDependencies } from "./permission-descriptions";
import { isAgentFixturesEnabled } from "./fixtures";
import { getAgentSql } from "./postgres";

export type AgentPermissionExtensionRequest = {
  id: string;
  mandateId: string;
  athleteName: string;
  currentPermissions: AgentMandatePermission[];
  requestedPermissions: AgentMandatePermission[];
  acceptedPermissions: AgentMandatePermission[];
  refusedPermissions: AgentMandatePermission[];
  message: string;
  status: "pending" | "accepted" | "partially_accepted" | "refused" | "expired" | "revoked";
  minorStatus: AgentMandate["minorStatus"];
  expiresAt: string;
  decidedAt: string | null;
  createdAt: string;
  deliveryStatus: "pending" | "sent" | "failed" | "cancelled";
};

export type PublicPermissionExtensionRequest = {
  requestId: string;
  athleteName: string;
  agencyName: string;
  agencyLegalName: string;
  agencyContactEmail: string;
  agencyPhone: string;
  agencyWebsite: string;
  agencyLogoUrl: string | null;
  currentPermissions: AgentMandatePermission[];
  requestedPermissions: AgentMandatePermission[];
  message: string;
  minorStatus: AgentMandate["minorStatus"];
  expiresAt: string;
};

const asPermissions = (value: unknown): AgentMandatePermission[] =>
  Array.isArray(value)
    ? value.map(String).filter((permission): permission is AgentMandatePermission =>
      agentMandatePermissions.includes(permission as AgentMandatePermission))
    : [];

const uniquePermissions = (
  permissions: AgentMandatePermission[],
): AgentMandatePermission[] => agentMandatePermissions.filter((permission) =>
  permissions.includes(permission));

export const resolvePermissionExtensionDecision = (
  currentPermissions: AgentMandatePermission[],
  requestedPermissions: AgentMandatePermission[],
  decisions: Partial<Record<AgentMandatePermission, "accepted" | "refused">>,
): {
  status: AgentPermissionExtensionRequest["status"];
  acceptedPermissions: AgentMandatePermission[];
  refusedPermissions: AgentMandatePermission[];
  mergedPermissions: AgentMandatePermission[];
} => {
  const decisionEntries = requestedPermissions.map((permission) => ({
    permission,
    decision: decisions[permission],
  }));
  if (
    requestedPermissions.length === 0
    || decisionEntries.some((entry) =>
      entry.decision !== "accepted" && entry.decision !== "refused")
  ) {
    throw new Error("Invalid permission extension decision");
  }
  const acceptedPermissions = decisionEntries
    .filter((entry) => entry.decision === "accepted")
    .map((entry) => entry.permission);
  const refusedPermissions = decisionEntries
    .filter((entry) => entry.decision === "refused")
    .map((entry) => entry.permission);
  const mergedPermissions = uniquePermissions([
    ...currentPermissions,
    ...acceptedPermissions,
  ]);
  if (!hasValidAgentPermissionDependencies(mergedPermissions)) {
    throw new Error("Invalid permission extension decision");
  }
  return {
    status: acceptedPermissions.length === 0 ? "refused"
      : refusedPermissions.length === 0 ? "accepted"
        : "partially_accepted",
    acceptedPermissions,
    refusedPermissions,
    mergedPermissions,
  };
};

const toIso = (value: unknown): string => new Date(String(value)).toISOString();

export const listPermissionExtensionRequests = async (
  context: AgentAccessContext,
  mandateId?: string,
): Promise<AgentPermissionExtensionRequest[]> => {
  assertAgentPermission(context, "portfolio_read");
  if (isAgentFixturesEnabled()) return [];
  await getAgentSql()`
    WITH expired AS (
      UPDATE agent_mandate_permission_requests
      SET status = 'expired', decided_at = NOW(), updated_at = NOW()
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND status = 'pending'
        AND expires_at < NOW()
      RETURNING id
    ),
    expired_tokens AS (
      UPDATE agent_mandate_permission_request_tokens token
      SET status = 'expired'
      WHERE token.request_id IN (SELECT id FROM expired)
        AND token.status = 'active'
    )
    UPDATE agent_mandate_permission_request_outbox outbox
    SET status = 'cancelled', processing_started_at = NULL
    WHERE outbox.request_id IN (SELECT id FROM expired)
      AND outbox.status IN ('pending', 'failed')
  `;
  const rows = await getAgentSql()`
    SELECT
      request.id,
      request.mandate_id,
      identity.display_name AS athlete_name,
      mandate.permissions AS current_permissions,
      request.message,
      request.status,
      mandate.minor_status,
      request.expires_at,
      request.decided_at,
      request.created_at,
      outbox.status AS delivery_status,
      ARRAY_AGG(item.permission ORDER BY item.permission)
        FILTER (WHERE item.decision = 'pending') AS requested_permissions,
      ARRAY_AGG(item.permission ORDER BY item.permission)
        FILTER (WHERE item.decision = 'accepted') AS accepted_permissions,
      ARRAY_AGG(item.permission ORDER BY item.permission)
        FILTER (WHERE item.decision = 'refused') AS refused_permissions
    FROM agent_mandate_permission_requests request
    JOIN agent_representation_mandates mandate
      ON mandate.workspace_id = request.workspace_id
      AND mandate.agency_id = request.agency_id
      AND mandate.id = request.mandate_id
    JOIN athlete_identities identity
      ON identity.workspace_id = mandate.workspace_id
      AND identity.id = mandate.athlete_identity_id
    JOIN agent_mandate_permission_request_items item
      ON item.request_id = request.id
    JOIN agent_mandate_permission_request_outbox outbox
      ON outbox.request_id = request.id
    WHERE request.workspace_id = ${context.agency.workspaceId}
      AND request.agency_id = ${context.agency.id}::uuid
      AND (${mandateId ?? null}::uuid IS NULL OR request.mandate_id = ${mandateId ?? null}::uuid)
    GROUP BY request.id, identity.display_name, mandate.permissions, mandate.minor_status, outbox.status
    ORDER BY request.created_at DESC
  `;
  return rows.map((row) => ({
    id: String(row.id),
    mandateId: String(row.mandate_id),
    athleteName: String(row.athlete_name),
    currentPermissions: asPermissions(row.current_permissions),
    requestedPermissions: asPermissions(row.requested_permissions),
    acceptedPermissions: asPermissions(row.accepted_permissions),
    refusedPermissions: asPermissions(row.refused_permissions),
    message: String(row.message ?? ""),
    status: String(row.status) as AgentPermissionExtensionRequest["status"],
    minorStatus: String(row.minor_status) as AgentMandate["minorStatus"],
    expiresAt: toIso(row.expires_at),
    decidedAt: row.decided_at ? toIso(row.decided_at) : null,
    createdAt: toIso(row.created_at),
    deliveryStatus: String(row.delivery_status) as AgentPermissionExtensionRequest["deliveryStatus"],
  }));
};

export const createPermissionExtensionRequest = async (
  context: AgentAccessContext,
  actorClerkUserId: string,
  input: {
    mandateId: string;
    permissions: AgentMandatePermission[];
    message: string;
    tokenHash: string;
    requestUrl: string;
    expiresAt: string;
  },
): Promise<string> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const permissions = uniquePermissions(input.permissions);
  const message = input.message.trim();
  const expiresAt = new Date(input.expiresAt);
  if (
    !input.mandateId
    || permissions.length === 0
    || message.length > 2000
    || !input.tokenHash
    || !input.requestUrl.startsWith("http")
    || Number.isNaN(expiresAt.getTime())
    || expiresAt.getTime() <= Date.now()
  ) {
    throw new Error("Invalid permission extension request");
  }
  const requestId = randomUUID();
  const tokenId = randomUUID();
  const outboxId = randomUUID();
  const eventId = randomUUID();
  const itemRows = permissions.map((permission) => ({ permission }));
  const rows = await getAgentSql()`
    WITH eligible AS (
      SELECT
        mandate.*,
        identity.display_name AS athlete_name,
        consent.signer_email AS recipient_email,
        ARRAY(
          SELECT permission
          FROM unnest(${permissions}::text[]) permission
          WHERE NOT (permission = ANY(mandate.permissions))
        ) AS missing_permissions
      FROM agent_representation_mandates mandate
      JOIN athlete_identities identity
        ON identity.workspace_id = mandate.workspace_id
        AND identity.id = mandate.athlete_identity_id
      JOIN agent_mandate_consents consent
        ON consent.workspace_id = mandate.workspace_id
        AND consent.mandate_id = mandate.id
        AND consent.version = mandate.current_consent_version
        AND consent.verification_status = 'verified'
        AND NULLIF(btrim(consent.signer_email), '') IS NOT NULL
      WHERE mandate.workspace_id = ${context.agency.workspaceId}
        AND mandate.agency_id = ${context.agency.id}::uuid
        AND mandate.id = ${input.mandateId}::uuid
        AND mandate.status = 'active'
        AND (
          mandate.minor_status <> 'minor'
          OR EXISTS (
            SELECT 1
            FROM agent_guardian_verifications guardian
            WHERE guardian.workspace_id = mandate.workspace_id
              AND guardian.agency_id = mandate.agency_id
              AND guardian.mandate_id = mandate.id
              AND guardian.verification_status = 'verified'
          )
        )
      FOR UPDATE OF mandate
    ),
    inserted_request AS (
      INSERT INTO agent_mandate_permission_requests (
        id, workspace_id, agency_id, mandate_id, recipient_email, message,
        requested_by_clerk_user_id, expires_at
      )
      SELECT
        ${requestId}::uuid, workspace_id, agency_id, id, recipient_email,
        ${message}, ${actorClerkUserId}, ${expiresAt.toISOString()}::timestamptz
      FROM eligible
      WHERE cardinality(missing_permissions) = cardinality(${permissions}::text[])
      RETURNING *
    ),
    inserted_items AS (
      INSERT INTO agent_mandate_permission_request_items (request_id, permission)
      SELECT inserted_request.id, item.permission
      FROM inserted_request
      CROSS JOIN jsonb_to_recordset(${JSON.stringify(itemRows)}::jsonb)
        AS item(permission text)
      RETURNING request_id
    ),
    inserted_token AS (
      INSERT INTO agent_mandate_permission_request_tokens (
        id, request_id, token_hash, expires_at
      )
      SELECT
        ${tokenId}::uuid, inserted_request.id, ${input.tokenHash},
        inserted_request.expires_at
      FROM inserted_request
      RETURNING *
    ),
    queued AS (
      INSERT INTO agent_mandate_permission_request_outbox (
        id, workspace_id, agency_id, mandate_id, request_id, token_id,
        recipient_email, request_url, idempotency_key
      )
      SELECT
        ${outboxId}::uuid, request.workspace_id, request.agency_id,
        request.mandate_id, request.id, inserted_token.id,
        request.recipient_email, ${input.requestUrl},
        ${`permission-extension:${requestId}`}
      FROM inserted_request request
      JOIN inserted_token ON inserted_token.request_id = request.id
      RETURNING request_id
    )
    INSERT INTO agent_mandate_events (
      id, workspace_id, agency_id, mandate_id, event_type, actor_type,
      actor_clerk_user_id, payload
    )
    SELECT
      ${eventId}::uuid, request.workspace_id, request.agency_id,
      request.mandate_id, 'consent_requested', 'agency',
      ${actorClerkUserId},
      jsonb_build_object(
        'kind', 'permission_extension',
        'requestId', request.id,
        'permissions', ${permissions}::text[],
        'messageProvided', ${Boolean(message)}::boolean
      )
    FROM inserted_request request
    JOIN queued ON queued.request_id = request.id
    RETURNING mandate_id
  `;
  if (!rows[0]) {
    throw new Error("Permission extension unavailable");
  }
  return requestId;
};

export const getPublicPermissionExtensionRequest = async (
  tokenHash: string,
): Promise<PublicPermissionExtensionRequest | null> => {
  const rows = await getAgentSql()`
    SELECT
      request.id,
      identity.display_name AS athlete_name,
      agency.display_name AS agency_name,
      agency.legal_name AS agency_legal_name,
      agency.contact_email AS agency_contact_email,
      agency.phone AS agency_phone,
      agency.website AS agency_website,
      agency.logo_url AS agency_logo_url,
      mandate.permissions AS current_permissions,
      mandate.minor_status,
      request.message,
      request.expires_at,
      ARRAY_AGG(item.permission ORDER BY item.permission) AS requested_permissions
    FROM agent_mandate_permission_request_tokens token
    JOIN agent_mandate_permission_requests request
      ON request.id = token.request_id
    JOIN agent_mandate_permission_request_items item
      ON item.request_id = request.id
      AND item.decision = 'pending'
    JOIN agent_representation_mandates mandate
      ON mandate.workspace_id = request.workspace_id
      AND mandate.agency_id = request.agency_id
      AND mandate.id = request.mandate_id
      AND mandate.status = 'active'
    JOIN athlete_identities identity
      ON identity.workspace_id = mandate.workspace_id
      AND identity.id = mandate.athlete_identity_id
    JOIN agent_agencies agency
      ON agency.workspace_id = mandate.workspace_id
      AND agency.id = mandate.agency_id
      AND agency.status = 'active'
    WHERE token.token_hash = ${tokenHash}
      AND token.status = 'active'
      AND token.expires_at >= NOW()
      AND request.status = 'pending'
      AND request.expires_at >= NOW()
    GROUP BY request.id, identity.display_name, agency.id, mandate.id
    LIMIT 1
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    requestId: String(row.id),
    athleteName: String(row.athlete_name),
    agencyName: String(row.agency_name),
    agencyLegalName: String(row.agency_legal_name),
    agencyContactEmail: String(row.agency_contact_email),
    agencyPhone: String(row.agency_phone ?? ""),
    agencyWebsite: String(row.agency_website ?? ""),
    agencyLogoUrl: row.agency_logo_url ? String(row.agency_logo_url) : null,
    currentPermissions: asPermissions(row.current_permissions),
    requestedPermissions: asPermissions(row.requested_permissions),
    message: String(row.message ?? ""),
    minorStatus: String(row.minor_status) as AgentMandate["minorStatus"],
    expiresAt: toIso(row.expires_at),
  };
};

export const decidePermissionExtensionRequest = async (
  tokenHash: string,
  input: {
    signerName: string;
    decisions: Partial<Record<AgentMandatePermission, "accepted" | "refused">>;
  },
): Promise<{
  status: AgentPermissionExtensionRequest["status"];
  acceptedPermissions: AgentMandatePermission[];
  refusedPermissions: AgentMandatePermission[];
}> => {
  const summary = await getPublicPermissionExtensionRequest(tokenHash);
  const signerName = input.signerName.trim();
  if (!summary || !signerName) throw new Error("Permission extension conflict");
  const decisionEntries = summary.requestedPermissions.map((permission) => ({
    permission,
    decision: input.decisions[permission],
  }));
  const {
    acceptedPermissions,
    refusedPermissions,
    mergedPermissions,
    status,
  } = resolvePermissionExtensionDecision(
    summary.currentPermissions,
    summary.requestedPermissions,
    input.decisions,
  );
  const consentId = randomUUID();
  const eventId = randomUUID();
  const notificationType = `permission_extension_decided_${summary.requestId}`;
  const rows = await getAgentSql()`
    WITH target AS (
      SELECT request.*, mandate.permissions, mandate.sport_scope,
        mandate.territory_scope, mandate.current_consent_version,
        mandate.minor_status, token.id AS token_id
      FROM agent_mandate_permission_requests request
      JOIN agent_mandate_permission_request_tokens token
        ON token.request_id = request.id
      JOIN agent_representation_mandates mandate
        ON mandate.workspace_id = request.workspace_id
        AND mandate.agency_id = request.agency_id
        AND mandate.id = request.mandate_id
      WHERE request.id = ${summary.requestId}::uuid
        AND request.status = 'pending'
        AND request.expires_at >= NOW()
        AND token.token_hash = ${tokenHash}
        AND token.status = 'active'
        AND token.expires_at >= NOW()
        AND mandate.status = 'active'
        AND mandate.permissions = ${summary.currentPermissions}
        AND (
          mandate.minor_status <> 'minor'
          OR EXISTS (
            SELECT 1
            FROM agent_guardian_verifications guardian
            WHERE guardian.workspace_id = mandate.workspace_id
              AND guardian.agency_id = mandate.agency_id
              AND guardian.mandate_id = mandate.id
              AND guardian.verification_status = 'verified'
          )
        )
      FOR UPDATE OF request, token, mandate
    ),
    decided_items AS (
      UPDATE agent_mandate_permission_request_items item
      SET
        decision = decision.decision,
        decided_at = NOW()
      FROM target,
        jsonb_to_recordset(${JSON.stringify(decisionEntries)}::jsonb)
          AS decision(permission text, decision text)
      WHERE item.request_id = target.id
        AND item.permission = decision.permission
        AND item.decision = 'pending'
      RETURNING item.request_id
    ),
    consent AS (
      INSERT INTO agent_mandate_consents (
        id, workspace_id, agency_id, mandate_id, version, signer_type,
        signer_email, signer_name, permissions, sport_scope, territory_scope,
        statement_version, statement_snapshot, verification_status,
        verification_method, accepted_at, verified_at
      )
      SELECT
        ${consentId}::uuid, target.workspace_id, target.agency_id,
        target.mandate_id, target.current_consent_version + 1,
        CASE WHEN target.minor_status = 'adult' THEN 'athlete' ELSE 'legal_representative' END,
        target.recipient_email, ${signerName}, ${mergedPermissions},
        target.sport_scope, target.territory_scope,
        'agent-mandate-permission-extension-v1',
        'J’accepte individuellement les nouvelles autorisations sélectionnées. Les autorisations déjà accordées restent inchangées.',
        'verified', 'verified_email_link', NOW(), NOW()
      FROM target
      WHERE cardinality(${acceptedPermissions}::text[]) > 0
      RETURNING *
    ),
    updated_mandate AS (
      UPDATE agent_representation_mandates mandate
      SET
        permissions = consent.permissions,
        current_consent_version = consent.version,
        updated_at = NOW()
      FROM consent
      WHERE mandate.id = consent.mandate_id
      RETURNING mandate.id
    ),
    updated_request AS (
      UPDATE agent_mandate_permission_requests request
      SET status = ${status}, decided_at = NOW(), updated_at = NOW()
      FROM target
      WHERE request.id = target.id
        AND (
          SELECT COUNT(*) FROM decided_items
        ) = cardinality(${decisionEntries.map((entry) => entry.permission)}::text[])
      RETURNING request.*
    ),
    used_token AS (
      UPDATE agent_mandate_permission_request_tokens token
      SET status = 'used', used_at = NOW()
      FROM target, updated_request
      WHERE token.id = target.token_id
      RETURNING token.id
    ),
    notification AS (
      INSERT INTO agent_mandate_notifications (
        id, workspace_id, agency_id, mandate_id, recipient_clerk_user_id,
        type, title, body, action_href
      )
      SELECT
        gen_random_uuid(), request.workspace_id, request.agency_id,
        request.mandate_id, membership.clerk_user_id,
        ${notificationType},
        'Demande d’autorisations traitée',
        ${status === "refused"
          ? "Les nouvelles autorisations ont été refusées. Les droits existants restent actifs."
          : status === "partially_accepted"
            ? "Certaines nouvelles autorisations ont été acceptées. Les droits ont été recalculés."
            : "Les nouvelles autorisations ont été acceptées. Les droits ont été recalculés."},
        '/agent/mandates'
      FROM updated_request request
      JOIN agent_agency_memberships membership
        ON membership.workspace_id = request.workspace_id
        AND membership.agency_id = request.agency_id
        AND membership.status = 'active'
    )
    INSERT INTO agent_mandate_events (
      id, workspace_id, agency_id, mandate_id, event_type, actor_type, payload
    )
    SELECT
      ${eventId}::uuid, request.workspace_id, request.agency_id,
      request.mandate_id,
      CASE WHEN cardinality(${acceptedPermissions}::text[]) > 0
        THEN 'permissions_changed'
        ELSE 'refused'
      END,
      CASE WHEN target.minor_status = 'adult' THEN 'athlete' ELSE 'guardian' END,
      jsonb_build_object(
        'kind', 'permission_extension',
        'requestId', request.id,
        'acceptedPermissions', ${acceptedPermissions}::text[],
        'refusedPermissions', ${refusedPermissions}::text[],
        'existingPermissionsPreserved', TRUE
      )
    FROM updated_request request
    JOIN target ON target.id = request.id
    CROSS JOIN used_token
    RETURNING mandate_id
  `;
  if (!rows[0]) throw new Error("Permission extension conflict");
  return { status, acceptedPermissions, refusedPermissions };
};
