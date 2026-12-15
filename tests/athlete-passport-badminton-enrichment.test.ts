import { describe, expect, it, vi } from "vitest";
import {
  createBadmintonImportHandlers,
} from "@/app/api/admin/athletes/[athleteId]/passport/badminton-import/route";
import { badmintonPassportLocalFixture } from "@/lib/athlete-passports/badminton-local-fixture";
import {
  buildBadmintonImportPreview,
} from "@/lib/athlete-passports/badminton-import";
import {
  badmintonPerformanceMatches,
  bestDocumentedBadmintonRank,
  filterBadmintonRankings,
  summarizeBadmintonPerformance,
} from "@/lib/athlete-passports/badminton-performance";
import { isSwissBadmintonAutomatedCollectionEnabled } from "@/lib/sports-watch/activation";
import type {
  AthletePassportBadmintonImportPayload,
  AthletePassportRecord,
} from "@/types/athlete-passport";

const payload: AthletePassportBadmintonImportPayload = {
  source: {
    sourceKind: "manual",
    sourceName: "Fixture contrôlée",
    sourceUrl: "https://fixtures.klique.test/badminton/source",
    observedAt: "2026-12-15T12:00:00.000Z",
    coverage: "partial",
    coverageNote: "Une publication antérieure manque.",
  },
  rankings: [{
    family: "national",
    discipline: "simple",
    publicationId: "51-2026",
    week: 51,
    year: 2026,
    rank: 154,
    points: null,
    level: "B",
    resultCount: 29,
  }],
  interclubs: [{
    season: "2026-27",
    club: "BC Bulle",
    team: "BC Bulle 1",
    division: "2e ligue · 203",
    matches: [{
      officialMatchId: "match-608-he1",
      eventDate: "2026-10-03",
      discipline: "simple",
      partner: null,
      opponents: "Alex Exemple",
      outcome: "victory",
      athleteScore: "15-10, 15-9",
      setsWon: 2,
      setsLost: 0,
    }],
  }],
  documentedHonours: [{
    year: 2026,
    kind: "winner",
    tournament: "32e Tournoi de Payerne",
    event: "Double hommes 1",
  }],
};

const passport: AthletePassportRecord = {
  id: "22222222-2222-4222-8222-222222222222",
  workspaceId: "workspace-session",
  athleteId: "athlete-session",
  status: "draft",
  visibility: "private",
  data: {
    athleteName: "Antoine Majeux",
    sport: "Badminton",
    clubTeam: "BC Bulle",
    positionDiscipline: "",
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
  createdAt: "2026-12-15T12:00:00.000Z",
  updatedAt: "2026-12-15T12:00:00.000Z",
};

const context = {
  params: Promise.resolve({ athleteId: "athlete-session" }),
};

const routeDependencies = (saveImport = vi.fn().mockResolvedValue({
  duplicateImport: false,
  createdCount: 4,
  correctedCount: 0,
  unchangedCount: 0,
})) => ({
  getAccess: vi.fn().mockResolvedValue({
    clerkUserId: "admin-session",
    role: "admin",
    status: "active",
    workspaceId: "workspace-session",
  }),
  requireEligibleAthlete: vi.fn().mockResolvedValue({
    athleteId: "athlete-session",
  }),
  getPassport: vi.fn().mockResolvedValue(passport),
  buildPreview: buildBadmintonImportPreview,
  saveImport,
});

describe("badminton enrichment foundation", () => {
  it("preserves missing ranking values and reports partial coverage", () => {
    const preview = buildBadmintonImportPreview(payload);

    expect(preview.counts).toEqual({
      rankings: 1,
      interclubSeasons: 1,
      interclubMatches: 1,
      documentedHonours: 1,
    });
    expect(preview.payload.rankings[0].points).toBeNull();
    expect(preview.warnings).toContain("Une publication antérieure manque.");
    expect(preview.warnings).toContain(
      "Certains classements conservent des valeurs manquantes.",
    );
  });

  it("rejects contradictory versions sharing one ranking identity", () => {
    expect(() => buildBadmintonImportPreview({
      ...payload,
      rankings: [
        payload.rankings[0],
        { ...payload.rankings[0], rank: 155 },
      ],
    })).toThrow(/deux versions contradictoires/);
  });

  it("requires a preview fingerprint before confirming the manual import", async () => {
    const saveImport = vi.fn();
    const handlers = createBadmintonImportHandlers(routeDependencies(saveImport));
    const previewResponse = await handlers.POST(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport/badminton-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "preview", payload }),
      }),
      context,
    );
    const previewBody = await previewResponse.json();

    expect(previewResponse.status).toBe(200);
    expect(previewBody.preview.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(saveImport).not.toHaveBeenCalled();

    const rejected = await handlers.POST(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport/badminton-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          payload,
          confirmedFingerprint: "changed",
        }),
      }),
      context,
    );
    expect(rejected.status).toBe(400);
    expect(saveImport).not.toHaveBeenCalled();
  });

  it("confirms exactly the previewed normalized lot", async () => {
    const saveImport = vi.fn().mockResolvedValue({
      duplicateImport: false,
      createdCount: 4,
      correctedCount: 0,
      unchangedCount: 0,
    });
    const handlers = createBadmintonImportHandlers(routeDependencies(saveImport));
    const preview = buildBadmintonImportPreview(payload);
    const response = await handlers.POST(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport/badminton-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          payload,
          confirmedFingerprint: preview.fingerprint,
        }),
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      saved: true,
      result: { createdCount: 4 },
    });
    expect(saveImport).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: "workspace-session",
      athleteId: "athlete-session",
      actorClerkUserId: "admin-session",
      preview,
    }));
  });

  it("computes documented rankings and match metrics without filling gaps", () => {
    const rankings = filterBadmintonRankings(
      badmintonPassportLocalFixture.rankings,
      {
        season: "all",
        period: "all",
        discipline: "simple",
        context: "all",
        rankingFamily: "national",
      },
    );
    const best = bestDocumentedBadmintonRank(rankings);
    const matches = badmintonPerformanceMatches([], badmintonPassportLocalFixture);
    const summary = summarizeBadmintonPerformance(matches);

    expect(rankings.map((ranking) => ranking.week)).toEqual([23, 35, 45, 51]);
    expect(best?.rank).toBe(154);
    expect(summary).toMatchObject({
      matches: 4,
      victories: 2,
      defeats: 1,
      winRate: 2 / 3,
      setsWon: 5,
      setsLost: 2,
    });
    expect(summary.partnerPerformance[0]).toMatchObject({
      label: "Léo Exemple",
      matches: 1,
      victories: 1,
    });
  });

  it("keeps Swiss Badminton automated collection behind an explicit switch", () => {
    expect(isSwissBadmintonAutomatedCollectionEnabled(undefined)).toBe(false);
    expect(isSwissBadmintonAutomatedCollectionEnabled("false")).toBe(false);
    expect(isSwissBadmintonAutomatedCollectionEnabled("true")).toBe(true);
  });
});
