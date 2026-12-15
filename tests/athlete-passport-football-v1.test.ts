import { describe, expect, it, vi } from "vitest";
import {
  createFootballImportHandlers,
} from "@/app/api/admin/athletes/[athleteId]/passport/football-import/route";
import {
  isAsfAffFootballConnectorEnabled,
  isFootstatsFootballConnectorEnabled,
} from "@/lib/athlete-passports/football-connectors";
import { isAssociationFootballSport } from "@/lib/athlete-passports/football";
import {
  buildAthletePassportFootballFixture,
} from "@/lib/athlete-passports/football-local-fixture";
import { buildFootballImportPreview } from "@/lib/athlete-passports/football-import";
import {
  availableFootballMetrics,
  buildFootballMatchSeries,
  buildFootballSeasonSeries,
} from "@/lib/athlete-passports/football-performance";
import type {
  AthletePassportFootballImportPayload,
  AthletePassportRecord,
} from "@/types/athlete-passport";

const fixture = buildAthletePassportFootballFixture("outfield");
const payload: AthletePassportFootballImportPayload = {
  source: fixture.source!,
  profile: fixture.profile,
  availability: fixture.availability,
  career: fixture.career,
  seasons: fixture.seasons,
  matches: fixture.matches,
  documentedHonours: fixture.documentedHonours,
  highlights: fixture.highlights,
};

const passport: AthletePassportRecord = {
  id: "22222222-2222-4222-8222-222222222222",
  workspaceId: "workspace-session",
  athleteId: "athlete-session",
  status: "draft",
  visibility: "private",
  data: {
    athleteName: "Joueur Démo",
    sport: "Football",
    clubTeam: "KLIQUE FC",
    positionDiscipline: "Milieu",
    shortPresentation: "",
    portraitUrl: null,
    honours: [],
    gallery: [],
    sportingProject: {
      availability: "",
      soughtProjects: "",
      education: "",
      diploma: "",
      languages: "",
      source: "",
      confirmedAt: null,
    },
    wingspanCm: null,
    standingReachCm: null,
  },
  version: 1,
  createdByClerkUserId: "admin-session",
  updatedByClerkUserId: "admin-session",
  createdAt: "2026-12-16T12:00:00.000Z",
  updatedAt: "2026-12-16T12:00:00.000Z",
};

const dependencies = (saveImport = vi.fn().mockResolvedValue({
  duplicateImport: false,
  version: 1,
})) => ({
  getAccess: vi.fn().mockResolvedValue({
    clerkUserId: "admin-session",
    role: "admin",
    status: "active",
    workspaceId: "workspace-session",
  }),
  requireEligibleAthlete: vi.fn().mockResolvedValue({
    athleteId: "athlete-session",
    athlete: { sport: "Football" },
  }),
  getPassport: vi.fn().mockResolvedValue(passport),
  buildPreview: buildFootballImportPreview,
  saveImport,
});

describe("Player Passport Football V1", () => {
  it("uses CRM sport semantics and excludes futsal and American football", () => {
    expect(isAssociationFootballSport("Football")).toBe(true);
    expect(isAssociationFootballSport("FOOTBALL")).toBe(true);
    expect(isAssociationFootballSport("Football américain")).toBe(false);
    expect(isAssociationFootballSport("Football US et basket")).toBe(false);
    expect(isAssociationFootballSport("Futsal")).toBe(false);
  });

  it("keeps season totals separate and never reconstructs matches", () => {
    const preview = buildFootballImportPreview({
      ...payload,
      matches: [],
    } satisfies AthletePassportFootballImportPayload);

    expect(preview.counts).toMatchObject({ seasons: 1, matches: 0 });
    expect(preview.payload.matches).toEqual([]);
    expect(preview.warnings).toContain(
      "Des bilans saisonniers sont présents sans détail de matchs ; aucune rencontre ne sera reconstruite.",
    );
    expect(preview.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects statistics attached to a non-participation status", () => {
    expect(() => buildFootballImportPreview({
      ...payload,
      matches: [{
        ...payload.matches[1],
        minutes: 1,
      }],
    })).toThrow(/sans participation effective/);
  });

  it("requires exact preview confirmation before persisting", async () => {
    const saveImport = vi.fn();
    const handlers = createFootballImportHandlers(dependencies(saveImport));
    const rejected = await handlers.POST(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport/football-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          payload,
          confirmedFingerprint: "changed",
        }),
      }),
      { params: Promise.resolve({ athleteId: "athlete-session" }) },
    );

    expect(rejected.status).toBe(400);
    expect(saveImport).not.toHaveBeenCalled();

    const preview = buildFootballImportPreview(payload);
    const confirmed = await handlers.POST(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport/football-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          payload,
          confirmedFingerprint: preview.fingerprint,
        }),
      }),
      { params: Promise.resolve({ athleteId: "athlete-session" }) },
    );

    expect(confirmed.status).toBe(200);
    expect(saveImport).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: "workspace-session",
      athleteId: "athlete-session",
      preview,
    }));
  });

  it("excludes unused substitutes from match performance", () => {
    const points = buildFootballMatchSeries(
      fixture,
      "appearances",
      { season: "", competition: "", team: "" },
    );

    expect(points).toHaveLength(1);
    expect(points[0].id).toBe("match-demo-1");
  });

  it("requires complete minute coverage and 450 minutes for per-90 values", () => {
    const complete = buildFootballSeasonSeries(
      fixture,
      "goalsPer90",
      { season: "", competition: "", team: "" },
    );
    const partial = buildFootballSeasonSeries(
      {
        ...fixture,
        seasons: fixture.seasons.map((season) => ({
          ...season,
          minutesCoverage: "partial",
        })),
      },
      "goalsPer90",
      { season: "", competition: "", team: "" },
    );

    expect(complete).toHaveLength(1);
    expect(complete[0].value).toBeCloseTo(6 * 90 / 1320);
    expect(partial).toEqual([]);
  });

  it("shows goalkeeper metrics only when explicitly documented", () => {
    expect(availableFootballMetrics(fixture)).not.toContain("saves");
    expect(availableFootballMetrics(
      buildAthletePassportFootballFixture("goalkeeper"),
    )).toContain("saves");
  });

  it("keeps both future connector switches disabled by default", () => {
    expect(isAsfAffFootballConnectorEnabled(undefined)).toBe(false);
    expect(isFootstatsFootballConnectorEnabled(undefined)).toBe(false);
    expect(isAsfAffFootballConnectorEnabled("true")).toBe(true);
    expect(isFootstatsFootballConnectorEnabled("true")).toBe(true);
  });
});
