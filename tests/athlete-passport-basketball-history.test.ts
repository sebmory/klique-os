import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  collectSwissBasketballHistoricalPreview,
  parseSwissBasketballHistoricalPhases,
} from "@/lib/athlete-passports/swiss-basketball-history";
import { mapOfficialBasketballStats } from "@/lib/athlete-passports/basketball-stats";

const personXml = `<?xml version="1.0"?>
<basketplan>
  <personOverView>
    <PersonOverView birthYear="2008" playerFamilyName="Exemple" playerFirstName="Alex">
      <personOverViewSeasons>
        <PersonOverViewSeason seasonName="2025/2026">
          <personOverViewLeagueHoldings>
            <PersonOverViewLeagueHolding gameCount="2" leagueHoldingName="Phase régulière" leagueName="SB League Women" teamName="Club A">
              <assistsAv empty="false" sum="3"/>
              <blocksAv empty="true" sum="0"/>
              <minAv empty="false" sum="20"/>
              <pointsAv empty="false" sum="10"/>
              <reboundsTotalAv empty="false" sum="4"/>
              <recapturedBallesAv empty="false" sum="1"/>
              <twoPointsSuccessAv empty="false" sum="3"/>
              <threePointsSuccessAv empty="false" sum="1"/>
              <twoPointsTryAv empty="false" sum="6"/>
              <threePointsTryAv empty="false" sum="2"/>
              <leagueHoldingId id="100"/>
              <leagueId id="6"/>
              <teamId id="124"/>
            </PersonOverViewLeagueHolding>
            <PersonOverViewLeagueHolding gameCount="1" leagueHoldingName="Playoffs" leagueName="SB League Women" teamName="Club A">
              <assistsAv empty="false" sum="1"/>
              <blocksAv empty="true" sum="0"/>
              <minAv empty="true"/>
              <pointsAv empty="false" sum="5"/>
              <reboundsTotalAv empty="false" sum="2"/>
              <recapturedBallesAv empty="false" sum="0"/>
              <twoPointsSuccessAv empty="false" sum="1"/>
              <threePointsSuccessAv empty="false" sum="1"/>
              <twoPointsTryAv empty="false" sum="3"/>
              <threePointsTryAv empty="false" sum="2"/>
              <leagueHoldingId id="101"/>
              <leagueId id="6"/>
              <teamId id="124"/>
            </PersonOverViewLeagueHolding>
          </personOverViewLeagueHoldings>
          <seasonId id="30"/>
        </PersonOverViewSeason>
      </personOverViewSeasons>
    </PersonOverView>
  </personOverView>
</basketplan>`;

const schedule = (gameId: string) => `<basketplan>
  <GameRSS id="${gameId}">
    <homeTeam id="124" clubId="199" name="Club A"/>
    <guestTeam id="999" clubId="998" name="Club B"/>
  </GameRSS>
</basketplan>`;

const game = (gameId: string, playerId: string, points: string) => `<basketplan>
  <GameOverView gameId="${gameId}" federationId="12"/>
  <homeTeamRows>
    <PersonGameRow playerId="${playerId}" playerName="Exemple Alex" points="${points}" isStartLineup="true" eval="99"/>
  </homeTeamRows>
</basketplan>`;

