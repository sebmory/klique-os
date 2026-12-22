import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  agentDateTimestamp,
  compareAgentDatesDescending,
  formatAgentSwissDate,
  normalizeAgentDate,
} from "@/lib/agents/dates";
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

import { listAgentMandates, listAgentPortfolio } from "@/lib/agents/repository";

const agentContext = {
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
    permissions: [
      "agency_manage",
      "members_manage",
      "portfolio_read",
      "portfolio_manage",
      "notes_read",
      "notes_manage",
      "passport_read",
      "analytics_read",
    ],
  },
} satisfies AgentAccessContext;

describe("Agent date regressions", () => {
  beforeEach(() => {
    mocks.queries.length = 0;
    mocks.rows = [];
    mocks.sql.mockClear();
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "false");
  });

  it("normalizes PostgreSQL DATE objects before API serialization", () => {
    const databaseDate = new Date(2027, 5, 30);
    const normalized = normalizeAgentDate(databaseDate);

    expect(normalized).toBe("2027-06-30");
    expect(JSON.stringify({ endsOn: normalized })).toBe('{"endsOn":"2027-06-30"}');
    expect(formatAgentSwissDate(normalized)).toBe("30.06.2027");
  });

  it("serializes mandate PostgreSQL DATE objects as canonical dates", async () => {
    mocks.rows = [{
      id: "mandate-1",
      workspace_id: "klique-os",
      agency_id: agentContext.agency.id,
      athlete_identity_id: "athlete-1",
      athlete_name: "Lucas Mercier",
      identity_kind: "external",
      initiated_by_type: "agency",
      status: "active",
      starts_on: new Date(2026, 6, 1),
      ends_on: new Date(2027, 5, 30),
      sport_scope: ["Basketball"],
      territory_scope: ["Suisse"],
      permissions: ["passport_read"],
      consent_verified: true,
      guardian_verified: false,
      external_identity_verified: true,
    }];

    const mandates = await listAgentMandates(agentContext);

    expect(mandates[0]).toMatchObject({
      startsOn: "2026-07-01",
      endsOn: "2027-06-30",
    });
  });

  it("surfaces invalid dates without throwing during rendering or calculations", () => {
    const malformedDriverValue = "Wed Jun 30";

    expect(() => formatAgentSwissDate(malformedDriverValue)).not.toThrow();
    expect(formatAgentSwissDate(malformedDriverValue)).toBe("Date invalide");
    expect(agentDateTimestamp(malformedDriverValue, true)).toBeNull();
    expect([
      "2027-06-30",
      malformedDriverValue,
      "2027-07-01",
    ].sort(compareAgentDatesDescending)).toEqual([
      "2027-07-01",
      "2027-06-30",
      malformedDriverValue,
    ]);
  });

  it("projects an active mandate as represented with a canonical end date", async () => {
    mocks.rows = [{
      portfolio_entry_id: "portfolio-1",
      athlete_identity_id: "athlete-1",
      identity_kind: "external",
      klique_athlete_id: null,
      display_name: "Lucas Mercier",
      sport: "Basketball",
      club_team: "",
      position_discipline: "",
      portrait_url: null,
      availability: "",
      short_presentation: "",
      next_deadline: null,
      status: "represented",
      evidence_level: "verified",
      passport_access: "agency_funded_pending",
      profile_version: 1,
      country: "Suisse",
      birth_date: null,
      height_cm: null,
      key_statistics: [],
      mandate_status: "active",
      mandate_ends_on: new Date(2027, 5, 30),
      passport_complete: false,
      updated_at: new Date(),
    }];

    const athletes = await listAgentPortfolio(agentContext);

    expect(athletes[0]).toMatchObject({
      status: "represented",
      mandateStatus: "active",
      mandateEndsOn: "2027-06-30",
    });
    expect(mocks.queries[0]).toContain("WHEN mandate.status = 'active' THEN 'represented'");
  });
});
