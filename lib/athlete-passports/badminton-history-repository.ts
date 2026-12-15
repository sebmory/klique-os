import { randomUUID } from "node:crypto";
import { createContentStorageClient } from "@/lib/content-storage/db";
import {
  badmintonHonourLogicalKey,
  badmintonInterclubMatchLogicalKey,
  badmintonInterclubSeasonLogicalKey,
  badmintonRankingLogicalKey,
  hashBadmintonImportValue,
} from "@/lib/athlete-passports/badminton-import";
import type {
  AthletePassportBadmintonData,
  AthletePassportBadmintonDocumentedHonour,
  AthletePassportBadmintonImportPreview,
  AthletePassportBadmintonInterclubMatch,
  AthletePassportBadmintonProvenance,
  AthletePassportBadmintonRankingSnapshot,
} from "@/types/athlete-passport";

type VersionRow = {
  id: string;
  logical_key: string;
  content_hash: string;
  version: number | string;
};

type ProvenanceRow = {
  source_kind: AthletePassportBadmintonProvenance["sourceKind"];
  source_name: string;
  source_url: string;
  source_observed_at: string | Date;
  coverage: AthletePassportBadmintonProvenance["coverage"];
  coverage_note: string;
};

type RankingRow = ProvenanceRow & {
  id: string;
  family: AthletePassportBadmintonRankingSnapshot["family"];
  discipline: AthletePassportBadmintonRankingSnapshot["discipline"];
  publication_id: string;
  week: number | string;
  year: number | string;
  rank: number | string | null;
  points: number | string | null;
  level: string | null;
  result_count: number | string | null;
  version: number | string;
};

type InterclubSeasonRow = ProvenanceRow & {
  id: string;
  logical_key: string;
  season: string;
  club: string;
  team: string;
  division: string;
  version: number | string;
};

type InterclubMatchRow = ProvenanceRow & {
  id: string;
  season_logical_key: string;
  official_match_id: string;
  event_date: string | Date | null;
  discipline: AthletePassportBadmintonInterclubMatch["discipline"];
  partner: string | null;
  opponents: string;
  outcome: AthletePassportBadmintonInterclubMatch["outcome"];
  athlete_score: string;
  sets_won: number | string | null;
  sets_lost: number | string | null;
  version: number | string;
};

type HonourRow = ProvenanceRow & {
  id: string;
  year: number | string;
  kind: AthletePassportBadmintonDocumentedHonour["kind"];
  tournament: string;
  event: string;
  version: number | string;
};

const dateValue = (value: string | Date | null): string | null => {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
};

const timestampValue = (value: string | Date): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const provenanceFrom = (row: ProvenanceRow): AthletePassportBadmintonProvenance => ({
  sourceKind: row.source_kind,
  sourceName: row.source_name,
  sourceUrl: row.source_url,
  observedAt: timestampValue(row.source_observed_at),
  coverage: row.coverage,
  coverageNote: row.coverage_note,
});

const currentVersions = async (
  table: string,
  workspaceId: string,
  athleteId: string,
): Promise<Map<string, VersionRow>> => {
  const allowedTables = new Set([
    "athlete_passport_badminton_rankings",
    "athlete_passport_badminton_interclub_seasons",
    "athlete_passport_badminton_interclub_matches",
    "athlete_passport_badminton_documented_honours",
  ]);
  if (!allowedTables.has(table)) throw new Error("Table badminton non autorisée.");
  const sql = createContentStorageClient();
  const rows = await sql.query(`
    SELECT stored.id, stored.logical_key, stored.content_hash, stored.version
    FROM ${table} AS stored
    WHERE stored.workspace_id = $1 AND stored.athlete_id = $2
      AND NOT EXISTS (
        SELECT 1 FROM ${table} AS replacement
        WHERE replacement.supersedes_id = stored.id
      )
  `, [workspaceId, athleteId]) as VersionRow[];
  return new Map(rows.map((row) => [row.logical_key, row]));
};

const versionValues = (
  current: Map<string, VersionRow>,
  logicalKey: string,
  contentHash: string,
): { unchanged: true } | {
  unchanged: false;
  id: string;
  supersedesId: string | null;
  version: number;
  corrected: boolean;
} => {
  const existing = current.get(logicalKey);
  if (existing?.content_hash === contentHash) return { unchanged: true };
  return {
    unchanged: false,
    id: randomUUID(),
    supersedesId: existing?.id ?? null,
    version: existing ? Number(existing.version) + 1 : 1,
    corrected: Boolean(existing),
  };
};

export type SaveBadmintonImportResult = {
  duplicateImport: boolean;
  createdCount: number;
  correctedCount: number;
  unchangedCount: number;
};

