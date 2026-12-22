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

import {
  refuseExternalConsent,
  withdrawExternalAuthorization,
} from "@/lib/agents/external-authorization";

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

describe("external authorization PostgreSQL regressions", () => {
  beforeEach(() => {
    mocks.queries.length = 0;
    mocks.rows = [];
    mocks.sql.mockClear();
  });

  it("types withdrawal arrays and qualifies revoked-share audit columns", async () => {
    mocks.rows = [{
      agency_name: context.agency.displayName,
      removed_permissions: ["statistics"],
      permissions: ["profile"],
      fully_revoked: false,
    }];

    await withdrawExternalAuthorization(
      "management-token",
      ["profile"],
      {
        tokenHash: "replacement-token",
        managementUrl: "https://app.klique.ch/agent/authorizations?token=replacement",
        expiresAt: "2027-01-21T12:00:00.000Z",
      },
    );

    expect(mocks.queries).toHaveLength(1);
    expect(mocks.queries[0]).toContain("cardinality(?::text[])");
    expect(mocks.queries[0]).toContain("'remainingPermissions', ?::text[]");
    expect(mocks.queries[0]).toContain("revoked_shares.workspace_id");
    expect(mocks.queries[0]).toContain("revoked_shares.agency_id");
    expect(mocks.queries[0]).toContain("revoked_shares.dossier_id");
    expect(mocks.queries[0]).toMatch(
      /'management_link',\s+\?,\s+\?,\s+expires_at/,
    );
  });

  it("types the refusal signer in the audit payload", async () => {
    mocks.rows = [{ agency_name: context.agency.displayName }];

    await refuseExternalConsent("consent-token", "Camille Exemple");

    expect(mocks.queries).toHaveLength(1);
    expect(mocks.queries[0]).toContain("'signerName', ?::text");
  });
});
