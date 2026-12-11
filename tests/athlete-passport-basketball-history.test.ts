import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  BASKETBALL_HISTORY_LEGACY_SCOPE,
  collectSwissBasketballHistoricalPreview,
  discoverSwissBasketballHistoricalScope,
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
              <freeThrowPointsSuccessAv empty="false" sum="2"/>
              <freeThrowTrysAv empty="false" sum="4"/>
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
              <freeThrowPointsSuccessAv empty="true" sum="0"/>
              <freeThrowTrysAv empty="true" sum="0"/>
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

const schedule = (gameId: string, date = "2026-01-01") => `<basketplan>
  <GameRSS id="${gameId}" date="${date}">
    <homeTeam id="124" clubId="199" name="Club A"/>
    <guestTeam id="999" clubId="998" name="Club B"/>
  </GameRSS>
</basketplan>`;

const scheduleMany = (gameIds: string[], teamId: string) => `<basketplan>
  ${gameIds.map((gameId) => `<GameRSS id="${gameId}">
    <homeTeam id="${teamId}" clubId="199" name="Elfic Fribourg Génération"/>
    <guestTeam id="999" clubId="998" name="Club B"/>
  </GameRSS>`).join("")}
</basketplan>`;

const game = (gameId: string, playerId: string, points: string) => `<basketplan>
  <GameOverView gameId="${gameId}" federationId="12"/>
  <homeTeamRows>
    <PersonGameRow playerId="${playerId}" playerName="Exemple Alex" points="${points}" isStartLineup="true" eval="99"/>
  </homeTeamRows>
</basketplan>`;

const gameWithAttributes = (
  gameId: string,
  playerId: string,
  attributes: string,
) => `<basketplan>
  <GameOverView gameId="${gameId}" federationId="12"/>
  <homeTeamRows>
    <PersonGameRow playerId="${playerId}" playerName="Exemple Alex" ${attributes}/>
  </homeTeamRows>
</basketplan>`;

const historicalLnbXml = `<basketplan>
  <PersonOverView birthYear="2008" playerFamilyName="Benjak" playerFirstName="Mila">
    <PersonOverViewSeason seasonName="2024/2025">
      <PersonOverViewLeagueHolding gameCount="99" leagueHoldingName="Ancienne LNA" leagueName="SB League Women" teamName="Club A">
        <pointsAv sum="999"/>
        <leagueHoldingId id="92999"/>
        <leagueId id="6"/>
        <teamId id="124"/>
      </PersonOverViewLeagueHolding>
      <PersonOverViewLeagueHolding gameCount="18" leagueHoldingName="Preliminary phase" leagueName="NLB Women" teamName="Elfic Fribourg Génération">
        <minAv empty="true"/>
        <pointsAv average="9.3" empty="false" sum="168"/>
        <reboundsTotalAv empty="true"/>
        <assistsAv empty="true"/>
        <threePointsSuccessAv average="0.3" empty="false" sum="5"/>
        <leagueHoldingId id="9948"/>
        <leagueId id="7"/>
        <teamId id="1269"/>
      </PersonOverViewLeagueHolding>
      <PersonOverViewLeagueHolding gameCount="4" leagueHoldingName="Playoffs for the title" leagueName="NLB Women" teamName="Elfic Fribourg Génération">
        <minAv empty="true"/>
        <pointsAv average="2.2" empty="false" sum="9"/>
        <reboundsTotalAv empty="true"/>
        <assistsAv empty="true"/>
        <threePointsSuccessAv average="0.0" empty="true" sum="0"/>
        <leagueHoldingId id="10436"/>
        <leagueId id="7"/>
        <teamId id="1269"/>
      </PersonOverViewLeagueHolding>
      <seasonId id="29"/>
    </PersonOverViewSeason>
    <PersonOverViewSeason seasonName="2023/2024">
      <PersonOverViewLeagueHolding gameCount="19" leagueHoldingName="Preliminary phase" leagueName="NLB Women" teamName="Elfic Fribourg Génération">
        <minAv empty="true"/>
        <pointsAv average="7.4" empty="false" sum="141"/>
        <reboundsTotalAv empty="true"/>
        <assistsAv empty="true"/>
        <threePointsSuccessAv average="0.1" empty="false" sum="1"/>
        <leagueHoldingId id="9044"/>
        <leagueId id="7"/>
        <teamId id="1269"/>
      </PersonOverViewLeagueHolding>
      <PersonOverViewLeagueHolding gameCount="2" leagueHoldingName="Playoffs for the title" leagueName="NLB Women" teamName="Elfic Fribourg Génération">
        <minAv empty="true"/>
        <pointsAv average="5.5" empty="false" sum="11"/>
        <reboundsTotalAv empty="true"/>
        <assistsAv empty="true"/>
        <threePointsSuccessAv average="0.0" empty="true" sum="0"/>
        <leagueHoldingId id="9626"/>
        <leagueId id="7"/>
        <teamId id="1269"/>
      </PersonOverViewLeagueHolding>
      <seasonId id="28"/>
    </PersonOverViewSeason>
  </PersonOverView>
</basketplan>`;

