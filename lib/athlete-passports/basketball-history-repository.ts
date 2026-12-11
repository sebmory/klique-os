import { createContentStorageClient } from "@/lib/content-storage/db";
import {
  hashBasketballHistoricalGame,
  hashBasketballHistoricalSummary,
} from "@/lib/athlete-passports/swiss-basketball-history";
import type {
  AthletePassportBasketballHistoricalGame,
  AthletePassportBasketballHistoricalPreview,
  AthletePassportBasketballHistoricalSummary,
  AthletePassportBasketballOfficialBinding,
} from "@/types/athlete-passport";

type SummaryRow = {
  season_id: string;
  season_name: string;
  league_id: string;
  league_name: string;
  team_id: string;
  team_name: string;
  official_game_count: number | string;
  named_sheet_count: number | string;
  established_participation_count: number | string;
  phases: AthletePassportBasketballHistoricalSummary["phases"] | string;
  metrics: AthletePassportBasketballHistoricalSummary["metrics"] | string;
  game_details_imported_at: string | Date | null;
};

type GameRow = {
  game_id: string;
  season_id: string;
  season_name: string;
  league_id: string;
  league_name: string;
  league_holding_id: string;
  team_id: string;
  team_name: string;
  event_date: string | Date | null;
  opponent_team_id: string | null;
  opponent_name: string;
  side: AthletePassportBasketballHistoricalGame["side"];
  named_on_sheet: boolean;
  participation_status: AthletePassportBasketballHistoricalGame["participationStatus"];
  participation_evidence:
    | AthletePassportBasketballHistoricalGame["participationEvidence"]
    | string;
  minutes: number | string | null;
  points: number | string | null;
  rebounds: number | string | null;
  assists: number | string | null;
  steals: number | string | null;
  blocks: number | string | null;
  field_goals_made: number | string | null;
  field_goals_attempted: number | string | null;
  two_points_made: number | string | null;
  two_points_attempted: number | string | null;
  three_points_made: number | string | null;
  three_points_attempted: number | string | null;
  free_throws_made: number | string | null;
  free_throws_attempted: number | string | null;
};

const jsonValue = <T>(value: T | string): T =>
  typeof value === "string" ? JSON.parse(value) as T : value;

const dateValue = (value: string | Date | null): string | null => {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
};

const scopeKey = (value: {
  seasonId: string;
  leagueId: string;
  teamId: string;
}): string => `${value.seasonId}\u0000${value.leagueId}\u0000${value.teamId}`;

