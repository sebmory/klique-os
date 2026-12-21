import { getAgentSql } from "./postgres";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "./domain";
import { sendTransactionalEmail } from "@/lib/transactional-email/service";
import { buildAgentExternalConsentEmail } from "@/lib/transactional-email/templates/agent-external-consent";

const getSql = getAgentSql;

export type ExternalConsentDeliveryStatus = {
  status: "pending" | "sent" | "failed" | "cancelled";
  attempts: number;
  createdAt: string;
  sentAt: string | null;
  lastError: string | null;
};

export const getExternalConsentDeliveryStatus = async (
  workspaceId: string,
  agencyId: string,
  mandateId: string,
): Promise<ExternalConsentDeliveryStatus | null> => {
  const rows = await getSql()`
    SELECT status, attempts, created_at, sent_at, last_error
    FROM agent_external_consent_outbox
    WHERE workspace_id = ${workspaceId}
      AND agency_id = ${agencyId}::uuid
      AND mandate_id = ${mandateId}::uuid
    ORDER BY created_at DESC
    LIMIT 1
  `;
  if (!rows[0]) return null;
  return {
    status: String(rows[0].status) as ExternalConsentDeliveryStatus["status"],
    attempts: Number(rows[0].attempts),
    createdAt: new Date(String(rows[0].created_at)).toISOString(),
    sentAt: rows[0].sent_at ? new Date(String(rows[0].sent_at)).toISOString() : null,
    lastError: rows[0].last_error ? String(rows[0].last_error) : null,
  };
};

type ExternalConsentDeliveryDependencies = {
  sendEmail?: typeof sendTransactionalEmail;
};

type ExternalConsentDeliveryOptions = {
  batchSize?: number;
};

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

const asPermissionArray = (value: unknown): AgentMandatePermission[] =>
  Array.isArray(value)
    ? value
      .map(String)
      .filter((permission): permission is AgentMandatePermission =>
        agentMandatePermissions.includes(permission as AgentMandatePermission))
    : [];

export const processExternalConsentDeliveries = async (
  options: ExternalConsentDeliveryOptions = {},
  dependencies: ExternalConsentDeliveryDependencies = {},
): Promise<{
  claimed: number;
  sent: number;
  failed: number;
}> => {
  const batchSize = options.batchSize ?? 20;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 20) {
    throw new Error("External consent delivery batch size is invalid");
  }
  const sendEmail = dependencies.sendEmail ?? sendTransactionalEmail;
  const rows = await getSql()`
    WITH claimed AS (
      UPDATE agent_external_consent_outbox outbox
      SET
        attempts = attempts + 1,
        processing_started_at = NOW(),
        last_error = NULL
      WHERE outbox.id IN (
        SELECT candidate.id
        FROM agent_external_consent_outbox candidate
        JOIN agent_external_consent_challenges challenge
          ON challenge.id = candidate.challenge_id
          AND challenge.status = 'pending'
          AND challenge.expires_at > NOW()
        JOIN agent_agencies agency
          ON agency.workspace_id = candidate.workspace_id
          AND agency.id = candidate.agency_id
          AND agency.status = 'active'
        JOIN agent_representation_mandates mandate
          ON mandate.workspace_id = candidate.workspace_id
          AND mandate.agency_id = candidate.agency_id
          AND mandate.id = candidate.mandate_id
          AND mandate.status = 'requested'
        JOIN athlete_identities identity
          ON identity.workspace_id = mandate.workspace_id
          AND identity.id = mandate.athlete_identity_id
          AND identity.identity_kind = 'external'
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
      RETURNING
        outbox.id,
        outbox.workspace_id,
        outbox.agency_id,
        outbox.mandate_id,
        outbox.challenge_id,
        outbox.recipient_email,
        outbox.consent_url,
        outbox.attempts
    )
    SELECT
      claimed.*,
      agency.display_name AS agency_name,
      agency.legal_name AS agency_legal_name,
      agency.contact_email AS agency_contact_email,
      identity.display_name AS athlete_name,
      mandate.sport_scope,
      mandate.territory_scope,
      mandate.permissions,
      mandate.minor_status,
      challenge.expires_at
    FROM claimed
    JOIN agent_agencies agency
      ON agency.workspace_id = claimed.workspace_id
      AND agency.id = claimed.agency_id
      AND agency.status = 'active'
    JOIN agent_representation_mandates mandate
      ON mandate.workspace_id = claimed.workspace_id
      AND mandate.agency_id = claimed.agency_id
      AND mandate.id = claimed.mandate_id
      AND mandate.status = 'requested'
    JOIN athlete_identities identity
      ON identity.workspace_id = mandate.workspace_id
      AND identity.id = mandate.athlete_identity_id
      AND identity.identity_kind = 'external'
    JOIN agent_external_consent_challenges challenge
      ON challenge.id = claimed.challenge_id
      AND challenge.status = 'pending'
      AND challenge.expires_at > NOW()
  `;
  const result = { claimed: rows.length, sent: 0, failed: 0 };
  for (const row of rows) {
    try {
      await sendEmail(buildAgentExternalConsentEmail({
        recipientEmail: String(row.recipient_email),
        agencyName: String(row.agency_name),
        agencyLegalName: String(row.agency_legal_name),
        agencyContactEmail: String(row.agency_contact_email),
        athleteName: String(row.athlete_name),
        sportScope: Array.isArray(row.sport_scope) ? row.sport_scope.map(String) : [],
        territoryScope: Array.isArray(row.territory_scope) ? row.territory_scope.map(String) : [],
        permissions: asPermissionArray(row.permissions),
        minorStatus: String(row.minor_status) as "adult" | "minor" | "unknown",
        consentUrl: String(row.consent_url),
        expiresAt: new Date(String(row.expires_at)).toISOString(),
        idempotencyKey: String(row.id),
        brandLogoUrl: process.env.KLIQUE_TRANSACTIONAL_EMAIL_LOGO_URL?.trim() || null,
      }));
      const sentRows = await getSql()`
        UPDATE agent_external_consent_outbox
        SET status = 'sent', sent_at = NOW(), processing_started_at = NULL
        WHERE id = ${String(row.id)}::uuid
          AND status IN ('pending', 'failed')
        RETURNING id
      `;
      if (sentRows[0]) result.sent += 1;
    } catch (error) {
      const attempt = Number(row.attempts);
      const failedRows = await getSql()`
        UPDATE agent_external_consent_outbox
        SET
          status = 'failed',
          last_error = ${deliveryErrorCode(error)},
          next_attempt_at = NOW() + (${Math.min(60, 2 ** attempt)}::text || ' minutes')::interval,
          processing_started_at = NULL
        WHERE id = ${String(row.id)}::uuid
          AND status IN ('pending', 'failed')
        RETURNING id
      `;
      if (failedRows[0]) result.failed += 1;
    }
  }
  return result;
};