const officialScopeIndexXml = `<basketplan>
  <LLHSTLeagues>
    <LLHSTLeague leagueName="Patrick Baumann Swiss Cup Women">
      <LLHSTLeagueHoldings>
        <LLHSTLeagueHolding>
          <LLHSTLeagueHoldingSeasonTeams>
            <LLHSTSeasonTeam gameCount="3" key="SeasonId: 30_TeamId: 124" seasonName="2025/2026">
              <seasonId id="30"/>
            </LLHSTSeasonTeam>
          </LLHSTLeagueHoldingSeasonTeams>
        </LLHSTLeagueHolding>
      </LLHSTLeagueHoldings>
      <leagueId id="165"/>
    </LLHSTLeague>
    <LLHSTLeague leagueName="U14F CSJR">
      <LLHSTLeagueHoldings>
        <LLHSTLeagueHolding>
          <LLHSTLeagueHoldingSeasonTeams>
            <LLHSTSeasonTeam gameCount="5" key="SeasonId: 26_TeamId: 6384" seasonName="2021/2022">
              <seasonId id="26"/>
            </LLHSTSeasonTeam>
          </LLHSTLeagueHoldingSeasonTeams>
        </LLHSTLeagueHolding>
      </LLHSTLeagueHoldings>
      <leagueId id="1100"/>
    </LLHSTLeague>
    <LLHSTLeague leagueName="Friendly Games">
      <LLHSTLeagueHoldings>
        <LLHSTLeagueHolding>
          <LLHSTLeagueHoldingSeasonTeams>
            <LLHSTSeasonTeam gameCount="2" key="SeasonId: 30_TeamId: 124" seasonName="2025/2026">
              <seasonId id="30"/>
            </LLHSTSeasonTeam>
          </LLHSTLeagueHoldingSeasonTeams>
        </LLHSTLeagueHolding>
      </LLHSTLeagueHoldings>
      <leagueId id="912"/>
    </LLHSTLeague>
    <LLHSTLeague leagueName="Ancienne catégorie">
      <LLHSTLeagueHoldings>
        <LLHSTLeagueHolding>
          <LLHSTLeagueHoldingSeasonTeams>
            <LLHSTSeasonTeam gameCount="4" key="SeasonId: 25_TeamId: 1" seasonName="2020/2021">
              <seasonId id="25"/>
            </LLHSTSeasonTeam>
          </LLHSTLeagueHoldingSeasonTeams>
        </LLHSTLeagueHolding>
      </LLHSTLeagueHoldings>
      <leagueId id="999"/>
    </LLHSTLeague>
  </LLHSTLeagues>
</basketplan>`;

