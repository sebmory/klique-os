import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("@/lib/content-storage/db", () => ({
  createContentStorageClient: mocks.createClient,
}));

import { AthletePassportRepository } from "@/lib/athlete-passports/repository";

const row = {
  id: "22222222-2222-4222-8222-222222222222",
  workspace_id: "workspace-1",
  athlete_id: "athlete-1",
  status: "draft",
  visibility: "private",
  athlete_name: "Alex Exemple",
  sport: "Basketball",
  club_team: "KLIQUE BC",
  position_discipline: "Meneur",
  short_presentation: "Présentation privée.",
  portrait_url: "https://example.test/portrait.jpg",
  honours: [],
  gallery: [],
  sporting_project: {},
  wingspan_cm: null,
  standing_reach_cm: null,
  version: 1,
  created_by_clerk_user_id: "admin-1",
  updated_by_clerk_user_id: "admin-1",
  created_at: new Date("2026-12-07T12:00:00.000Z"),
  updated_at: new Date("2026-12-07T12:00:00.000Z"),
};

const data = {
  athleteName: row.athlete_name,
  sport: row.sport,
  clubTeam: row.club_team,
  positionDiscipline: row.position_discipline,
  shortPresentation: row.short_presentation,
  portraitUrl: row.portrait_url,
  honours: row.honours,
  gallery: row.gallery,
  sportingProject: {
    availability: "",
    soughtProjects: "",
    education: "",
    diploma: "",
    languages: "",
    source: "",
    confirmedAt: null,
  },
  wingspanCm: row.wingspan_cm,
  standingReachCm: row.standing_reach_cm,
};

const normalizeSql = (sql: string) => sql.replace(/\s+/g, " ").trim();

describe("AthletePassportRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createClient.mockReturnValue({ query: mocks.query });
  });

  it("saves a first draft then reads it back in the exact workspace and athlete scope", async () => {
    mocks.query.mockResolvedValueOnce([row]).mockResolvedValueOnce([row]);

    const saved = await AthletePassportRepository.save({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      actorClerkUserId: "admin-1",
      expectedVersion: null,
      data,
    });
    const reread = await AthletePassportRepository.get("workspace-1", "athlete-1");

    expect(saved).toMatchObject({ status: "created", passport: { data, version: 1 } });
    expect(reread).toMatchObject({ workspaceId: "workspace-1", athleteId: "athlete-1", data });
    const [readQuery, readValues] = mocks.query.mock.calls[1] as [string, unknown[]];
    expect(normalizeSql(readQuery)).toContain("WHERE workspace_id = $1 AND athlete_id = $2");
    expect(readValues).toEqual(["workspace-1", "athlete-1"]);
  });

  it("updates atomically with the expected version", async () => {
    mocks.query.mockResolvedValueOnce([{ ...row, version: 2 }]);

    const result = await AthletePassportRepository.save({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      actorClerkUserId: "admin-2",
      expectedVersion: 1,
      data,
    });
    const [query, values] = mocks.query.mock.calls[0] as [string, unknown[]];
    const sql = normalizeSql(query);

    expect(sql).toContain("honours = $7::jsonb");
    expect(sql).toContain("gallery = $8::jsonb");
    expect(sql).toContain("sporting_project = $9::jsonb");
    expect(sql).toContain("wingspan_cm = $10");
    expect(sql).toContain("standing_reach_cm = $11");
    expect(sql).toContain("version = $12 + 1");
    expect(sql).toContain("AND version = $12");
    expect(values[6]).toBe("[]");
    expect(values[7]).toBe("[]");
    expect(values[8]).toBe(JSON.stringify(data.sportingProject));
    expect(values.slice(-3)).toEqual(["admin-2", "workspace-1", "athlete-1"]);
    expect(result).toMatchObject({ status: "updated", passport: { version: 2 } });
  });

  it("reports a conflict without overwriting a newer draft", async () => {
    mocks.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...row, version: 4 }]);

    const result = await AthletePassportRepository.save({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      actorClerkUserId: "admin-2",
      expectedVersion: 3,
      data,
    });

    expect(result).toEqual({ status: "version_conflict", currentVersion: 4 });
  });
});
