import { describe, expect, it, vi } from "vitest";
import {
  AthletePassportRefreshConflictError,
  createAthletePassportAutomaticRefresh,
} from "@/lib/athlete-passports/automatic-refresh";
import type {
  AthletePassportBasketballHistoricalPreview,
  AthletePassportBasketballOfficialBinding,
} from "@/types/athlete-passport";
import type { SportsWatchRunResult } from "@/types/sports-watch";

const runResult = (overrides: Partial<SportsWatchRunResult> = {}): SportsWatchRunResult => ({
  sourceName: "Source officielle",
  sourceUrl: "https://example.test/source",
  message: "Collecte terminée.",
  scannedCount: 2,
  recentCount: 2,
  createdCount: 2,
  candidates: [],
  ...overrides,
});

const binding: AthletePassportBasketballOfficialBinding = {
  officialPersonId: "71375",
  officialName: "Alex Exemple",
  confirmedAt: "2026-10-02T08:00:00.000Z",
};

const preview: AthletePassportBasketballHistoricalPreview = {
  sourceUrl: "https://swiss.basketball/person/71375",
  officialPersonId: "71375",
  officialName: "Alex Exemple",
  birthYear: "2008",
  summaries: [{
    seasonId: "31",
    season: "2026/2027",
    leagueId: "6",
    competition: "SB League Women",
    teamId: "124",
    team: "Club A",
    officialGameCount: 2,
    namedSheetCount: 1,
    establishedParticipationCount: 1,
    sourceCoverage: "verified",
    phases: [{
      leagueHoldingId: "100",
      name: "Phase régulière",
      officialGameCount: 2,
    }],
    games: [],
    metrics: {
      minutes: { total: null, average: null },
      points: { total: 10, average: 5 },
      rebounds: { total: null, average: null },
      assists: { total: null, average: null },
      steals: { total: null, average: null },
      blocks: { total: null, average: null },
      fieldGoalsMade: { total: null, average: null },
      fieldGoalsAttempted: { total: null, average: null },
    },
  }],
  inspectedGameIds: ["9001", "9002"],
  collectedAt: "2026-12-11T08:00:00.000Z",
};

describe("Player Passport automatic refresh", () => {
  it("records collector failures without replacing the last successful refresh", async () => {
    const complete = vi.fn();
    const fail = vi.fn().mockResolvedValue(undefined);
    const refresh = createAthletePassportAutomaticRefresh({
      claim: vi.fn().mockResolvedValue({ status: "claimed", leaseToken: "lease-1" }),
      complete,
      fail,
    });
    const sourceFailure = new Error("La source officielle est indisponible.");

    await expect(refresh.run({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      sourceKey: "swiss-badminton",
    }, async () => {
      throw sourceFailure;
    })).rejects.toBe(sourceFailure);

    expect(complete).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      sourceKey: "swiss-badminton",
      leaseToken: "lease-1",
      message: "La source officielle est indisponible.",
    });
  });

  it("separates new and corrected badminton candidates in the Admin summary", async () => {
    const complete = vi.fn().mockResolvedValue(undefined);
    const refresh = createAthletePassportAutomaticRefresh({
      claim: vi.fn().mockResolvedValue({ status: "claimed", leaseToken: "lease-2" }),
      complete,
    });

    const result = await refresh.run({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      sourceKey: "swiss-badminton",
    }, async () => runResult({ createdCount: 3, correctedCount: 1 }));

    expect(complete).toHaveBeenCalledWith(expect.objectContaining({
      sourceKey: "swiss-badminton",
      createdCount: 2,
      correctedCount: 1,
      coverage: "complete",
    }));
    expect(result.message).toContain("2 nouveauté(s), 1 correction(s)");
  });

  it("re-reads 30 basketball days and persists only after the official collection succeeds", async () => {
    const collectBasketballPreview = vi.fn().mockResolvedValue(preview);
    const saveBasketballRefresh = vi.fn().mockResolvedValue({
      createdCount: 1,
      correctedCount: 1,
    });
    const complete = vi.fn().mockResolvedValue(undefined);
    const refresh = createAthletePassportAutomaticRefresh({
      claim: vi.fn().mockResolvedValue({ status: "claimed", leaseToken: "lease-3" }),
      confirmedBasketballBinding: vi.fn().mockResolvedValue(binding),
      collectBasketballPreview,
      saveBasketballRefresh,
      complete,
    });

    await refresh.run({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      sourceKey: "swiss-basketball",
      actorClerkUserId: "admin-1",
    }, async () => runResult());

    expect(collectBasketballPreview).toHaveBeenCalledWith("71375", {
      lookbackDays: 30,
    });
    expect(saveBasketballRefresh).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      actorClerkUserId: "admin-1",
      preview,
      confirmedBinding: binding,
    });
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({
      createdCount: 1,
      correctedCount: 1,
      coverage: "complete",
    }));
  });

  it("rejects a concurrent Passport refresh before running the collector again", async () => {
    const execute = vi.fn().mockResolvedValue(runResult());
    const refresh = createAthletePassportAutomaticRefresh({
      claim: vi.fn().mockResolvedValue({ status: "busy" }),
    });

    await expect(refresh.run({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      sourceKey: "swiss-badminton",
    }, execute)).rejects.toBeInstanceOf(AthletePassportRefreshConflictError);
    expect(execute).not.toHaveBeenCalled();
  });
});
