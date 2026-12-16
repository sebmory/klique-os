import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAgentAccessContext, getAgentDashboard, listAgentPortfolio } from "@/lib/agents/repository";
import { fixtureAgencies, fixturePortfolioByAgency } from "@/lib/agents/fixtures";

describe("Agent local fixtures", () => {
  beforeEach(() => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    vi.stubEnv("KLIQUE_AGENT_ACCESS_ENABLED", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps the second agency inaccessible to the Louissaint fixture member", async () => {
    const louissaint = fixtureAgencies[0];
    const horizon = fixtureAgencies[1];
    const context = await getAgentAccessContext("fixture-clerk-user", louissaint.id);
    expect(context?.agency.id).toBe(louissaint.id);
    expect(await getAgentAccessContext("fixture-clerk-user", horizon.id)).toBeNull();
  });

  it("scopes portfolio reads to the active agency", async () => {
    const context = await getAgentAccessContext("fixture-clerk-user");
    expect(context).not.toBeNull();
    const athletes = await listAgentPortfolio(context!);
    const hiddenIdentityIds = new Set(
      fixturePortfolioByAgency[fixtureAgencies[1].id].map((athlete) => athlete.athleteIdentityId),
    );
    expect(athletes.length).toBeGreaterThan(0);
    expect(athletes.some((athlete) => hiddenIdentityIds.has(athlete.athleteIdentityId))).toBe(false);
  });

  it("redacts profile and availability data while a mandate is not active", async () => {
    const context = await getAgentAccessContext("fixture-clerk-user");
    const athletes = await listAgentPortfolio(context!);
    const pending = athletes.find((athlete) => athlete.mandateStatus === "requested");
    expect(pending).toBeDefined();
    expect(pending?.clubTeam).toBe("");
    expect(pending?.positionDiscipline).toBe("");
    expect(pending?.availability).toBe("");
    expect(pending?.birthDate).toBeNull();
    expect(pending?.heightCm).toBeNull();
    expect(pending?.keyStatistics).toEqual([]);
    expect(pending?.passportAccess).toBe("agency_funded_pending");
  });

  it("sorts typed sporting and mandate deadlines chronologically", async () => {
    const context = await getAgentAccessContext("fixture-clerk-user");
    const dashboard = await getAgentDashboard(context!);
    const dates = dashboard.upcomingDeadlines.map((deadline) => deadline.date);

    expect(dates).toEqual([...dates].sort());
    expect(dashboard.upcomingDeadlines.every((deadline) =>
      deadline.nature === "sporting_follow_up" || deadline.nature === "mandate_end")).toBe(true);
  });

  it("does not enable fixtures in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await getAgentAccessContext("fixture-clerk-user")).toBeNull();
  });
});
