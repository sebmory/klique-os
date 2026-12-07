import { randomUUID } from "node:crypto";
import { createContentStorageClient } from "@/lib/content-storage/db";
import {
  validateAthletePassportGallery,
  validateAthletePassportHonours,
} from "@/lib/athlete-passports/validation";
import type {
  AthletePassportData,
  AthletePassportPrivateDto,
  AthletePassportRecord,
} from "@/types/athlete-passport";

type AthletePassportRow = {
  id: string;
  workspace_id: string;
  athlete_id: string;
  status: "draft";
  visibility: "private";
  athlete_name: string;
  sport: string;
  club_team: string;
  position_discipline: string;
  short_presentation: string;
  portrait_url: string | null;
  honours: unknown;
  gallery: unknown;
  version: number;
  created_by_clerk_user_id: string;
  updated_by_clerk_user_id: string;
  created_at: string | Date;
  updated_at: string | Date;
};

const passportColumns = `
  id, workspace_id, athlete_id, status, visibility,
  athlete_name, sport, club_team, position_discipline, short_presentation, portrait_url,
  honours,
  gallery,
  version, created_by_clerk_user_id, updated_by_clerk_user_id, created_at, updated_at
`;

const timestamp = (value: string | Date): string => {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error("Date de Player Passport invalide.");
  return parsed.toISOString();
};

const mapPassport = (row: AthletePassportRow): AthletePassportRecord => ({
  id: row.id,
  workspaceId: row.workspace_id,
  athleteId: row.athlete_id,
  status: row.status,
  visibility: row.visibility,
  data: {
    athleteName: row.athlete_name,
    sport: row.sport,
    clubTeam: row.club_team,
    positionDiscipline: row.position_discipline,
    shortPresentation: row.short_presentation,
    portraitUrl: row.portrait_url,
    honours: validateAthletePassportHonours(
      typeof row.honours === "string" ? JSON.parse(row.honours) : row.honours,
    ),
    gallery: validateAthletePassportGallery(
      typeof row.gallery === "string" ? JSON.parse(row.gallery) : row.gallery,
    ),
  },
  version: Number(row.version),
  createdByClerkUserId: row.created_by_clerk_user_id,
  updatedByClerkUserId: row.updated_by_clerk_user_id,
  createdAt: timestamp(row.created_at),
  updatedAt: timestamp(row.updated_at),
});

export const toAthletePassportPrivateDto = (
  passport: AthletePassportRecord,
): AthletePassportPrivateDto => ({
  id: passport.id,
  status: passport.status,
  visibility: passport.visibility,
  data: passport.data,
  version: passport.version,
  createdAt: passport.createdAt,
  updatedAt: passport.updatedAt,
});

export type SaveAthletePassportResult =
  | { status: "created" | "updated"; passport: AthletePassportRecord }
  | { status: "version_conflict"; currentVersion: number };

export const AthletePassportRepository = {
  async get(workspaceId: string, athleteId: string): Promise<AthletePassportRecord | null> {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${passportColumns}
      FROM athlete_passports
      WHERE workspace_id = $1
        AND athlete_id = $2
      LIMIT 1
    `, [workspaceId, athleteId]) as AthletePassportRow[];
    return rows[0] ? mapPassport(rows[0]) : null;
  },

  async save(input: {
    workspaceId: string;
    athleteId: string;
    actorClerkUserId: string;
    expectedVersion: number | null;
    data: AthletePassportData;
  }): Promise<SaveAthletePassportResult> {
    const sql = createContentStorageClient();
    if (input.expectedVersion === null) {
      const rows = await sql.query(`
        INSERT INTO athlete_passports (
          id, workspace_id, athlete_id, status, visibility,
          athlete_name, sport, club_team, position_discipline, short_presentation, portrait_url,
          honours,
          gallery,
          version, created_by_clerk_user_id, updated_by_clerk_user_id
        ) VALUES (
          $1::uuid, $2, $3, 'draft', 'private',
          $4, $5, $6, $7, $8, $9,
          $10::jsonb,
          $11::jsonb,
          1, $12, $12
        )
        ON CONFLICT (workspace_id, athlete_id) DO NOTHING
        RETURNING ${passportColumns}
      `, [
        randomUUID(),
        input.workspaceId,
        input.athleteId,
        input.data.athleteName,
        input.data.sport,
        input.data.clubTeam,
        input.data.positionDiscipline,
        input.data.shortPresentation,
        input.data.portraitUrl,
        JSON.stringify(input.data.honours),
        JSON.stringify(input.data.gallery),
        input.actorClerkUserId,
      ]) as AthletePassportRow[];
      if (rows[0]) return { status: "created", passport: mapPassport(rows[0]) };
    } else {
      const rows = await sql.query(`
        UPDATE athlete_passports
        SET athlete_name = $1,
            sport = $2,
            club_team = $3,
            position_discipline = $4,
            short_presentation = $5,
            portrait_url = $6,
            honours = $7::jsonb,
            gallery = $8::jsonb,
            version = $9 + 1,
            updated_by_clerk_user_id = $10,
            updated_at = NOW()
        WHERE workspace_id = $11
          AND athlete_id = $12
          AND version = $9
        RETURNING ${passportColumns}
      `, [
        input.data.athleteName,
        input.data.sport,
        input.data.clubTeam,
        input.data.positionDiscipline,
        input.data.shortPresentation,
        input.data.portraitUrl,
        JSON.stringify(input.data.honours),
        JSON.stringify(input.data.gallery),
        input.expectedVersion,
        input.actorClerkUserId,
        input.workspaceId,
        input.athleteId,
      ]) as AthletePassportRow[];
      if (rows[0]) return { status: "updated", passport: mapPassport(rows[0]) };
    }

    const current = await AthletePassportRepository.get(input.workspaceId, input.athleteId);
    return {
      status: "version_conflict",
      currentVersion: current?.version ?? 1,
    };
  },
};

export const isAthletePassportSchemaMissingError = (error: unknown): boolean => {
  const candidate = error as { code?: unknown; message?: unknown };
  return candidate?.code === "42P01"
    && typeof candidate.message === "string"
    && candidate.message.includes("athlete_passports");
};
