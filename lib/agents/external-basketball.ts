import { neon } from "@neondatabase/serverless";
import { mapOfficialBasketballStats } from "@/lib/athlete-passports/basketball-stats";
import { collectSwissBasketballHistoricalPreview } from "@/lib/athlete-passports/swiss-basketball-history";
import type {
  AthletePassportBasketballHistoricalPreview,
  AthletePassportBasketballStats,
} from "@/types/athlete-passport";

const sql = () => {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
  return neon(databaseUrl);
};

export type ExternalPassportImportCandidate = {
  athleteIdentityId: string;
  athleteName: string;
  sport: string;
  officialPersonId: string | null;
  officialName: string | null;
  lastImportedAt: string | null;
};

export const listExternalPassportImportCandidates = async (
  workspaceId: string,
): Promise<ExternalPassportImportCandidate[]> => {
  const rows = await sql()`
    SELECT
      identity.id AS athlete_identity_id,
      identity.display_name AS athlete_name,
      identity.sport,
      binding.official_person_id,
      binding.official_name,
      latest.collected_at AS last_imported_at
    FROM athlete_identities identity
    JOIN agent_funded_passports passport
      ON passport.workspace_id = identity.workspace_id
      AND passport.athlete_identity_id = identity.id
      AND passport.eligibility_state = 'eligible'
    LEFT JOIN agent_external_sport_bindings binding
      ON binding.workspace_id = identity.workspace_id
      AND binding.athlete_identity_id = identity.id
      AND binding.source_key = 'swiss-basketball'
      AND binding.status = 'confirmed'
    LEFT JOIN LATERAL (
      SELECT collected_at
      FROM agent_external_basketball_imports imported
      WHERE imported.workspace_id = identity.workspace_id
        AND imported.athlete_identity_id = identity.id
      ORDER BY imported.version DESC
      LIMIT 1
    ) latest ON TRUE
    WHERE identity.workspace_id = ${workspaceId}
      AND identity.identity_kind = 'external'
      AND identity.verification_status = 'verified'
      AND identity.sport ~* '\\mbasket(ball)?\\M'
    ORDER BY lower(identity.display_name)
  `;
  return rows.map((row) => ({
    athleteIdentityId: String(row.athlete_identity_id),
    athleteName: String(row.athlete_name),
    sport: String(row.sport),
    officialPersonId: row.official_person_id ? String(row.official_person_id) : null,
    officialName: row.official_name ? String(row.official_name) : null,
    lastImportedAt: row.last_imported_at ? new Date(String(row.last_imported_at)).toISOString() : null,
  }));
};

const requireEligibleExternalBasketballPassport = async (
  workspaceId: string,
  athleteIdentityId: string,
): Promise<void> => {
  const rows = await sql()`
    SELECT identity.id
    FROM athlete_identities identity
    JOIN agent_funded_passports passport
      ON passport.workspace_id = identity.workspace_id
      AND passport.athlete_identity_id = identity.id
      AND passport.eligibility_state = 'eligible'
    WHERE identity.workspace_id = ${workspaceId}
      AND identity.id = ${athleteIdentityId}::uuid
      AND identity.identity_kind = 'external'
      AND identity.verification_status = 'verified'
      AND identity.sport ~* '\\mbasket(ball)?\\M'
    LIMIT 1
  `;
  if (!rows[0]) throw new Error("External basketball Passport is not eligible");
};

export const previewExternalBasketballImport = async (
  workspaceId: string,
  athleteIdentityId: string,
  officialPersonId: string,
): Promise<AthletePassportBasketballHistoricalPreview> => {
  await requireEligibleExternalBasketballPassport(workspaceId, athleteIdentityId);
  if (!/^\d+$/.test(officialPersonId)) throw new Error("Invalid Swiss Basketball person identifier");
  return collectSwissBasketballHistoricalPreview(officialPersonId);
};

