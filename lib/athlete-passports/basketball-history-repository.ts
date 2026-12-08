import { createContentStorageClient } from "@/lib/content-storage/db";
import { hashBasketballHistoricalSummary } from "@/lib/athlete-passports/swiss-basketball-history";
import type {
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
};

const jsonValue = <T>(value: T | string): T =>
  typeof value === "string" ? JSON.parse(value) as T : value;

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
        phases, metrics
      FROM athlete_passport_basketball_official_summaries
      WHERE workspace_id = $1 AND athlete_id = $2
      ORDER BY season_id DESC, league_id, team_id
    `, [workspaceId, athleteId]) as SummaryRow[];
    return rows.map((row) => ({
      seasonId: row.season_id,
      season: row.season_name,
      leagueId: row.league_id,
      competition: row.league_name,
      teamId: row.team_id,
      team: row.team_name,
      officialGameCount: Number(row.official_game_count),
      namedSheetCount: Number(row.named_sheet_count),
      establishedParticipationCount: Number(row.established_participation_count),
      phases: jsonValue(row.phases),
      metrics: jsonValue(row.metrics),
    }));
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
          phases, metrics, source_url, source_hash,
          imported_by_clerk_user_id, imported_at
        ) VALUES (
          $1, $2, $3,
          $4, $5, $6, $7, $8, $9,
          $10, $11, $12,
          $13::jsonb, $14::jsonb, $15, $16,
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
    ];
    await sql.transaction(queries);
  },
};

export const isBasketballHistorySchemaMissingError = (error: unknown): boolean => {
  const candidate = error as { code?: unknown; message?: unknown };
  return candidate?.code === "42P01"
    && typeof candidate.message === "string"
    && candidate.message.includes("athlete_passport_basketball_");
};
