import { describe, expect, it, vi } from "vitest";
import {
  createBasketballHistoricalImportHandlers,
} from "@/app/api/admin/athletes/[athleteId]/passport/historical-import/route";
import { SwissBasketballHistoryError } from "@/lib/athlete-passports/swiss-basketball-history";
import type {
  AthletePassportBasketballHistoricalPreview,
  AthletePassportRecord,
} from "@/types/athlete-passport";

const preview: AthletePassportBasketballHistoricalPreview = {
  sourceUrl: "https://swiss.basketball/person/71375",
  officialPersonId: "71375",
  officialName: "Alex Exemple",
  birthYear: "2008",
  summaries: [{
    seasonId: "30",
    season: "2025/2026",
    leagueId: "6",
    competition: "SB League Women",
    teamId: "124",
    team: "Club A",
    officialGameCount: 3,
    namedSheetCount: 2,
    establishedParticipationCount: 1,
    phases: [{ leagueHoldingId: "100", name: "Phase régulière", officialGameCount: 3 }],
    games: [],
    metrics: {
      minutes: { total: null, average: null },
      points: { total: 15, average: 5 },
      rebounds: { total: null, average: null },
      assists: { total: null, average: null },
      steals: { total: null, average: null },
      blocks: { total: null, average: null },
      fieldGoalsMade: { total: null, average: null },
      fieldGoalsAttempted: { total: null, average: null },
    },
  }],
  collectedAt: "2026-12-08T08:00:00.000Z",
};

const passport = {
  athleteId: "athlete-1",
  data: { sport: "Basketball" },
} as AthletePassportRecord;

const context = { params: Promise.resolve({ athleteId: "athlete-1" }) };

const dependencies = () => ({
  getAccess: vi.fn().mockResolvedValue({
    clerkUserId: "admin-1",
    role: "admin",
    status: "active",
    workspaceId: "workspace-1",
  }),
  requireEligibleAthlete: vi.fn().mockResolvedValue({ athleteId: "athlete-1" }),
  getPassport: vi.fn().mockResolvedValue(passport),
  getConfirmedBindings: vi.fn().mockResolvedValue([{
    id: "binding-1",
    athleteId: "athlete-1",
    officialIdentity: {
      scheduleUrl: "https://swiss.basketball/schedule",
      federationId: "12",
      seasonId: "30",
      seasonName: "2025/2026",
      leagueId: "6",
      leagueName: "SB League Women",
      teamId: "124",
      teamName: "Club A",
      clubId: "199",
      playerId: "71375",
      playerName: "Alex Exemple",
    },
    evidence: ["Confirmation officielle existante."],
    verifiedAt: "2026-10-01T08:00:00.000Z",
    confirmedAt: "2026-10-02T08:00:00.000Z",
    active: true,
    disabledAt: null,
    version: 1,
  }]),
  collectPreview: vi.fn().mockResolvedValue(preview),
  saveImport: vi.fn().mockResolvedValue(undefined),
});

describe("Player Passport basketball historical import route", () => {
  it("previews without persisting", async () => {
    const mocks = dependencies();
    const response = await createBasketballHistoricalImportHandlers(mocks).POST(
      new Request("http://localhost/import", {
        method: "POST",
        body: JSON.stringify({ action: "preview", officialPersonId: "71375" }),
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ preview });
    expect(mocks.saveImport).not.toHaveBeenCalled();
  });

  it("rejects a player id that differs from the pre-existing confirmed binding", async () => {
    const mocks = dependencies();
    const response = await createBasketballHistoricalImportHandlers(mocks).POST(
      new Request("http://localhost/import", {
        method: "POST",
        body: JSON.stringify({
          action: "preview",
          officialPersonId: "99999",
        }),
      }),
      context,
    );

    expect(response.status).toBe(400);
    expect(mocks.collectPreview).not.toHaveBeenCalled();
    expect(mocks.saveImport).not.toHaveBeenCalled();
  });

  it("saves the freshly recollected preview inside the private workspace scope", async () => {
    const mocks = dependencies();
    const response = await createBasketballHistoricalImportHandlers(mocks).POST(
      new Request("http://localhost/import", {
        method: "POST",
        body: JSON.stringify({
          action: "save",
          officialPersonId: "71375",
          confirmedOfficialPersonId: "71375",
          confirmedOfficialName: "Alex Exemple",
        }),
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(mocks.saveImport).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      athleteId: "athlete-1",
      actorClerkUserId: "admin-1",
      preview,
      confirmedBinding: {
        officialPersonId: "71375",
        officialName: "Alex Exemple",
        confirmedAt: "2026-10-02T08:00:00.000Z",
      },
    });
  });

  it("does not replace a previous import when official sheet collection fails", async () => {
    const mocks = dependencies();
    mocks.collectPreview.mockRejectedValue(
      new SwissBasketballHistoryError("une feuille officielle est indisponible."),
    );
    const response = await createBasketballHistoricalImportHandlers(mocks).POST(
      new Request("http://localhost/import", {
        method: "POST",
        body: JSON.stringify({
          action: "save",
          officialPersonId: "71375",
          confirmedOfficialPersonId: "71375",
          confirmedOfficialName: "Alex Exemple",
        }),
      }),
      context,
    );

    expect(response.status).toBe(502);
    expect(mocks.saveImport).not.toHaveBeenCalled();
  });
});
