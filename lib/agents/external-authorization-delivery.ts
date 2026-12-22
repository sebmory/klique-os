import { sendTransactionalEmail } from "@/lib/transactional-email/service";
import {
  buildAgentExternalAuthorizationEmail,
  type AgentExternalAuthorizationMessageKind,
} from "@/lib/transactional-email/templates/agent-external-authorization";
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
    || /^Transactional email [a-z-]+ (?:is invalid|is required)$/.test(error.message)
  ) {
    return error.message;
  }
  return "delivery_failed";
};

export const processExternalAuthorizationDeliveries = async (
  options: { batchSize?: number } = {},
  dependencies: { sendEmail?: typeof sendTransactionalEmail } = {},
): Promise<{ claimed: number; sent: number; failed: number }> => {
  const batchSize = options.batchSize ?? 20;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 20) {
    throw new Error("External authorization delivery batch size is invalid");
  }
  const rows = await getAgentSql()`
    WITH claimed AS (
      UPDATE agent_external_authorization_outbox outbox
      SET
        attempts = attempts + 1,
        processing_started_at = NOW(),
        last_error = NULL
      WHERE outbox.id IN (
        SELECT candidate.id
        FROM agent_external_authorization_outbox candidate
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
      agency.display_name AS agency_name,
      agency.contact_email AS agency_contact_email,
      identity.display_name AS athlete_name,
      mandate.ends_on
    FROM claimed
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
  `;
  const result = { claimed: rows.length, sent: 0, failed: 0 };
  const sendEmail = dependencies.sendEmail ?? sendTransactionalEmail;
  for (const row of rows) {
    try {
      await sendEmail(buildAgentExternalAuthorizationEmail({
        recipientEmail: String(row.recipient_email),
        recipientKind: String(row.recipient_kind) as "athlete" | "agency",
        messageKind: String(row.message_kind) as AgentExternalAuthorizationMessageKind,
        athleteName: String(row.athlete_name),
        agencyName: String(row.agency_name),
        agencyContactEmail: String(row.agency_contact_email),
        permissions: asPermissions(row.permissions),
        removedPermissions: asPermissions(row.removed_permissions),
        managementUrl: row.management_url ? String(row.management_url) : null,
        validUntil: row.valid_until ? new Date(String(row.valid_until)).toISOString() : null,
        mandateEndsOn: row.ends_on ? String(row.ends_on) : null,
        idempotencyKey: String(row.id),
      }));
      const sent = await getAgentSql()`
        UPDATE agent_external_authorization_outbox
        SET status = 'sent', sent_at = NOW(), processing_started_at = NULL
        WHERE id = ${String(row.id)}::uuid
          AND status IN ('pending', 'failed')
        RETURNING id
      `;
      if (sent[0]) result.sent += 1;
    } catch (error) {
      const failed = await getAgentSql()`
        UPDATE agent_external_authorization_outbox
        SET
          status = 'failed',
          last_error = ${deliveryErrorCode(error)},
          next_attempt_at = NOW() + (${Math.min(60, 2 ** Number(row.attempts))}::text || ' minutes')::interval,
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