describe("Player Passport basketball historical import", () => {
  it("discovers official identifiers since 2021-2022 and excludes friendlies", () => {
    const scope = discoverSwissBasketballHistoricalScope(officialScopeIndexXml);

    expect(scope.seasonIdsByLeagueId).toEqual({
      "165": ["30"],
      "1100": ["26"],
    });
    expect([...scope.gameCountByScope]).toEqual([
      ["30|165|124", 3],
      ["26|1100|6384", 5],
    ]);
  });

  it("keeps an explicit sum zero even when empty is true, and keeps an absent sum null", () => {
    const xml = personXml
      .replace('<pointsAv empty="false" sum="10"/>', '<pointsAv average="0.0" empty="true" sum="0"/>')
      .replace('<minAv empty="false" sum="20"/>', '<minAv empty="true"/>')
      .replace('<freeThrowPointsSuccessAv empty="false" sum="2"/>', '<freeThrowPointsSuccessAv empty="true" sum="0"/>')
      .replace('<twoPointsTryAv empty="false" sum="6"/>', '<twoPointsTryAv empty="true"/>');

    const [phase] = parseSwissBasketballHistoricalPhases(xml, {
      seasonIdsByLeagueId: { "6": ["30"] },
    });

    expect(phase.metrics.points).toBe(0);
    expect(phase.metrics.minutes).toBeNull();
    expect(phase.metrics.freeThrowsMade).toBe(0);
    expect(phase.metrics.twoPointsAttempted).toBeNull();
    expect(phase.metrics.fieldGoalsAttempted).toBeNull();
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
    expect(repository).toContain("athlete_passport_basketball_official_games");
    expect(repository).toContain("game_details_imported_at = EXCLUDED.game_details_imported_at");
    expect(repository).toContain("event_date::text AS event_date");
    expect(repository).toContain("await sql.transaction(queries)");
  });

  it("parses official phases using official identifiers rather than dates", () => {
    const phases = parseSwissBasketballHistoricalPhases(personXml, {
      seasonIdsByLeagueId: { "6": ["30"] },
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

  it("uses the official phase code to present EuroCup without hard-coding its league id", () => {
    const euroCupXml = personXml
      .replace(/leagueHoldingName="Phase régulière"/g, 'leagueHoldingName="ECW - Group A"')
      .replace(/leagueHoldingName="Playoffs"/g, 'leagueHoldingName="ECW - Knockout"')
      .replace(/leagueName="SB League Women"/g, 'leagueName="DNachw.ECL"');

    const phases = parseSwissBasketballHistoricalPhases(euroCupXml, {
      seasonIdsByLeagueId: { "6": ["30"] },
    });

    expect(phases.map((phase) => phase.competition)).toEqual([
      "EuroCup Women",
      "EuroCup Women",
    ]);
  });

  it("extends seasons 28 and 29 to LNB without widening the LNA scope", () => {
    const phases = parseSwissBasketballHistoricalPhases(
      historicalLnbXml,
      BASKETBALL_HISTORY_LEGACY_SCOPE,
    );

    expect(phases.map((phase) => [phase.seasonId, phase.leagueId])).toEqual([
      ["29", "7"],
      ["29", "7"],
      ["28", "7"],
      ["28", "7"],
    ]);
  });

  it("aggregates Mila's older LNB seasons while preserving unavailable details", async () => {
    const gamesByHolding = new Map([
      ["9948", Array.from({ length: 18 }, (_, index) => `9948-${index + 1}`)],
      ["10436", Array.from({ length: 4 }, (_, index) => `10436-${index + 1}`)],
      ["9044", Array.from({ length: 19 }, (_, index) => `9044-${index + 1}`)],
      ["9626", Array.from({ length: 2 }, (_, index) => `9626-${index + 1}`)],
    ]);
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const value = String(url);
      if (value.includes("showPersonStatisticOverView")) return new Response(historicalLnbXml);
      const holdingId = value.match(/leagueHoldingId=(\d+)/)?.[1];
      if (holdingId && gamesByHolding.has(holdingId)) {
        return new Response(scheduleMany(gamesByHolding.get(holdingId) ?? [], "1269"));
      }
      const gameId = value.match(/gameId=([^&]+)/)?.[1];
      if (gameId) return new Response(game(decodeURIComponent(gameId), "71375", "1"));
      return new Response("", { status: 404 });
    });

    const preview = await collectSwissBasketballHistoricalPreview("71375", {
      scope: BASKETBALL_HISTORY_LEGACY_SCOPE,
      dependencies: { fetch: fetchMock as typeof fetch },
    });

    expect(preview.summaries).toMatchObject([
      {
        seasonId: "29",
        leagueId: "7",
        officialGameCount: 22,
        namedSheetCount: 22,
        establishedParticipationCount: 22,
        metrics: {
          points: { total: 177 },
          minutes: { total: null, average: null },
          rebounds: { total: null, average: null },
          assists: { total: null, average: null },
          fieldGoalsMade: { total: null, average: null },
          fieldGoalsAttempted: { total: null, average: null },
        },
      },
      {
        seasonId: "28",
        leagueId: "7",
        officialGameCount: 21,
        namedSheetCount: 21,
        establishedParticipationCount: 21,
        metrics: {
          points: { total: 152 },
          minutes: { total: null, average: null },
          rebounds: { total: null, average: null },
          assists: { total: null, average: null },
          fieldGoalsMade: { total: null, average: null },
          fieldGoalsAttempted: { total: null, average: null },
        },
      },
    ]);
  });

  it("merges regular season and playoffs while preserving missing values", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const value = String(url);
      if (value.includes("showPersonStatisticOverView")) return new Response(personXml);
      if (value.includes("leagueHoldingId=100")) return new Response(schedule("9001", "2025-10-10"));
      if (value.includes("leagueHoldingId=101")) return new Response(schedule("9002", "2026-04-12"));
      if (value.includes("gameId=9001")) return new Response(game("9001", "71375", "5"));
      if (value.includes("gameId=9002")) return new Response(game("9002", "71375", "0"));
      return new Response("", { status: 404 });
    });

    const preview = await collectSwissBasketballHistoricalPreview("71375", {
      scope: { federationId: "12", seasonIdsByLeagueId: { "6": ["30"] } },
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
      sourceScopeGameCount: null,
      namedSheetCount: 2,
      establishedParticipationCount: 1,
      phases: [
        { leagueHoldingId: "100", officialGameCount: 2 },
        { leagueHoldingId: "101", officialGameCount: 1 },
      ],
      games: [
        {
          gameId: "9001",
          date: "2025-10-10",
          opponent: "Club B",
          side: "home",
          points: 5,
          participationStatus: "established",
          participationEvidence: { field: "points", value: 5 },
        },
        {
          gameId: "9002",
          date: "2026-04-12",
          opponent: "Club B",
          side: "home",
          points: 0,
          participationStatus: "not_established",
          participationEvidence: null,
        },
      ],
      metrics: {
        points: { total: 15, average: 5 },
        minutes: { total: null, average: null },
        blocks: { total: 0, average: 0 },
        fieldGoalsMade: { total: 6, average: 2 },
        fieldGoalsAttempted: { total: 13, average: 13 / 3 },
        twoPointsMade: { total: 4, average: 4 / 3 },
        twoPointsAttempted: { total: 9, average: 3 },
        threePointsMade: { total: 2, average: 2 / 3 },
        threePointsAttempted: { total: 4, average: 4 / 3 },
        freeThrowsMade: { total: 2, average: 2 / 3 },
        freeThrowsAttempted: { total: 4, average: 4 / 3 },
      },
    });
  });

  it("re-reads only the rolling window while retaining discovered current scopes", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const value = String(url);
      if (value.includes("showPersonStatisticOverView")) return new Response(personXml);
      if (value.includes("leagueHoldingId=100")) {
        return new Response(`${schedule("9001", "2026-10-01").replace("</basketplan>", "")}
          <GameRSS id="9003" date="2026-11-20">
            <homeTeam id="124" clubId="199" name="Club A"/>
            <guestTeam id="999" clubId="998" name="Club B"/>
          </GameRSS>
        </basketplan>`);
      }
      if (value.includes("leagueHoldingId=101")) return new Response("<basketplan></basketplan>");
      if (value.includes("gameId=9003")) return new Response(game("9003", "71375", "0"));
      return new Response("", { status: 404 });
    });

    const preview = await collectSwissBasketballHistoricalPreview("71375", {
      scope: { federationId: "12", seasonIdsByLeagueId: { "6": ["30"] } },
      lookbackDays: 30,
      dependencies: {
        fetch: fetchMock as typeof fetch,
        now: () => new Date("2026-12-08T08:00:00.000Z"),
      },
    });

    expect(preview.inspectedGameIds).toEqual(["9003"]);
    expect(preview.summaries[0].games).toEqual([
      expect.objectContaining({
        gameId: "9003",
        points: 0,
        participationStatus: "not_established",
      }),
    ]);
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("gameId=9001"),
      expect.anything(),
    );
  });

  it("keeps explicit zero and absent points distinct when another official field proves participation", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const value = String(url);
      if (value.includes("showPersonStatisticOverView")) return new Response(personXml);
      if (value.includes("leagueHoldingId=100")) {
        return new Response(`<basketplan>
          <GameRSS id="9101" date="2025-11-01">
            <homeTeam id="124" name="Club A"/>
            <guestTeam id="998" name="Club Zero"/>
          </GameRSS>
          <GameRSS id="9102" date="2025-12-01">
            <homeTeam id="124" name="Club A"/>
            <guestTeam id="997" name="Club Null"/>
          </GameRSS>
        </basketplan>`);
      }
      if (value.includes("leagueHoldingId=101")) return new Response("<basketplan/>");
      if (value.includes("gameId=9101")) {
        return new Response(gameWithAttributes(
          "9101",
          "71375",
          'points="0" min="12" reboundsTotal="0" assists="3" recapturedBalles="1" blocks="0" twoPointsSuccess="2" threePointsSuccess="1" twoPointsTry="4" threePointsTry="2" freeThrowPointsSuccess="0" freeThrowTrys="0" isStartLineup="false" eval="0"',
        ));
      }
      if (value.includes("gameId=9102")) {
        return new Response(gameWithAttributes(
          "9102",
          "71375",
          'min="8" isStartLineup="true" eval="99"',
        ));
      }
      return new Response("", { status: 404 });
    });

    const preview = await collectSwissBasketballHistoricalPreview("71375", {
      scope: { federationId: "12", seasonIdsByLeagueId: { "6": ["30"] } },
      dependencies: { fetch: fetchMock as typeof fetch },
    });

    expect(preview.summaries[0].games).toMatchObject([
      {
        gameId: "9101",
        minutes: 12,
        points: 0,
        rebounds: 0,
        assists: 3,
        steals: 1,
        blocks: 0,
        fieldGoalsMade: 3,
        fieldGoalsAttempted: 6,
        twoPointsMade: 2,
        twoPointsAttempted: 4,
        threePointsMade: 1,
        threePointsAttempted: 2,
        freeThrowsMade: 0,
        freeThrowsAttempted: 0,
        participationStatus: "established",
        participationEvidence: { field: "min", value: 12 },
      },
      {
        gameId: "9102",
        minutes: 8,
        points: null,
        rebounds: null,
        assists: null,
        steals: null,
        blocks: null,
        fieldGoalsMade: null,
        fieldGoalsAttempted: null,
        twoPointsMade: null,
        twoPointsAttempted: null,
        threePointsMade: null,
        threePointsAttempted: null,
        freeThrowsMade: null,
        freeThrowsAttempted: null,
        participationStatus: "established",
        participationEvidence: { field: "min", value: 8 },
      },
    ]);
    expect(mapOfficialBasketballStats(preview.summaries)[0].gameDetails?.games).toMatchObject([
      {
        gameId: "9101",
        minutes: 12,
        points: 0,
        rebounds: 0,
        assists: 3,
        steals: 1,
        blocks: 0,
        fieldGoalsMade: 3,
        fieldGoalsAttempted: 6,
        twoPointsMade: 2,
        twoPointsAttempted: 4,
        threePointsMade: 1,
        threePointsAttempted: 2,
        freeThrowsMade: 0,
        freeThrowsAttempted: 0,
      },
      {
        gameId: "9102",
        minutes: 8,
        points: null,
        rebounds: null,
        assists: null,
        steals: null,
        blocks: null,
        fieldGoalsMade: null,
        fieldGoalsAttempted: null,
        twoPointsMade: null,
        twoPointsAttempted: null,
        threePointsMade: null,
        threePointsAttempted: null,
        freeThrowsMade: null,
        freeThrowsAttempted: null,
      },
    ]);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("gameId=910"))).toHaveLength(2);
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
      scope: { federationId: "12", seasonIdsByLeagueId: { "6": ["30"] } },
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
      games: [{
        gameId: "9001",
        seasonId: "30",
        season: "2025/2026",
        leagueId: "6",
        competition: "SB League Women",
        leagueHoldingId: "100",
        teamId: "124",
        team: "Club A",
        date: "2025-10-10",
        opponentTeamId: "999",
        opponent: "Club B",
        side: "home",
        namedOnSheet: true,
        participationStatus: "established",
        participationEvidence: { field: "points", value: 5 },
        points: 5,
      }, {
        gameId: "9002",
        seasonId: "30",
        season: "2025/2026",
        leagueId: "6",
        competition: "SB League Women",
        leagueHoldingId: "100",
        teamId: "124",
        team: "Club A",
        date: "2025-10-20",
        opponentTeamId: "998",
        opponent: "Club C",
        side: "away",
        namedOnSheet: true,
        participationStatus: "not_established",
        participationEvidence: null,
        points: 0,
      }],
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
        points: { total: "15", average: "5,0" },
        minutes: null,
        fieldGoals: null,
      },
      gameDetails: {
        establishedParticipationCount: 1,
        namedWithoutEstablishedParticipationCount: 1,
        games: [{
          gameId: "9001",
          date: "2025-10-10",
          opponent: "Club B",
          side: "home",
          points: 5,
        }],
      },
    });
  });

  it("keeps the official index gap visible for partial coverage", () => {
    const [stats] = mapOfficialBasketballStats([{
      seasonId: "27",
      season: "2022/2023",
      leagueId: "1583",
      competition: "DU16CSJC-22/23",
      teamId: "6568",
      team: "Marin Basket",
      officialGameCount: 26,
      scheduledGameCount: 26,
      sourceScopeGameCount: 21,
      namedSheetCount: 26,
      establishedParticipationCount: 21,
      sourceCoverage: "partial",
      phases: [],
      games: [],
      metrics: {
        minutes: { total: null, average: null },
        points: { total: 527, average: 527 / 26 },
        rebounds: { total: null, average: null },
        assists: { total: null, average: null },
        steals: { total: null, average: null },
        blocks: { total: null, average: null },
        fieldGoalsMade: { total: null, average: null },
        fieldGoalsAttempted: { total: null, average: null },
      },
    }]);

    expect(stats.coverageLabel).toContain(
      "couverture officielle partielle · index 21 / détail 26",
    );
    expect(stats.career.games).toBe(26);
  });
});