export const saveExternalBasketballImport = async (
  workspaceId: string,
  athleteIdentityId: string,
  actorClerkUserId: string,
  confirmedOfficialPersonId: string,
  confirmedOfficialName: string,
): Promise<AthletePassportBasketballHistoricalPreview> => {
  const preview = await previewExternalBasketballImport(
    workspaceId,
    athleteIdentityId,
    confirmedOfficialPersonId,
  );
  if (
    preview.officialPersonId !== confirmedOfficialPersonId
    || preview.officialName !== confirmedOfficialName
  ) {
    throw new Error("Swiss Basketball preview confirmation mismatch");
  }
  const bindingId = crypto.randomUUID();
  const importId = crypto.randomUUID();
  const rows = await sql()`
    WITH binding AS (
      INSERT INTO agent_external_sport_bindings (
        id, workspace_id, athlete_identity_id, source_key, official_person_id,
        official_name, status, confirmed_by_clerk_user_id
      )
      VALUES (
        ${bindingId}::uuid, ${workspaceId}, ${athleteIdentityId}::uuid,
        'swiss-basketball', ${preview.officialPersonId}, ${preview.officialName},
        'confirmed', ${actorClerkUserId}
      )
      ON CONFLICT (workspace_id, athlete_identity_id, source_key)
      DO UPDATE SET
        official_person_id = EXCLUDED.official_person_id,
        official_name = EXCLUDED.official_name,
        status = 'confirmed',
        confirmed_by_clerk_user_id = EXCLUDED.confirmed_by_clerk_user_id,
        confirmed_at = NOW(),
        revoked_at = NULL,
        updated_at = NOW()
      RETURNING id
    ),
    next_version AS (
      SELECT COALESCE(MAX(version), 0) + 1 AS value
      FROM agent_external_basketball_imports
      WHERE workspace_id = ${workspaceId}
        AND athlete_identity_id = ${athleteIdentityId}::uuid
    )
    INSERT INTO agent_external_basketball_imports (
      id, workspace_id, athlete_identity_id, binding_id, version, preview,
      collected_at, confirmed_by_clerk_user_id
    )
    SELECT
      ${importId}::uuid, ${workspaceId}, ${athleteIdentityId}::uuid, binding.id,
      next_version.value, ${JSON.stringify(preview)}::jsonb,
      ${preview.collectedAt}::timestamptz, ${actorClerkUserId}
    FROM binding, next_version
    RETURNING id
  `;
  if (!rows[0]) throw new Error("External basketball import failed");
  return preview;
};

export const loadExternalBasketballStats = async (
  workspaceId: string,
  athleteIdentityId: string,
): Promise<AthletePassportBasketballStats[]> => {
  const rows = await sql()`
    SELECT preview
    FROM agent_external_basketball_imports
    WHERE workspace_id = ${workspaceId}
      AND athlete_identity_id = ${athleteIdentityId}::uuid
    ORDER BY version DESC
    LIMIT 1
  `;
  if (!rows[0]) return [];
  const preview = (typeof rows[0].preview === "string"
    ? JSON.parse(rows[0].preview)
    : rows[0].preview) as AthletePassportBasketballHistoricalPreview;
  return mapOfficialBasketballStats(preview.summaries);
};

export const refreshExternalBasketballImports = async (
  limit = 10,
): Promise<{ attempted: number; refreshed: number; failed: number }> => {
  const rows = await sql()`
    SELECT workspace_id, athlete_identity_id, official_person_id, official_name
    FROM agent_external_sport_bindings
    WHERE source_key = 'swiss-basketball'
      AND status = 'confirmed'
    ORDER BY updated_at ASC
    LIMIT ${limit}
  `;
  const result = { attempted: rows.length, refreshed: 0, failed: 0 };
  for (const row of rows) {
    try {
      await saveExternalBasketballImport(
        String(row.workspace_id),
        String(row.athlete_identity_id),
        "system:agent-passport-refresh",
        String(row.official_person_id),
        String(row.official_name),
      );
      result.refreshed += 1;
    } catch (error) {
      result.failed += 1;
      console.error(
        "[agent_external_basketball_refresh] failed",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }
  return result;
};
