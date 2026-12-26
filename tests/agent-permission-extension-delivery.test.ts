import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queries: [] as string[],
  values: [] as unknown[][],
  results: [] as Array<Array<Record<string, unknown>>>,
  sql: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    mocks.queries.push(Array.from(strings).join("?"));
    mocks.values.push(values);
    return mocks.results.shift() ?? [];
  }),
}));

vi.mock("@/lib/agents/postgres", () => ({
  getAgentSql: () => mocks.sql,
}));

import { processPermissionExtensionDeliveries } from "@/lib/agents/permission-extension-delivery";

const outboxId = "11111111-1111-4111-8111-111111111111";

const claimedRow = {
  id: outboxId,
  workspace_id: "klique-os",
  agency_id: "22222222-2222-4222-8222-222222222222",
  mandate_id: "33333333-3333-4333-8333-333333333333",
  request_id: "44444444-4444-4444-8444-444444444444",
  token_id: "55555555-5555-4555-8555-555555555555",
  recipient_email: "athlete@example.test",
  request_url: "https://app.klique.ch/agent/permission-request?token=private",
  status: "failed",
  attempts: 2,
  last_error: null,
  next_attempt_at: null,
  processing_started_at: new Date().toISOString(),
  sent_at: null,
  idempotency_key: "permission-extension:legacy-request-id",
  created_at: new Date().toISOString(),
  message: "",
  expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  agency_name: "Pilot Agency",
  agency_contact_email: "agency@example.test",
  athlete_name: "Lucas Mercier",
  minor_status: "adult",
  requested_permissions: ["exports"],
};

describe("permission extension delivery", () => {
  beforeEach(() => {
    mocks.queries.length = 0;
    mocks.values.length = 0;
    mocks.results.length = 0;
    mocks.sql.mockClear();
  });

  it("uses the UUID outbox identifier for Brevo idempotency", async () => {
    const sendEmail = vi.fn(async () => ({
      provider: "brevo" as const,
      messageId: "provider-message-1",
    }));
    mocks.results.push([claimedRow], [{ id: outboxId }]);

    await expect(processPermissionExtensionDeliveries(
      { batchSize: 1 },
      { sendEmail },
    )).resolves.toEqual({ claimed: 1, sent: 1, failed: 0 });

    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      idempotencyKey: outboxId,
    }));
  });

  it("preserves a safe validation error for operational diagnosis", async () => {
    const sendEmail = vi.fn(async () => {
      throw new Error("Transactional email idempotency key is invalid");
    });
    mocks.results.push([claimedRow], [{ id: outboxId }]);

    await expect(processPermissionExtensionDeliveries(
      { batchSize: 1 },
      { sendEmail },
    )).resolves.toEqual({ claimed: 1, sent: 0, failed: 1 });

    expect(mocks.values[1]).toContain(
      "Transactional email idempotency key is invalid",
    );
  });
});
