import { sendTransactionalEmail } from "@/lib/transactional-email/service";
import { buildAgentPermissionExtensionEmail } from "@/lib/transactional-email/templates/agent-permission-extension";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "./domain";
import { getAgentSql } from "./postgres";

const asPermissions = (value: unknown): AgentMandatePermission[] =>
  Array.isArray(value)
    ? value.map(String).filter((permission): permission is AgentMandatePermission =>
      agentMandatePermissions.includes(permission as AgentMandatePermission))
    : [];

const deliveryErrorCode = (error: unknown): string => {
  if (!(error instanceof Error)) return "delivery_failed";
  if (/^transactional_email_http_\d{3}$/.test(error.message)) return error.message;
  if (
    error.message === "Transactional email provider is not configured"
    || error.message === "Brevo API key is not configured"
    || error.message === "Transactional email idempotency key is invalid"
    || /^Transactional email [a-z-]+ (?:is invalid|is required)$/.test(error.message)
  ) return error.message;
  return "delivery_failed";
};

export const processPermissionExtensionDeliveries = async (
  options: { batchSize?: number } = {},
  dependencies: { sendEmail?: typeof sendTransactionalEmail } = {},
): Promise<{ claimed: number; sent: number; failed: number }> => {
  const batchSize = options.batchSize ?? 20;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 20) {
    throw new Error("Permission extension delivery batch size is invalid");
  }
  const rows = await getAgentSql()`
    WITH claimed AS (
      UPDATE agent_mandate_permission_request_outbox outbox
      SET attempts = attempts + 1, processing_started_at = NOW(), last_error = NULL
      WHERE outbox.id IN (
        SELECT candidate.id
        FROM agent_mandate_permission_request_outbox candidate
        JOIN agent_mandate_permission_requests request
          ON request.id = candidate.request_id
          AND request.status = 'pending'
          AND request.expires_at > NOW()
        JOIN agent_mandate_permission_request_tokens token
          ON token.id = candidate.token_id
          AND token.status = 'active'
          AND token.expires_at > NOW()
        JOIN agent_representation_mandates mandate
          ON mandate.workspace_id = candidate.workspace_id
          AND mandate.agency_id = candidate.agency_id
          AND mandate.id = candidate.mandate_id
          AND mandate.status = 'active'
        WHERE candidate.status IN ('pending', 'failed')
          AND candidate.attempts < 5
          AND (candidate.next_attempt_at IS NULL OR candidate.next_attempt_at <= NOW())
          AND (
            candidate.processing_started_at IS NULL
            OR candidate.processing_started_at < NOW() - INTERVAL '10 minutes'
          )
        ORDER BY candidate.created_at
        LIMIT ${batchSize}
        FOR UPDATE OF candidate SKIP LOCKED
      )
      RETURNING *
    )
    SELECT
      claimed.*,
      request.message,
      request.expires_at,
      agency.display_name AS agency_name,
      agency.contact_email AS agency_contact_email,
      identity.display_name AS athlete_name,
      mandate.minor_status,
      ARRAY_AGG(item.permission ORDER BY item.permission) AS requested_permissions
    FROM claimed
    JOIN agent_mandate_permission_requests request ON request.id = claimed.request_id
    JOIN agent_mandate_permission_request_items item
      ON item.request_id = request.id
      AND item.decision = 'pending'
    JOIN agent_agencies agency
      ON agency.workspace_id = claimed.workspace_id
      AND agency.id = claimed.agency_id
    JOIN agent_representation_mandates mandate
      ON mandate.workspace_id = claimed.workspace_id
      AND mandate.agency_id = claimed.agency_id
      AND mandate.id = claimed.mandate_id
    JOIN athlete_identities identity
      ON identity.workspace_id = mandate.workspace_id
      AND identity.id = mandate.athlete_identity_id
    GROUP BY claimed.id, claimed.workspace_id, claimed.agency_id, claimed.mandate_id,
      claimed.request_id, claimed.token_id, claimed.recipient_email, claimed.request_url,
      claimed.status, claimed.attempts, claimed.last_error, claimed.next_attempt_at,
      claimed.processing_started_at, claimed.sent_at, claimed.idempotency_key,
      claimed.created_at, request.id, agency.id, identity.id, mandate.id
  `;
  const result = { claimed: rows.length, sent: 0, failed: 0 };
  const sendEmail = dependencies.sendEmail ?? sendTransactionalEmail;
  for (const row of rows) {
    try {
      await sendEmail(buildAgentPermissionExtensionEmail({
        recipientEmail: String(row.recipient_email),
        athleteName: String(row.athlete_name),
        agencyName: String(row.agency_name),
        agencyContactEmail: String(row.agency_contact_email),
        requestedPermissions: asPermissions(row.requested_permissions),
        message: String(row.message ?? ""),
        requestUrl: String(row.request_url),
        expiresAt: new Date(String(row.expires_at)).toISOString(),
        minorStatus: String(row.minor_status) as "adult" | "minor" | "unknown",
        idempotencyKey: String(row.id),
      }));
      const sent = await getAgentSql()`
        UPDATE agent_mandate_permission_request_outbox
        SET status = 'sent', sent_at = NOW(), processing_started_at = NULL
        WHERE id = ${String(row.id)}::uuid
          AND status IN ('pending', 'failed')
        RETURNING id
      `;
      if (sent[0]) result.sent += 1;
    } catch (error) {
      const attempt = Number(row.attempts);
      const failed = await getAgentSql()`
        UPDATE agent_mandate_permission_request_outbox
        SET status = 'failed',
          last_error = ${deliveryErrorCode(error)},
          next_attempt_at = NOW() + (${Math.min(60, 2 ** attempt)}::text || ' minutes')::interval,
          processing_started_at = NULL
        WHERE id = ${String(row.id)}::uuid
          AND status IN ('pending', 'failed')
        RETURNING id
      `;
      if (failed[0]) result.failed += 1;
    }
  }
  return result;
};