export const AthletePassportBasketballHistoryRepository = {
  async listSummaries(
    workspaceId: string,
    athleteId: string,
  ): Promise<AthletePassportBasketballHistoricalSummary[]> {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        season_id, season_name, league_id, league_name, team_id, team_name,
        official_game_count, named_sheet_count, established_participation_count,
        phases, metrics, game_details_imported_at
      FROM athlete_passport_basketball_official_summaries
      WHERE workspace_id = $1 AND athlete_id = $2
      ORDER BY season_id DESC, league_id, team_id
    `, [workspaceId, athleteId]) as SummaryRow[];
    const gameRows = await sql.query(`
      SELECT
        game_id, season_id, season_name, league_id, league_name, league_holding_id,
        team_id, team_name, event_date::text AS event_date,
        opponent_team_id, opponent_name, side,
        named_on_sheet, participation_status, participation_evidence,
        minutes, points, rebounds, assists, steals, blocks,
        field_goals_made, field_goals_attempted,
        two_points_made, two_points_attempted,
        three_points_made, three_points_attempted,
        free_throws_made, free_throws_attempted
      FROM athlete_passport_basketball_official_games
      WHERE workspace_id = $1 AND athlete_id = $2
      ORDER BY event_date ASC NULLS LAST, game_id
    `, [workspaceId, athleteId]) as GameRow[];
    const gamesByScope = new Map<string, AthletePassportBasketballHistoricalGame[]>();
    for (const row of gameRows) {
      const game: AthletePassportBasketballHistoricalGame = {
        gameId: row.game_id,
        seasonId: row.season_id,
        season: row.season_name,
        leagueId: row.league_id,
        competition: row.league_name,
        leagueHoldingId: row.league_holding_id,
        teamId: row.team_id,
        team: row.team_name,
        date: dateValue(row.event_date),
        opponentTeamId: row.opponent_team_id,
        opponent: row.opponent_name,
        side: row.side,
        namedOnSheet: row.named_on_sheet as true,
        participationStatus: row.participation_status,
        participationEvidence: row.participation_evidence === null
          ? null
          : jsonValue(row.participation_evidence),
        minutes: row.minutes === null ? null : Number(row.minutes),
        points: row.points === null ? null : Number(row.points),
        rebounds: row.rebounds === null ? null : Number(row.rebounds),
        assists: row.assists === null ? null : Number(row.assists),
        steals: row.steals === null ? null : Number(row.steals),
        blocks: row.blocks === null ? null : Number(row.blocks),
        fieldGoalsMade: row.field_goals_made === null
          ? null
          : Number(row.field_goals_made),
        fieldGoalsAttempted: row.field_goals_attempted === null
          ? null
          : Number(row.field_goals_attempted),
        twoPointsMade: row.two_points_made === null ? null : Number(row.two_points_made),
        twoPointsAttempted: row.two_points_attempted === null
          ? null
          : Number(row.two_points_attempted),
        threePointsMade: row.three_points_made === null
          ? null
          : Number(row.three_points_made),
        threePointsAttempted: row.three_points_attempted === null
          ? null
          : Number(row.three_points_attempted),
        freeThrowsMade: row.free_throws_made === null ? null : Number(row.free_throws_made),
        freeThrowsAttempted: row.free_throws_attempted === null
          ? null
          : Number(row.free_throws_attempted),
      };
      const key = scopeKey(game);
      gamesByScope.set(key, [...(gamesByScope.get(key) ?? []), game]);
    }
    return rows.map((row) => {
      const phases = jsonValue(row.phases);
      const officialGameCount = Number(row.official_game_count);
      const hasScheduledGameCount = phases.some(
        (phase) => phase.scheduledGameCount !== undefined,
      );
      const scheduledGameCount = hasScheduledGameCount
        ? phases.reduce((sum, phase) => sum + (phase.scheduledGameCount ?? 0), 0)
        : undefined;
      const coveragePhase = phases.find(
        (phase) => phase.sourceScopeGameCount !== undefined,
      );
      const sourceScopeGameCount = coveragePhase?.sourceScopeGameCount;
      return {
        seasonId: row.season_id,
        season: row.season_name,
        leagueId: row.league_id,
        competition: row.league_name,
        teamId: row.team_id,
        team: row.team_name,
        officialGameCount,
        scheduledGameCount,
        sourceScopeGameCount,
        namedSheetCount: Number(row.named_sheet_count),
        establishedParticipationCount: Number(row.established_participation_count),
        sourceCoverage: coveragePhase === undefined
          ? undefined
          : sourceScopeGameCount === null
            ? "unverified"
            : sourceScopeGameCount === officialGameCount
              && scheduledGameCount !== undefined
              && scheduledGameCount >= officialGameCount
              ? "verified"
              : "partial",
        phases,
        games: row.game_details_imported_at === null
          ? null
          : gamesByScope.get(scopeKey({
              seasonId: row.season_id,
              leagueId: row.league_id,
              teamId: row.team_id,
            })) ?? [],
        metrics: jsonValue(row.metrics),
      };
    });
  },

  async saveConfirmedImport(input: {
    workspaceId: string;
    athleteId: string;
    actorClerkUserId: string;
    preview: AthletePassportBasketballHistoricalPreview;
    confirmedBinding: AthletePassportBasketballOfficialBinding;
  }): Promise<void> {
    if (input.preview.summaries.length === 0) {
      throw new Error("Aucun bilan officiel à enregistrer.");
    }
    if (input.preview.summaries.some((summary) => !Array.isArray(summary.games))) {
      throw new Error("Les détails des rencontres doivent être collectés avant l’enregistrement.");
    }
    const sql = createContentStorageClient();
    const queries = [
      sql.query(`
        INSERT INTO athlete_passport_basketball_official_bindings (
          workspace_id, athlete_id, official_person_id, official_name,
          confirmed_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5::timestamptz, NOW())
        ON CONFLICT (workspace_id, athlete_id) DO UPDATE
        SET official_person_id = EXCLUDED.official_person_id,
            official_name = EXCLUDED.official_name,
            confirmed_at = EXCLUDED.confirmed_at,
            updated_at = NOW()
      `, [
        input.workspaceId,
        input.athleteId,
        input.confirmedBinding.officialPersonId,
        input.confirmedBinding.officialName,
        input.confirmedBinding.confirmedAt,
      ]),
      sql.query(`
        DELETE FROM athlete_passport_basketball_official_summaries
        WHERE workspace_id = $1
          AND athlete_id = $2
          AND (season_id, league_id, team_id) IN (
            SELECT scope.season_id, scope.league_id, scope.team_id
            FROM jsonb_to_recordset($3::jsonb) AS scope(
              season_id TEXT,
              league_id TEXT,
              team_id TEXT
            )
          )
      `, [
        input.workspaceId,
        input.athleteId,
        JSON.stringify(input.preview.summaries.map((summary) => ({
          season_id: summary.seasonId,
          league_id: summary.leagueId,
          team_id: summary.teamId,
        }))),
      ]),
      ...input.preview.summaries.map((summary) => sql.query(`
        INSERT INTO athlete_passport_basketball_official_summaries (
          workspace_id, athlete_id, official_person_id,
          season_id, season_name, league_id, league_name, team_id, team_name,
          official_game_count, named_sheet_count, established_participation_count,
          phases, metrics, game_details_imported_at, source_url, source_hash,
          imported_by_clerk_user_id, imported_at
        ) VALUES (
          $1, $2, $3,
          $4, $5, $6, $7, $8, $9,
          $10, $11, $12,
          $13::jsonb, $14::jsonb, NOW(), $15, $16,
          $17, NOW()
        )
        ON CONFLICT (workspace_id, athlete_id, season_id, league_id, team_id) DO UPDATE
        SET official_person_id = EXCLUDED.official_person_id,
            season_name = EXCLUDED.season_name,
            league_name = EXCLUDED.league_name,
            team_name = EXCLUDED.team_name,
            official_game_count = EXCLUDED.official_game_count,
            named_sheet_count = EXCLUDED.named_sheet_count,
            established_participation_count = EXCLUDED.established_participation_count,
            phases = EXCLUDED.phases,
            metrics = EXCLUDED.metrics,
            game_details_imported_at = EXCLUDED.game_details_imported_at,
            source_url = EXCLUDED.source_url,
            source_hash = EXCLUDED.source_hash,
            imported_by_clerk_user_id = EXCLUDED.imported_by_clerk_user_id,
            imported_at = NOW()
      `, [
        input.workspaceId,
        input.athleteId,
        input.preview.officialPersonId,
        summary.seasonId,
        summary.season,
        summary.leagueId,
        summary.competition,
        summary.teamId,
        summary.team,
        summary.officialGameCount,
        summary.namedSheetCount,
        summary.establishedParticipationCount,
        JSON.stringify(summary.phases),
        JSON.stringify(summary.metrics),
        input.preview.sourceUrl,
        hashBasketballHistoricalSummary(summary),
        input.actorClerkUserId,
      ])),
      ...input.preview.summaries.flatMap((summary) => (summary.games ?? []).map((game) =>
        sql.query(`
          INSERT INTO athlete_passport_basketball_official_games (
            workspace_id, athlete_id, official_person_id, game_id,
            season_id, season_name, league_id, league_name, league_holding_id,
            team_id, team_name, event_date, opponent_team_id, opponent_name, side,
            named_on_sheet, participation_status, participation_evidence,
            minutes, points, rebounds, assists, steals, blocks,
            field_goals_made, field_goals_attempted,
            two_points_made, two_points_attempted,
            three_points_made, three_points_attempted,
            free_throws_made, free_throws_attempted,
            source_url, source_hash, imported_by_clerk_user_id, imported_at
          ) VALUES (
            $1, $2, $3, $4,
            $5, $6, $7, $8, $9,
            $10, $11, $12::date, $13, $14, $15,
            $16, $17, $18::jsonb,
            $19, $20, $21, $22, $23, $24,
            $25, $26,
            $27, $28, $29, $30, $31, $32,
            $33, $34, $35, NOW()
          )
          ON CONFLICT (workspace_id, athlete_id, game_id) DO UPDATE
          SET official_person_id = EXCLUDED.official_person_id,
              season_id = EXCLUDED.season_id,
              season_name = EXCLUDED.season_name,
              league_id = EXCLUDED.league_id,
              league_name = EXCLUDED.league_name,
              league_holding_id = EXCLUDED.league_holding_id,
              team_id = EXCLUDED.team_id,
              team_name = EXCLUDED.team_name,
              event_date = EXCLUDED.event_date,
              opponent_team_id = EXCLUDED.opponent_team_id,
              opponent_name = EXCLUDED.opponent_name,
              side = EXCLUDED.side,
              named_on_sheet = EXCLUDED.named_on_sheet,
              participation_status = EXCLUDED.participation_status,
              participation_evidence = EXCLUDED.participation_evidence,
              minutes = EXCLUDED.minutes,
              points = EXCLUDED.points,
              rebounds = EXCLUDED.rebounds,
              assists = EXCLUDED.assists,
              steals = EXCLUDED.steals,
              blocks = EXCLUDED.blocks,
              field_goals_made = EXCLUDED.field_goals_made,
              field_goals_attempted = EXCLUDED.field_goals_attempted,
              two_points_made = EXCLUDED.two_points_made,
              two_points_attempted = EXCLUDED.two_points_attempted,
              three_points_made = EXCLUDED.three_points_made,
              three_points_attempted = EXCLUDED.three_points_attempted,
              free_throws_made = EXCLUDED.free_throws_made,
              free_throws_attempted = EXCLUDED.free_throws_attempted,
              source_url = EXCLUDED.source_url,
              source_hash = EXCLUDED.source_hash,
              imported_by_clerk_user_id = EXCLUDED.imported_by_clerk_user_id,
              imported_at = NOW()
        `, [
          input.workspaceId,
          input.athleteId,
          input.preview.officialPersonId,
          game.gameId,
          game.seasonId,
          game.season,
          game.leagueId,
          game.competition,
          game.leagueHoldingId,
          game.teamId,
          game.team,
          game.date,
          game.opponentTeamId,
          game.opponent,
          game.side,
          game.namedOnSheet,
          game.participationStatus,
          game.participationEvidence === null
            ? null
            : JSON.stringify(game.participationEvidence),
          game.minutes,
          game.points,
          game.rebounds,
          game.assists,
          game.steals,
          game.blocks,
          game.fieldGoalsMade,
          game.fieldGoalsAttempted,
          game.twoPointsMade,
          game.twoPointsAttempted,
          game.threePointsMade,
          game.threePointsAttempted,
          game.freeThrowsMade,
          game.freeThrowsAttempted,
          `https://swiss.basketball/basketplan/showGameOverview.do?lang=fr&xmlView=rss&gameId=${encodeURIComponent(game.gameId)}`,
          hashBasketballHistoricalGame(game),
          input.actorClerkUserId,
        ])
      )),
    ];
    await sql.transaction(queries);
  },

  async saveAutomaticRefresh(input: {
    workspaceId: string;
    athleteId: string;
    actorClerkUserId: string;
    preview: AthletePassportBasketballHistoricalPreview;
    confirmedBinding: AthletePassportBasketballOfficialBinding;
  }): Promise<{ createdCount: number; correctedCount: number }> {
    const inspectedGameIds = input.preview.inspectedGameIds ?? [];
    if (input.preview.summaries.length === 0) {
      throw new Error("Aucun périmètre officiel n’a été découvert.");
    }
    if (input.preview.summaries.some((summary) => !Array.isArray(summary.games))) {
      throw new Error("Les détails récents doivent être collectés avant l’actualisation.");
    }
    if (
      input.preview.officialPersonId !== input.confirmedBinding.officialPersonId
    ) {
      throw new Error("La source ne correspond plus au rattachement officiel confirmé.");
    }
    const sql = createContentStorageClient();
    const existingRows = await sql.query(`
      SELECT game_id, source_hash
      FROM athlete_passport_basketball_official_games
      WHERE workspace_id = $1 AND athlete_id = $2 AND game_id = ANY($3::text[])
    `, [input.workspaceId, input.athleteId, inspectedGameIds]) as Array<{
      game_id: string;
      source_hash: string;
    }>;
    const existingHashes = new Map(existingRows.map((row) => [row.game_id, row.source_hash]));
    const collectedGames = input.preview.summaries.flatMap((summary) => summary.games ?? []);
    const collectedIds = new Set(collectedGames.map((game) => game.gameId));
    const createdCount = collectedGames.filter((game) => !existingHashes.has(game.gameId)).length;
    const correctedCount = collectedGames.filter((game) => {
      const previous = existingHashes.get(game.gameId);
      return previous !== undefined && previous !== hashBasketballHistoricalGame(game);
    }).length + existingRows.filter((row) => !collectedIds.has(row.game_id)).length;

    const queries = [
      sql.query(`
        INSERT INTO athlete_passport_basketball_official_bindings (
          workspace_id, athlete_id, official_person_id, official_name, confirmed_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5::timestamptz, NOW())
        ON CONFLICT (workspace_id, athlete_id) DO UPDATE
        SET official_person_id = EXCLUDED.official_person_id,
            official_name = EXCLUDED.official_name,
            confirmed_at = EXCLUDED.confirmed_at,
            updated_at = NOW()
      `, [
        input.workspaceId,
        input.athleteId,
        input.confirmedBinding.officialPersonId,
        input.preview.officialName,
        input.confirmedBinding.confirmedAt,
      ]),
      ...input.preview.summaries.map((summary) => sql.query(`
        INSERT INTO athlete_passport_basketball_official_summaries (
          workspace_id, athlete_id, official_person_id,
          season_id, season_name, league_id, league_name, team_id, team_name,
          official_game_count, named_sheet_count, established_participation_count,
          phases, metrics, game_details_imported_at, source_url, source_hash,
          imported_by_clerk_user_id, imported_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 0,
          $11::jsonb, $12::jsonb, NOW(), $13, $14, $15, NOW()
        )
        ON CONFLICT (workspace_id, athlete_id, season_id, league_id, team_id) DO UPDATE
        SET season_name = EXCLUDED.season_name,
            league_name = EXCLUDED.league_name,
            team_name = EXCLUDED.team_name,
            official_game_count = EXCLUDED.official_game_count,
            phases = EXCLUDED.phases,
            metrics = EXCLUDED.metrics,
            source_url = EXCLUDED.source_url,
            source_hash = EXCLUDED.source_hash,
            imported_by_clerk_user_id = EXCLUDED.imported_by_clerk_user_id,
            imported_at = NOW()
      `, [
        input.workspaceId, input.athleteId, input.preview.officialPersonId,
        summary.seasonId, summary.season, summary.leagueId, summary.competition,
        summary.teamId, summary.team, summary.officialGameCount,
        JSON.stringify(summary.phases), JSON.stringify(summary.metrics),
        input.preview.sourceUrl, hashBasketballHistoricalSummary(summary),
        input.actorClerkUserId,
      ])),
      sql.query(`
        DELETE FROM athlete_passport_basketball_official_games
        WHERE workspace_id = $1 AND athlete_id = $2
          AND game_id = ANY($3::text[])
          AND NOT (game_id = ANY($4::text[]))
      `, [input.workspaceId, input.athleteId, inspectedGameIds, [...collectedIds]]),
      ...collectedGames.map((game) => sql.query(`
        INSERT INTO athlete_passport_basketball_official_games (
          workspace_id, athlete_id, official_person_id, game_id,
          season_id, season_name, league_id, league_name, league_holding_id,
          team_id, team_name, event_date, opponent_team_id, opponent_name, side,
          named_on_sheet, participation_status, participation_evidence,
          minutes, points, rebounds, assists, steals, blocks,
          field_goals_made, field_goals_attempted,
          two_points_made, two_points_attempted, three_points_made, three_points_attempted,
          free_throws_made, free_throws_attempted,
          source_url, source_hash, imported_by_clerk_user_id, imported_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::date,$13,$14,$15,$16,$17,$18::jsonb,
          $19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,NOW()
        )
        ON CONFLICT (workspace_id, athlete_id, game_id) DO UPDATE SET
          season_id=EXCLUDED.season_id, season_name=EXCLUDED.season_name,
          league_id=EXCLUDED.league_id, league_name=EXCLUDED.league_name,
          league_holding_id=EXCLUDED.league_holding_id, team_id=EXCLUDED.team_id,
          team_name=EXCLUDED.team_name, event_date=EXCLUDED.event_date,
          opponent_team_id=EXCLUDED.opponent_team_id, opponent_name=EXCLUDED.opponent_name,
          side=EXCLUDED.side, participation_status=EXCLUDED.participation_status,
          participation_evidence=EXCLUDED.participation_evidence,
          minutes=EXCLUDED.minutes, points=EXCLUDED.points, rebounds=EXCLUDED.rebounds,
          assists=EXCLUDED.assists, steals=EXCLUDED.steals, blocks=EXCLUDED.blocks,
          field_goals_made=EXCLUDED.field_goals_made,
          field_goals_attempted=EXCLUDED.field_goals_attempted,
          two_points_made=EXCLUDED.two_points_made,
          two_points_attempted=EXCLUDED.two_points_attempted,
          three_points_made=EXCLUDED.three_points_made,
          three_points_attempted=EXCLUDED.three_points_attempted,
          free_throws_made=EXCLUDED.free_throws_made,
          free_throws_attempted=EXCLUDED.free_throws_attempted,
          source_url=EXCLUDED.source_url, source_hash=EXCLUDED.source_hash,
          imported_by_clerk_user_id=EXCLUDED.imported_by_clerk_user_id, imported_at=NOW()
      `, [
        input.workspaceId, input.athleteId, input.preview.officialPersonId, game.gameId,
        game.seasonId, game.season, game.leagueId, game.competition, game.leagueHoldingId,
        game.teamId, game.team, game.date, game.opponentTeamId, game.opponent, game.side,
        game.namedOnSheet, game.participationStatus,
        game.participationEvidence === null ? null : JSON.stringify(game.participationEvidence),
        game.minutes, game.points, game.rebounds, game.assists, game.steals, game.blocks,
        game.fieldGoalsMade, game.fieldGoalsAttempted,
        game.twoPointsMade, game.twoPointsAttempted, game.threePointsMade,
        game.threePointsAttempted, game.freeThrowsMade, game.freeThrowsAttempted,
        gameUrlFor(game.gameId), hashBasketballHistoricalGame(game), input.actorClerkUserId,
      ])),
      sql.query(`
        UPDATE athlete_passport_basketball_official_summaries summary
        SET named_sheet_count = (
              SELECT COUNT(*)::integer
              FROM athlete_passport_basketball_official_games game
              WHERE game.workspace_id = summary.workspace_id
                AND game.athlete_id = summary.athlete_id
                AND game.season_id = summary.season_id
                AND game.league_id = summary.league_id
                AND game.team_id = summary.team_id
            ),
            established_participation_count = (
              SELECT COUNT(*)::integer
              FROM athlete_passport_basketball_official_games game
              WHERE game.workspace_id = summary.workspace_id
                AND game.athlete_id = summary.athlete_id
                AND game.season_id = summary.season_id
                AND game.league_id = summary.league_id
                AND game.team_id = summary.team_id
                AND game.participation_status = 'established'
            ),
            game_details_imported_at = NOW()
        WHERE summary.workspace_id = $1 AND summary.athlete_id = $2
          AND (summary.season_id, summary.league_id, summary.team_id) IN (
            SELECT scope.season_id, scope.league_id, scope.team_id
            FROM jsonb_to_recordset($3::jsonb) AS scope(
              season_id TEXT,
              league_id TEXT,
              team_id TEXT
            )
          )
      `, [
        input.workspaceId,
        input.athleteId,
        JSON.stringify(input.preview.summaries.map((summary) => ({
          season_id: summary.seasonId,
          league_id: summary.leagueId,
          team_id: summary.teamId,
        }))),
      ]),
    ];
    await sql.transaction(queries);
    return { createdCount, correctedCount };
  },
};

const gameUrlFor = (gameId: string): string =>
  `https://swiss.basketball/basketplan/showGameOverview.do?lang=fr&xmlView=rss&gameId=${encodeURIComponent(gameId)}`;

export const isBasketballHistorySchemaMissingError = (error: unknown): boolean => {
  const candidate = error as { code?: unknown; message?: unknown };
  return candidate?.code === "42P01"
    && typeof candidate.message === "string"
    && candidate.message.includes("athlete_passport_basketball_");
};
