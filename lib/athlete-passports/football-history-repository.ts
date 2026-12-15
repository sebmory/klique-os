import { randomUUID } from "node:crypto";
import { createContentStorageClient } from "@/lib/content-storage/db";
import type {
  AthletePassportFootballData,
  AthletePassportFootballImportPayload,
  AthletePassportFootballImportPreview,
} from "@/types/athlete-passport";

type ImportRow = {
  payload: AthletePassportFootballImportPayload;
  version: number;
};

export type SaveFootballImportResult = {
  duplicateImport: boolean;
  version: number;
};

export const emptyAthletePassportFootballData = (): AthletePassportFootballData => ({
  source: null,
  profile: null,
  availability: null,
  career: [],
  seasons: [],
  matches: [],
  documentedHonours: [],
  highlights: [],
  version: null,
});

export const AthletePassportFootballHistoryRepository = {
  async list(workspaceId: string, athleteId: string): Promise<AthletePassportFootballData> {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT payload, version
      FROM athlete_passport_football_imports AS import
      WHERE workspace_id = $1
        AND athlete_id = $2
        AND NOT EXISTS (
          SELECT 1
          FROM athlete_passport_football_imports AS replacement
          WHERE replacement.supersedes_id = import.id
        )
      ORDER BY version DESC
      LIMIT 1
    `, [workspaceId, athleteId]) as ImportRow[];
    const current = rows[0];
    if (!current) return emptyAthletePassportFootballData();
    return {
      ...current.payload,
      version: Number(current.version),
    };
  },

  async saveConfirmedImport(input: {
    workspaceId: string;
    athleteId: string;
    actorClerkUserId: string;
    preview: AthletePassportFootballImportPreview;
  }): Promise<SaveFootballImportResult> {
    const sql = createContentStorageClient();
    const duplicate = await sql.query(`
      SELECT version
      FROM athlete_passport_football_imports
      WHERE workspace_id = $1 AND athlete_id = $2 AND payload_hash = $3
      LIMIT 1
    `, [input.workspaceId, input.athleteId, input.preview.fingerprint]) as Array<{
      version: number;
    }>;
    if (duplicate[0]) {
      return { duplicateImport: true, version: Number(duplicate[0].version) };
    }

    const id = randomUUID();
    const source = input.preview.payload.source;
    const results = await sql.transaction([
      sql.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `athlete-passport-football:${input.workspaceId}:${input.athleteId}`,
      ]),
      sql.query(`
        WITH current AS (
          SELECT id, version
          FROM athlete_passport_football_imports AS import
          WHERE workspace_id = $2
            AND athlete_id = $3
            AND NOT EXISTS (
              SELECT 1
              FROM athlete_passport_football_imports AS replacement
              WHERE replacement.supersedes_id = import.id
            )
          ORDER BY version DESC
          LIMIT 1
        ),
        predecessor AS (
          SELECT id, version FROM current
          UNION ALL
          SELECT NULL::uuid, 0
          WHERE NOT EXISTS (SELECT 1 FROM current)
        )
        INSERT INTO athlete_passport_football_imports (
          id, workspace_id, athlete_id, source_kind, source_name, source_url,
          source_observed_at, evidence_level, coverage, coverage_note,
          payload_hash, payload, version, supersedes_id,
          imported_by_clerk_user_id, imported_at
        )
        SELECT
          $1::uuid, $2, $3, $4, $5, $6, $7::timestamptz, $8, $9, $10,
          $11, $12::jsonb, predecessor.version + 1, predecessor.id, $13, NOW()
        FROM predecessor
        RETURNING version
      `, [
        id,
        input.workspaceId,
        input.athleteId,
        source.sourceKind,
        source.sourceName,
        source.sourceUrl,
        source.observedAt,
        source.evidenceLevel,
        source.coverage,
        source.coverageNote,
        input.preview.fingerprint,
        JSON.stringify(input.preview.payload),
        input.actorClerkUserId,
      ]),
    ]);
    const inserted = results[1] as Array<{ version: number }>;
    if (!inserted[0]) throw new Error("L’import football confirmé n’a pas été enregistré.");
    return { duplicateImport: false, version: Number(inserted[0].version) };
  },
};

export const isFootballHistorySchemaMissingError = (error: unknown): boolean => {
  const candidate = error as { code?: unknown; message?: unknown };
  return candidate?.code === "42P01"
    && typeof candidate.message === "string"
    && candidate.message.includes("athlete_passport_football_imports");
};
