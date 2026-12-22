import { beforeEach, describe, expect, it, vi } from "vitest";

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
  acceptExternalConsent,
  verifyAgentMandateGuardian,
} from "@/lib/agents/repository";

describe("Agent parental-authority verification", () => {
  beforeEach(() => {
    mocks.queries.length = 0;
    mocks.rows = [{ mandate_id: "mandate-1" }];
    mocks.sql.mockClear();
  });

  it("records a minor declaration as pending without activating the mandate", async () => {
    mocks.rows = [{
      mandate_id: "61111111-1111-4111-8111-111111111111",
      minor_status: "minor",
      activated: false,
    }];

    const result = await acceptExternalConsent("consent-token-hash", {
      signerName: "Parent Exemple",
      permissions: ["profile"],
      parentalAuthorityDeclared: true,
      managementTokenHash: "management-token-hash",
      managementUrl: "https://app.klique.ch/agent/authorizations?token=private",
      managementExpiresAt: "2027-01-21T12:00:00.000Z",
    });

    expect(result).toEqual({ activated: false });
    expect(mocks.queries).toHaveLength(2);
    expect(mocks.queries[1]).toContain(
      "INSERT INTO agent_parental_authority_declarations",
    );
    expect(mocks.queries[1]).toContain("'pending'");
    expect(mocks.queries[1]).toContain(
      "status = CASE WHEN m.minor_status = 'adult' THEN 'active' ELSE 'requested' END",
    );
    expect(mocks.queries[1]).toContain("updated_mandate.workspace_id");
    expect(mocks.queries[1]).toContain("updated_mandate.agency_id");
    expect(mocks.queries[1]).toContain("updated_mandate.id");
  });

  it("verifies the declaration attached to the initial external consent", async () => {
    await verifyAgentMandateGuardian(
      "klique-os",
      "admin-1",
      "61111111-1111-4111-8111-111111111111",
      {
        representativeName: "Parent Exemple",
        representativeEmail: "parent@example.test",
        relationshipToAthlete: "Parent",
        evidenceReferenceHash: "evidence-hash",
      },
    );

    expect(mocks.queries).toHaveLength(1);
    expect(mocks.queries[0]).toContain("c.id AS athlete_consent_id");
    expect(mocks.queries[0]).toContain(
      "declaration.consent_id = target.athlete_consent_id",
    );
    expect(mocks.queries[0]).toContain(
      "declaration.mandate_id = guardian.mandate_id",
    );
  });
});