export const AthletePassportBadmintonHistoryRepository = {
  async list(
    workspaceId: string,
    athleteId: string,
  ): Promise<AthletePassportBadmintonData> {
    const sql = createContentStorageClient();
    const [rankingRowsRaw, seasonRowsRaw, matchRowsRaw, honourRowsRaw] = await Promise.all([
      sql.query(`
        SELECT
          ranking.id, ranking.family, ranking.discipline, ranking.publication_id,
          ranking.week, ranking.year, ranking.rank, ranking.points, ranking.level,
          ranking.result_count, ranking.version,
          import.source_kind, import.source_name,
          ranking.source_url, ranking.source_observed_at,
          ranking.coverage, ranking.coverage_note
        FROM athlete_passport_badminton_rankings AS ranking
        JOIN athlete_passport_badminton_imports AS import ON import.id = ranking.import_id
        WHERE ranking.workspace_id = $1 AND ranking.athlete_id = $2
          AND NOT EXISTS (
            SELECT 1 FROM athlete_passport_badminton_rankings AS replacement
            WHERE replacement.supersedes_id = ranking.id
          )
        ORDER BY ranking.year, ranking.week, ranking.family, ranking.discipline
      `, [workspaceId, athleteId]),
      sql.query(`
        SELECT
          season.id, season.logical_key, season.season, season.club, season.team,
          season.division, season.version,
          import.source_kind, import.source_name,
          season.source_url, season.source_observed_at,
          season.coverage, season.coverage_note
        FROM athlete_passport_badminton_interclub_seasons AS season
        JOIN athlete_passport_badminton_imports AS import ON import.id = season.import_id
        WHERE season.workspace_id = $1 AND season.athlete_id = $2
          AND NOT EXISTS (
            SELECT 1 FROM athlete_passport_badminton_interclub_seasons AS replacement
            WHERE replacement.supersedes_id = season.id
          )
        ORDER BY season.season DESC, season.club, season.team
      `, [workspaceId, athleteId]),
      sql.query(`
        SELECT
          match.id, match.season_logical_key, match.official_match_id,
          match.event_date::text AS event_date, match.discipline, match.partner,
          match.opponents, match.outcome, match.athlete_score,
          match.sets_won, match.sets_lost, match.version,
          import.source_kind, import.source_name,
          match.source_url, match.source_observed_at,
          match.coverage, match.coverage_note
        FROM athlete_passport_badminton_interclub_matches AS match
        JOIN athlete_passport_badminton_imports AS import ON import.id = match.import_id
        WHERE match.workspace_id = $1 AND match.athlete_id = $2
          AND NOT EXISTS (
            SELECT 1 FROM athlete_passport_badminton_interclub_matches AS replacement
            WHERE replacement.supersedes_id = match.id
          )
        ORDER BY match.event_date ASC NULLS LAST, match.official_match_id
      `, [workspaceId, athleteId]),
      sql.query(`
        SELECT
          honour.id, honour.year, honour.kind, honour.tournament, honour.event,
          honour.version, import.source_kind, import.source_name,
          honour.source_url, honour.source_observed_at,
          honour.coverage, honour.coverage_note
        FROM athlete_passport_badminton_documented_honours AS honour
        JOIN athlete_passport_badminton_imports AS import ON import.id = honour.import_id
        WHERE honour.workspace_id = $1 AND honour.athlete_id = $2
          AND NOT EXISTS (
            SELECT 1 FROM athlete_passport_badminton_documented_honours AS replacement
            WHERE replacement.supersedes_id = honour.id
          )
        ORDER BY honour.year DESC, honour.tournament, honour.event
      `, [workspaceId, athleteId]),
    ]);
    const rankingRows = rankingRowsRaw as RankingRow[];
    const seasonRows = seasonRowsRaw as InterclubSeasonRow[];
    const matchRows = matchRowsRaw as InterclubMatchRow[];
    const honourRows = honourRowsRaw as HonourRow[];

    const matchesBySeason = new Map<string, AthletePassportBadmintonInterclubMatch[]>();
    for (const row of matchRows) {
      const match: AthletePassportBadmintonInterclubMatch = {
        id: row.id,
        officialMatchId: row.official_match_id,
        eventDate: dateValue(row.event_date),
        discipline: row.discipline,
        partner: row.partner,
        opponents: row.opponents,
        outcome: row.outcome,
        athleteScore: row.athlete_score,
        setsWon: row.sets_won === null ? null : Number(row.sets_won),
        setsLost: row.sets_lost === null ? null : Number(row.sets_lost),
        provenance: provenanceFrom(row),
        version: Number(row.version),
      };
      matchesBySeason.set(row.season_logical_key, [
        ...(matchesBySeason.get(row.season_logical_key) ?? []),
        match,
      ]);
    }

    return {
      rankings: rankingRows.map((row) => ({
        id: row.id,
        family: row.family,
        discipline: row.discipline,
        publicationId: row.publication_id,
        week: Number(row.week),
        year: Number(row.year),
        rank: row.rank === null ? null : Number(row.rank),
        points: row.points === null ? null : Number(row.points),
        level: row.level,
        resultCount: row.result_count === null ? null : Number(row.result_count),
        provenance: provenanceFrom(row),
        version: Number(row.version),
      })),
      interclubs: seasonRows.map((row) => ({
        id: row.id,
        season: row.season,
        club: row.club,
        team: row.team,
        division: row.division,
        matches: matchesBySeason.get(row.logical_key) ?? [],
        provenance: provenanceFrom(row),
        version: Number(row.version),
      })),
      documentedHonours: honourRows.map((row) => ({
        id: row.id,
        year: Number(row.year),
        kind: row.kind,
        tournament: row.tournament,
        event: row.event,
        provenance: provenanceFrom(row),
        version: Number(row.version),
      })),
    };
  },

  async saveConfirmedImport(input: {
    workspaceId: string;
    athleteId: string;
    actorClerkUserId: string;
    preview: AthletePassportBadmintonImportPreview;
  }): Promise<SaveBadmintonImportResult> {
    const sql = createContentStorageClient();
    const existingImport = await sql.query(`
      SELECT id
      FROM athlete_passport_badminton_imports
      WHERE workspace_id = $1 AND athlete_id = $2 AND payload_hash = $3
      LIMIT 1
    `, [input.workspaceId, input.athleteId, input.preview.fingerprint]) as Array<{ id: string }>;
    if (existingImport.length > 0) {
      return {
        duplicateImport: true,
        createdCount: 0,
        correctedCount: 0,
        unchangedCount: input.preview.counts.rankings
          + input.preview.counts.interclubSeasons
          + input.preview.counts.interclubMatches
          + input.preview.counts.documentedHonours,
      };
    }

    const [rankings, seasons, matches, honours] = await Promise.all([
      currentVersions(
        "athlete_passport_badminton_rankings",
        input.workspaceId,
        input.athleteId,
      ),
      currentVersions(
        "athlete_passport_badminton_interclub_seasons",
        input.workspaceId,
        input.athleteId,
      ),
      currentVersions(
        "athlete_passport_badminton_interclub_matches",
        input.workspaceId,
        input.athleteId,
      ),
      currentVersions(
        "athlete_passport_badminton_documented_honours",
        input.workspaceId,
        input.athleteId,
      ),
    ]);
    const importId = randomUUID();
    const queries = [sql.query(`
      INSERT INTO athlete_passport_badminton_imports (
        id, workspace_id, athlete_id, source_kind, source_name, source_url,
        source_observed_at, coverage, coverage_note, payload_hash, payload,
        imported_by_clerk_user_id, imported_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7::timestamptz, $8, $9, $10, $11::jsonb, $12, NOW()
      )
    `, [
      importId,
      input.workspaceId,
      input.athleteId,
      input.preview.payload.source.sourceKind,
      input.preview.payload.source.sourceName,
      input.preview.payload.source.sourceUrl,
      input.preview.payload.source.observedAt,
      input.preview.payload.source.coverage,
      input.preview.payload.source.coverageNote,
      input.preview.fingerprint,
      JSON.stringify(input.preview.payload),
      input.actorClerkUserId,
    ])];
    let createdCount = 0;
    let correctedCount = 0;
    let unchangedCount = 0;

    const source = input.preview.payload.source;
    const track = (values: ReturnType<typeof versionValues>) => {
      if (values.unchanged) {
        unchangedCount += 1;
      } else if (values.corrected) {
        correctedCount += 1;
      } else {
        createdCount += 1;
      }
    };

    for (const ranking of input.preview.payload.rankings) {
      const logicalKey = badmintonRankingLogicalKey(ranking);
      const contentHash = hashBadmintonImportValue(ranking);
      const values = versionValues(rankings, logicalKey, contentHash);
      track(values);
      if (values.unchanged) continue;
      queries.push(sql.query(`
        INSERT INTO athlete_passport_badminton_rankings (
          id, workspace_id, athlete_id, import_id, family, discipline,
          publication_id, week, year, rank, points, level, result_count,
          source_url, source_observed_at, coverage, coverage_note, evidence,
          logical_key, content_hash, version, supersedes_id,
          imported_by_clerk_user_id, imported_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,
          $14,$15::timestamptz,$16,$17,$18::jsonb,$19,$20,$21,$22,$23,NOW()
        )
      `, [
        values.id, input.workspaceId, input.athleteId, importId,
        ranking.family, ranking.discipline, ranking.publicationId,
        ranking.week, ranking.year, ranking.rank, ranking.points,
        ranking.level, ranking.resultCount, source.sourceUrl, source.observedAt,
        source.coverage, source.coverageNote, JSON.stringify(ranking),
        logicalKey, contentHash, values.version, values.supersedesId,
        input.actorClerkUserId,
      ]));
    }

    for (const season of input.preview.payload.interclubs) {
      const seasonKey = badmintonInterclubSeasonLogicalKey(season);
      const seasonContent = {
        season: season.season,
        club: season.club,
        team: season.team,
        division: season.division,
      };
      const seasonHash = hashBadmintonImportValue(seasonContent);
      const seasonValues = versionValues(seasons, seasonKey, seasonHash);
      track(seasonValues);
      if (!seasonValues.unchanged) {
        queries.push(sql.query(`
          INSERT INTO athlete_passport_badminton_interclub_seasons (
            id, workspace_id, athlete_id, import_id, season, club, team, division,
            source_url, source_observed_at, coverage, coverage_note, evidence,
            logical_key, content_hash, version, supersedes_id,
            imported_by_clerk_user_id, imported_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz,$11,$12,$13::jsonb,
            $14,$15,$16,$17,$18,NOW()
          )
        `, [
          seasonValues.id, input.workspaceId, input.athleteId, importId,
          season.season, season.club, season.team, season.division,
          source.sourceUrl, source.observedAt, source.coverage, source.coverageNote,
          JSON.stringify(seasonContent), seasonKey, seasonHash,
          seasonValues.version, seasonValues.supersedesId, input.actorClerkUserId,
        ]));
      }

      for (const match of season.matches) {
        const logicalKey = badmintonInterclubMatchLogicalKey(seasonKey, match);
        const contentHash = hashBadmintonImportValue(match);
        const values = versionValues(matches, logicalKey, contentHash);
        track(values);
        if (values.unchanged) continue;
        queries.push(sql.query(`
          INSERT INTO athlete_passport_badminton_interclub_matches (
            id, workspace_id, athlete_id, import_id, season_logical_key,
            official_match_id, event_date, discipline, partner, opponents,
            outcome, athlete_score, sets_won, sets_lost,
            source_url, source_observed_at, coverage, coverage_note, evidence,
            logical_key, content_hash, version, supersedes_id,
            imported_by_clerk_user_id, imported_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,$13,$14,
            $15,$16::timestamptz,$17,$18,$19::jsonb,$20,$21,$22,$23,$24,NOW()
          )
        `, [
          values.id, input.workspaceId, input.athleteId, importId, seasonKey,
          match.officialMatchId, match.eventDate, match.discipline,
          match.partner, match.opponents, match.outcome, match.athleteScore,
          match.setsWon, match.setsLost, source.sourceUrl, source.observedAt,
          source.coverage, source.coverageNote, JSON.stringify(match),
          logicalKey, contentHash, values.version, values.supersedesId,
          input.actorClerkUserId,
        ]));
      }
    }

    for (const honour of input.preview.payload.documentedHonours) {
      const logicalKey = badmintonHonourLogicalKey(honour);
      const contentHash = hashBadmintonImportValue(honour);
      const values = versionValues(honours, logicalKey, contentHash);
      track(values);
      if (values.unchanged) continue;
      queries.push(sql.query(`
        INSERT INTO athlete_passport_badminton_documented_honours (
          id, workspace_id, athlete_id, import_id, year, kind, tournament, event,
          source_url, source_observed_at, coverage, coverage_note, evidence,
          logical_key, content_hash, version, supersedes_id,
          imported_by_clerk_user_id, imported_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz,$11,$12,$13::jsonb,
          $14,$15,$16,$17,$18,NOW()
        )
      `, [
        values.id, input.workspaceId, input.athleteId, importId,
        honour.year, honour.kind, honour.tournament, honour.event,
        source.sourceUrl, source.observedAt, source.coverage, source.coverageNote,
        JSON.stringify(honour), logicalKey, contentHash,
        values.version, values.supersedesId, input.actorClerkUserId,
      ]));
    }

    await sql.transaction(queries);
    return {
      duplicateImport: false,
      createdCount,
      correctedCount,
      unchangedCount,
    };
  },
};

export const isBadmintonHistorySchemaMissingError = (error: unknown): boolean => {
  const candidate = error as { code?: unknown; message?: unknown };
  return candidate?.code === "42P01"
    && typeof candidate.message === "string"
    && candidate.message.includes("athlete_passport_badminton_");
};
