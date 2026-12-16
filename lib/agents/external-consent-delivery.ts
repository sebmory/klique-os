import { neon } from "@neondatabase/serverless";

const getSql = () => {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
  return neon(databaseUrl);
};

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

export const processExternalConsentDeliveries = async (): Promise<{
  claimed: number;
  sent: number;
  failed: number;
}> => {
  const endpoint = process.env.KLIQUE_AGENT_CONSENT_DELIVERY_WEBHOOK_URL?.trim();
  const secret = process.env.KLIQUE_AGENT_CONSENT_DELIVERY_WEBHOOK_SECRET?.trim();
  if (!endpoint || !secret) throw new Error("External consent delivery is not configured");
  const rows = await getSql()`
    UPDATE agent_external_consent_outbox outbox
    SET
      attempts = attempts + 1,
      processing_started_at = NOW(),
      last_error = NULL
    WHERE outbox.id IN (
      SELECT id
      FROM agent_external_consent_outbox
      WHERE status IN ('pending', 'failed')
        AND attempts < 5
        AND (next_attempt_at IS NULL OR next_attempt_at <= NOW())
        AND (processing_started_at IS NULL OR processing_started_at < NOW() - INTERVAL '10 minutes')
      ORDER BY created_at
      LIMIT 20
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, recipient_email, consent_url, attempts
  `;
  const result = { claimed: rows.length, sent: 0, failed: 0 };
  for (const row of rows) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          authorization: `Bearer ${secret}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          template: "agent-external-consent",
          recipientEmail: String(row.recipient_email),
          consentUrl: String(row.consent_url),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`delivery_http_${response.status}`);
      await getSql()`
        UPDATE agent_external_consent_outbox
        SET status = 'sent', sent_at = NOW(), processing_started_at = NULL
        WHERE id = ${String(row.id)}::uuid
      `;
      result.sent += 1;
    } catch (error) {
      const attempt = Number(row.attempts);
      await getSql()`
        UPDATE agent_external_consent_outbox
        SET
          status = 'failed',
          last_error = ${error instanceof Error ? error.message.slice(0, 500) : "delivery_failed"},
          next_attempt_at = NOW() + (${Math.min(60, 2 ** attempt)}::text || ' minutes')::interval,
          processing_started_at = NULL
        WHERE id = ${String(row.id)}::uuid
      `;
      result.failed += 1;
    }
  }
  return result;
};