describe("Player Passport basketball historical import", () => {
  it("keeps an explicit sum zero even when empty is true, and keeps an absent sum null", () => {
    const xml = personXml
      .replace('<pointsAv empty="false" sum="10"/>', '<pointsAv average="0.0" empty="true" sum="0"/>')
      .replace('<minAv empty="false" sum="20"/>', '<minAv empty="true"/>');

    const [phase] = parseSwissBasketballHistoricalPhases(xml, {
      seasonIds: ["30"],
      leagueIds: ["6"],
    });

    expect(phase.metrics.points).toBe(0);
    expect(phase.metrics.minutes).toBeNull();
  });

  it("limits replacement to the official scopes present in the new preview", () => {
    const repository = readFileSync(
      new URL("../lib/athlete-passports/basketball-history-repository.ts", import.meta.url),
      "utf8",
    );

    expect(repository).toContain("jsonb_to_recordset($3::jsonb)");
    expect(repository).toContain("AND (season_id, league_id, team_id) IN");
    expect(repository).not.toContain(
      "DELETE FROM athlete_passport_basketball_official_summaries\n        WHERE workspace_id = $1 AND athlete_id = $2",
    );
  });

  it("parses official phases using official identifiers rather than dates", () => {
    const phases = parseSwissBasketballHistoricalPhases(personXml, {
      seasonIds: ["30"],
      leagueIds: ["6"],
    });

    expect(phases.map((phase) => ({
      seasonId: phase.seasonId,
      leagueId: phase.leagueId,
      holdingId: phase.leagueHoldingId,
      teamId: phase.teamId,
    }))).toEqual([
      { seasonId: "30", leagueId: "6", holdingId: "100", teamId: "124" },
      { seasonId: "30", leagueId: "6", holdingId: "101", teamId: "124" },
    ]);
  });

  it("merges regular season and playoffs while preserving missing values", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const value = String(url);
      if (value.includes("showPersonStatisticOverView")) return new Response(personXml);
      if (value.includes("leagueHoldingId=100")) return new Response(schedule("9001"));
      if (value.includes("leagueHoldingId=101")) return new Response(schedule("9002"));
      if (value.includes("gameId=9001")) return new Response(game("9001", "71375", "5"));
      if (value.includes("gameId=9002")) return new Response(game("9002", "71375", "0"));
      return new Response("", { status: 404 });
    });

    const preview = await collectSwissBasketballHistoricalPreview("71375", {
      scope: { federationId: "12", seasonIds: ["30"], leagueIds: ["6"] },
      dependencies: {
        fetch: fetchMock as typeof fetch,
        now: () => new Date("2026-12-08T08:00:00.000Z"),
      },
    });

    expect(preview.officialName).toBe("Alex Exemple");
    expect(preview.summaries).toHaveLength(1);
    expect(preview.summaries[0]).toMatchObject({
      seasonId: "30",
      leagueId: "6",
      teamId: "124",
      officialGameCount: 3,
      namedSheetCount: 2,
      establishedParticipationCount: 1,
      phases: [
        { leagueHoldingId: "100", officialGameCount: 2 },
        { leagueHoldingId: "101", officialGameCount: 1 },
      ],
      metrics: {
        points: { total: 15, average: 5 },
        minutes: { total: null, average: null },
        blocks: { total: 0, average: 0 },
      },
    });
  });

  it("does not accept a same-name sheet with another official person id", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const value = String(url);
      if (value.includes("showPersonStatisticOverView")) return new Response(personXml);
      if (value.includes("leagueHoldingId=100")) return new Response(schedule("9001"));
      if (value.includes("leagueHoldingId=101")) return new Response("<basketplan/>");
      if (value.includes("gameId=9001")) return new Response(game("9001", "99999", "12"));
      return new Response("", { status: 404 });
    });

    const preview = await collectSwissBasketballHistoricalPreview("71375", {
      scope: { federationId: "12", seasonIds: ["30"], leagueIds: ["6"] },
      dependencies: { fetch: fetchMock as typeof fetch },
    });

    expect(preview.summaries[0].namedSheetCount).toBe(0);
    expect(preview.summaries[0].establishedParticipationCount).toBe(0);
  });

  it("feeds Career from official totals and the separately counted named sheets", () => {
    const [stats] = mapOfficialBasketballStats([{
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
    }]);

    expect(stats).toMatchObject({
      coverage: "official_season",
      coverageLabel: "3 matchs officiels · 2 feuilles nominatives disponibles",
      career: {
        games: 3,
        points: { total: "15", average: "5" },
        minutes: null,
        fieldGoals: null,
      },
    });
  });
});
