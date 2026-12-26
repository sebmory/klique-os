import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentAccessContext } from "@/lib/agents/domain";

const mocks = vi.hoisted(() => ({
  queries: [] as string[],
  rows: [] as Array<Record<string, unknown>>,
  sql: vi.fn(async (strings: TemplateStringsArray) => {
    mocks.queries.push(Array.from(strings).join("?"));
    return mocks.rows;
  }),
}));

vi.mock("@/lib/agents/postgres", () => ({
  getAgentSql: () => mocks.sql,
}));

import { createPermissionExtensionRequest } from "@/lib/agents/permission-extensions";

const context = {
  agency: {
    id: "11111111-1111-4111-8111-111111111111",
    workspaceId: "klique-os",
    displayName: "Pilot Agency",
    legalName: "",
    agencyKind: "structured",
    logoUrl: null,
    contactEmail: "agency@example.test",
    phone: "",
    website: "",
    presentation: "",
    sports: ["Basketball"],
    countries: ["Suisse"],
    licences: [],
    socialLinks: [],
    athleteQuota: null,
    externalAthleteQuota: null,
    directoryVisibility: "private",
    status: "active",
  },
  membership: {
    id: "membership-1",
    workspaceId: "klique-os",
    agencyId: "11111111-1111-4111-8111-111111111111",
    clerkUserId: "owner-1",
    role: "owner",
    status: "active",
    permissions: ["portfolio_read", "portfolio_manage"],
  },
} satisfies AgentAccessContext;

describe("permission extension PostgreSQL regressions", () => {
  beforeEach(() => {
    mocks.queries.length = 0;
    mocks.rows = [{ mandate_id: "22222222-2222-4222-8222-222222222222" }];
    mocks.sql.mockClear();
  });

  it("types the message flag in the polymorphic audit payload", async () => {
    await createPermissionExtensionRequest(context, "owner-1", {
      mandateId: "22222222-2222-4222-8222-222222222222",
      permissions: ["exports"],
      message: "",
      tokenHash: "hashed-token",
      requestUrl: "https://app.klique.ch/agent/permission-request?token=private",
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    expect(mocks.queries).toHaveLength(1);
    expect(mocks.queries[0]).toContain("'messageProvided', ?::boolean");
  });
});
