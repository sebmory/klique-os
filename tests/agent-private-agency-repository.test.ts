import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queries: [] as string[],
  sql: vi.fn(async (strings: TemplateStringsArray) => {
    mocks.queries.push(Array.from(strings).join("?"));
    return [];
  }),
}));

vi.mock("@/lib/agents/postgres", () => ({
  getAgentSql: () => mocks.sql,
}));

import {
  createAthleteMandateRequest,
  listDiscoverableAgentAgenciesForAthlete,
} from "@/lib/agents/repository";

describe("private Agent agency isolation", () => {
  beforeEach(() => {
    mocks.queries.length = 0;
    mocks.sql.mockClear();
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "false");
  });

  it("filters the athlete directory to active public agencies", async () => {
    await listDiscoverableAgentAgenciesForAthlete("klique-os");

    expect(mocks.queries[0]).toContain("status = 'active'");
    expect(mocks.queries[0]).toContain("directory_visibility = 'public'");
  });

  it("prevents spontaneous athlete requests to a private agency at write time", async () => {
    await expect(createAthleteMandateRequest(
      "klique-os",
      "athlete-1",
      "clerk-athlete-1",
      "11111111-1111-4111-8111-111111111111",
      {
        startsOn: null,
        endsOn: null,
        sportScope: ["Basketball"],
        territoryScope: ["Suisse"],
        permissions: ["profile"],
      },
    )).rejects.toThrow("Agency or athlete identity not found");

    expect(mocks.queries[0]).toContain("a.directory_visibility = 'public'");
  });
});
