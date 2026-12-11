import { randomUUID } from "node:crypto";
import { createContentStorageClient } from "@/lib/content-storage/db";
import { isScheduledSportsWatchRefreshEnabled } from "@/lib/sports-watch/activation";
import type { CollectedSportsWatchCandidate } from "@/lib/sports-watch/bcbulle-collector";
import type {
  BeBasketBinding,
  BeBasketBindingVerification,
  FootballCandidateEvidence,
  FootballCandidateResolution,
  FootballManualCompletion,
  IwwfBinding,
  IwwfIdentityVerification,
  SafvBinding,
  SafvTeamVerification,
  SportsWatchAdminStatus,
  SportsWatchAthleteCandidateTotals,
  SportsWatchCandidate,
  SportsWatchCandidateGroup,
  SportsWatchCandidatePage,
  SportsWatchCandidateTotals,
  SportsWatchManualEntryMetadata,
  SwissBasketballBinding,
  SwissBasketballBindingVerification,
  SwissBadmintonBinding,
  SwissBadmintonIdentityVerification,
} from "@/types/sports-watch";

type CandidateRow = {
  id: string;
  athlete_id: string;
  athlete_name_snapshot: string;
  source_name: string;
  source_url: string;
  article_url: string;
  title: string;
  excerpt: string;
  result_kind: SportsWatchCandidate["resultKind"];
  publication_date: string | Date | null;
  event_date_from: string | Date | null;
  event_date_to: string | Date | null;
  collected_at: string | Date;
  attribution_status: SportsWatchCandidate["attributionStatus"];
  attribution_evidence_json: string[] | string;
  factual_verification_status: SportsWatchCandidate["verificationStatus"];
  admin_status: SportsWatchCandidate["adminStatus"];
  supersedes_candidate_id: string | null;
  version: number | string;
  manual_entry_json: SportsWatchManualEntryMetadata | string | null;
  football_evidence_json: FootballCandidateEvidence | string | null;
  football_completion_json: FootballManualCompletion | string | null;
  football_resolution: FootballCandidateResolution | null;
};

type CandidateCursor = {
  collectedAt: string;
  id: string;
};

type CandidateTotalsRow = {
  pending: number | string;
  validated: number | string;
  exploited: number | string;
  rejected: number | string;
  dismissed: number | string;
  superseded: number | string;
  superseded_pending: number | string;
  superseded_validated: number | string;
};

type AthleteCandidateTotalsRow = {
  athlete_id: string;
  athlete_name_snapshot: string;
  pending: number | string;
  validated: number | string;
};

type SwissBindingRow = {
  id: string;
  athlete_id: string;
  profile_url: string;
  profile_uuid: string;
  official_player_id: string;
  official_name_snapshot: string;
  official_club_snapshot: string | null;
  club_comparison: SwissBadmintonBinding["clubComparison"];
  verification_evidence_json: string[] | string;
  verified_at: string | Date;
  confirmed_at: string | Date;
  active: boolean;
  disabled_at: string | Date | null;
  version: number | string;
};

type IwwfBindingRow = {
  id: string;
  athlete_id: string;
  profile_url: string;
  official_athlete_id: string;
  official_name_snapshot: string;
  official_birth_year_snapshot: number | string | null;
  verification_evidence_json: string[] | string;
  verified_at: string | Date;
  confirmed_at: string | Date;
  active: boolean;
  disabled_at: string | Date | null;
  version: number | string;
};

type SafvBindingRow = {
  id: string;
  athlete_id: string;
  schedule_url: string;
  league_id: string;
  official_team_id: string;
  official_team_name_snapshot: string;
  competition_name_snapshot: string;
  season_id_snapshot: string;
  season_name_snapshot: string;
  club_comparison: SafvBinding["clubComparison"];
  verification_evidence_json: string[] | string;
  verified_at: string | Date;
  confirmed_at: string | Date;
  active: boolean;
  disabled_at: string | Date | null;
  version: number | string;
};

type BeBasketBindingRow = {
  id: string;
  athlete_id: string;
  calendar_url: string;
  team_slug: string;
  team_name_snapshot: string;
  player_name_snapshot: string;
  verification_evidence_json: string[] | string;
  verified_at: string | Date;
  confirmed_at: string | Date;
  active: boolean;
  disabled_at: string | Date | null;
  version: number | string;
};

type SwissBasketballBindingRow = {
  id: string;
  athlete_id: string;
  schedule_url: string;
  federation_id: string;
  season_id: string;
  season_name_snapshot: string;
  league_id: string;
  league_name_snapshot: string;
  official_team_id: string;
  official_team_name_snapshot: string;
  official_club_id: string;
  official_player_id: string;
  official_player_name_snapshot: string;
  verification_evidence_json: string[] | string;
  verified_at: string | Date;
  confirmed_at: string | Date;
  active: boolean;
  disabled_at: string | Date | null;
  version: number | string;
};

const normalizeTimestamp = (value: string | Date | null): string | null => {
  if (value === null) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error("Date de veille sportive invalide.");
  return parsed.toISOString();
};

const normalizeDate = (value: string | Date | null): string | null => {
  const timestamp = normalizeTimestamp(value);
  return timestamp?.slice(0, 10) ?? null;
};

const readStringArray = (value: CandidateRow["attribution_evidence_json"]): string[] => {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
};

const readManualEntry = (
  value: CandidateRow["manual_entry_json"],
): SportsWatchManualEntryMetadata | null => {
  if (value === null) return null;
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  return parsed && typeof parsed === "object"
    ? parsed as SportsWatchManualEntryMetadata
    : null;
};

const readFootballEvidence = (
  value: CandidateRow["football_evidence_json"],
): FootballCandidateEvidence | null => {
  if (value === null) return null;
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  return parsed && typeof parsed === "object"
    ? parsed as FootballCandidateEvidence
    : null;
};

const readFootballCompletion = (
  value: CandidateRow["football_completion_json"],
): FootballManualCompletion | null => {
  if (value === null) return null;
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  return parsed && typeof parsed === "object"
    ? parsed as FootballManualCompletion
    : null;
};

const mapCandidate = (row: CandidateRow): SportsWatchCandidate => ({
  id: row.id,
  athleteId: row.athlete_id,
  athleteName: row.athlete_name_snapshot,
  sourceName: row.source_name,
  sourceUrl: row.source_url,
  articleUrl: row.article_url,
  title: row.title,
  excerpt: row.excerpt,
  resultKind: row.result_kind,
  publicationDate: normalizeTimestamp(row.publication_date),
  eventDateFrom: normalizeDate(row.event_date_from),
  eventDateTo: normalizeDate(row.event_date_to),
  collectedAt: normalizeTimestamp(row.collected_at) ?? "",
  attributionStatus: row.attribution_status,
  attributionEvidence: readStringArray(row.attribution_evidence_json),
  verificationStatus: row.factual_verification_status,
  adminStatus: row.admin_status,
  supersedesCandidateId: row.supersedes_candidate_id,
  version: Number(row.version),
  manualEntry: readManualEntry(row.manual_entry_json),
  footballEvidence: readFootballEvidence(row.football_evidence_json),
  footballCompletion: readFootballCompletion(row.football_completion_json),
  footballResolution: row.football_resolution,
});

const encodeCandidateCursor = (candidate: SportsWatchCandidate): string =>
  Buffer.from(JSON.stringify({
    collectedAt: candidate.collectedAt,
    id: candidate.id,
  } satisfies CandidateCursor)).toString("base64url");

const mapSwissBinding = (row: SwissBindingRow): SwissBadmintonBinding => ({
  id: row.id,
  athleteId: row.athlete_id,
  officialIdentity: {
    profileUrl: row.profile_url,
    profileUuid: row.profile_uuid,
    playerId: row.official_player_id,
    name: row.official_name_snapshot,
    club: row.official_club_snapshot,
  },
  clubComparison: row.club_comparison,
  evidence: readStringArray(row.verification_evidence_json),
  verifiedAt: normalizeTimestamp(row.verified_at) ?? "",
  confirmedAt: normalizeTimestamp(row.confirmed_at) ?? "",
  active: row.active,
  disabledAt: normalizeTimestamp(row.disabled_at),
  version: Number(row.version),
});

const mapIwwfBinding = (row: IwwfBindingRow): IwwfBinding => ({
  id: row.id,
  athleteId: row.athlete_id,
  officialIdentity: {
    profileUrl: row.profile_url,
    athleteId: row.official_athlete_id,
    name: row.official_name_snapshot,
    birthYear: row.official_birth_year_snapshot === null
      ? null
      : Number(row.official_birth_year_snapshot),
  },
  evidence: readStringArray(row.verification_evidence_json),
  verifiedAt: normalizeTimestamp(row.verified_at) ?? "",
  confirmedAt: normalizeTimestamp(row.confirmed_at) ?? "",
  active: row.active,
  disabledAt: normalizeTimestamp(row.disabled_at),
  version: Number(row.version),
});

const mapSafvBinding = (row: SafvBindingRow): SafvBinding => ({
  id: row.id,
  athleteId: row.athlete_id,
  officialTeam: {
    scheduleUrl: row.schedule_url,
    leagueId: row.league_id,
    teamId: row.official_team_id,
    teamName: row.official_team_name_snapshot,
    competitionName: row.competition_name_snapshot,
    seasonId: row.season_id_snapshot,
    seasonName: row.season_name_snapshot,
  },
  clubComparison: row.club_comparison,
  evidence: readStringArray(row.verification_evidence_json),
  verifiedAt: normalizeTimestamp(row.verified_at) ?? "",
  confirmedAt: normalizeTimestamp(row.confirmed_at) ?? "",
  active: row.active,
  disabledAt: normalizeTimestamp(row.disabled_at),
  version: Number(row.version),
});

const mapBeBasketBinding = (row: BeBasketBindingRow): BeBasketBinding => ({
  id: row.id,
  athleteId: row.athlete_id,
  officialIdentity: {
    calendarUrl: row.calendar_url,
    teamSlug: row.team_slug,
    teamName: row.team_name_snapshot,
    playerName: row.player_name_snapshot,
  },
  evidence: readStringArray(row.verification_evidence_json),
  verifiedAt: normalizeTimestamp(row.verified_at) ?? "",
  confirmedAt: normalizeTimestamp(row.confirmed_at) ?? "",
  active: row.active,
  disabledAt: normalizeTimestamp(row.disabled_at),
  version: Number(row.version),
});

const mapSwissBasketballBinding = (
  row: SwissBasketballBindingRow,
): SwissBasketballBinding => ({
  id: row.id,
  athleteId: row.athlete_id,
  officialIdentity: {
    scheduleUrl: row.schedule_url,
    federationId: row.federation_id,
    seasonId: row.season_id,
    seasonName: row.season_name_snapshot,
    leagueId: row.league_id,
    leagueName: row.league_name_snapshot,
    teamId: row.official_team_id,
    teamName: row.official_team_name_snapshot,
    clubId: row.official_club_id,
    playerId: row.official_player_id,
    playerName: row.official_player_name_snapshot,
  },
  evidence: readStringArray(row.verification_evidence_json),
  verifiedAt: normalizeTimestamp(row.verified_at) ?? "",
  confirmedAt: normalizeTimestamp(row.confirmed_at) ?? "",
  active: row.active,
  disabledAt: normalizeTimestamp(row.disabled_at),
  version: Number(row.version),
});

const candidateColumns = `
  id, athlete_id, athlete_name_snapshot, source_name, source_url, article_url,
  title, excerpt, result_kind, publication_date,
  event_date_from::text AS event_date_from,
  event_date_to::text AS event_date_to,
  collected_at, attribution_status, attribution_evidence_json,
  factual_verification_status, admin_status, supersedes_candidate_id, version,
  manual_entry_json, football_evidence_json, football_completion_json,
  football_resolution
`;

export type SportsWatchManualEntryCandidateInput = {
  id: string;
  athlete: {
    id: string;
    name: string;
    sport: string;
    club: string;
  };
  sourceName: string;
  sourceUrl: string;
  articleUrl: string;
  title: string;
  excerpt: string;
  resultKind: SportsWatchCandidate["resultKind"];
  eventDate: string;
  collectedAt: string;
  attributionEvidence: string[];
  initialStatus: "pending" | "validated";
  logicalKey: string;
  contentHash: string;
  metadata: SportsWatchManualEntryMetadata;
  idempotencyKey: string;
};

export type SportsWatchManualEntryStored = {
  candidate: SportsWatchCandidate;
  contentHash: string;
};

export type SportsWatchRepository = {
  startRun(input: {
    workspaceId: string;
    sourceKey: string;
    athleteId: string;
    athleteName: string;
    clerkUserId: string;
    now: string;
    refreshBatchId?: string;
  }): Promise<string | null>;
  completeRun(input: {
    workspaceId: string;
    runId: string;
    scannedCount: number;
    recentCount: number;
    createdCount: number;
    message: string;
  }): Promise<void>;
  failRun(input: { workspaceId: string; runId: string; message: string }): Promise<void>;
  countCandidateCorrections?(
    workspaceId: string,
    candidates: CollectedSportsWatchCandidate[],
  ): Promise<number>;
  saveCandidates(workspaceId: string, candidates: CollectedSportsWatchCandidate[]): Promise<number>;
  listCandidates(workspaceId: string): Promise<SportsWatchCandidate[]>;
  listCandidatePage(
    workspaceId: string,
    input: {
      group: SportsWatchCandidateGroup;
      cursor: CandidateCursor | null;
      limit: number;
    },
  ): Promise<SportsWatchCandidatePage>;
  countCandidates(workspaceId: string): Promise<SportsWatchCandidateTotals>;
  getOldestActiveCandidateAt?(workspaceId: string): Promise<string | null>;
  countCandidatesByAthlete(workspaceId: string): Promise<SportsWatchAthleteCandidateTotals[]>;
  getCandidate(workspaceId: string, candidateId: string): Promise<SportsWatchCandidate | null>;
  reviewCandidate(input: {
    workspaceId: string;
    candidateId: string;
    status: Exclude<SportsWatchAdminStatus, "pending">;
    expectedAdminStatus: SportsWatchAdminStatus;
    expectedVersion: number;
    clerkUserId: string;
  }): Promise<SportsWatchCandidate | null>;
  getValidatedCandidate(workspaceId: string, candidateId: string): Promise<SportsWatchCandidate | null>;
  getArticleCandidates(workspaceId: string, candidateIds: string[]): Promise<SportsWatchCandidate[]>;
  getInterviewCandidates(
    workspaceId: string,
    athleteId: string,
    preferredCandidateId?: string,
  ): Promise<SportsWatchCandidate[]>;
  getBriefCandidates(
    workspaceId: string,
    preferredCandidateId?: string,
  ): Promise<SportsWatchCandidate[]>;
  getManualEntryByIdempotency(
    workspaceId: string,
    idempotencyKey: string,
  ): Promise<SportsWatchManualEntryStored | null>;
  getExactManualEntry(
    workspaceId: string,
    athleteId: string,
    logicalKey: string,
    contentHash: string,
  ): Promise<SportsWatchCandidate | null>;
  listManualEntryDuplicates(
    workspaceId: string,
    athleteId: string,
    eventDate: string,
  ): Promise<Array<{
    candidate: SportsWatchCandidate;
    sourceKey: string;
  }>>;
  createManualEntry(input: {
    workspaceId: string;
    clerkUserId: string;
    candidate: SportsWatchManualEntryCandidateInput;
  }): Promise<SportsWatchCandidate | null>;
  listSwissBindings(workspaceId: string): Promise<SwissBadmintonBinding[]>;
  getActiveSwissBinding(workspaceId: string, athleteId: string): Promise<SwissBadmintonBinding | null>;
  saveSwissBinding(input: {
    workspaceId: string;
    verification: SwissBadmintonIdentityVerification;
    expectedVersion: number;
    clerkUserId: string;
    confirmedAt: string;
  }): Promise<SwissBadmintonBinding | null>;
  disableSwissBinding(input: {
    workspaceId: string;
    athleteId: string;
    expectedVersion: number;
    clerkUserId: string;
  }): Promise<SwissBadmintonBinding | null>;
  listIwwfBindings(workspaceId: string): Promise<IwwfBinding[]>;
  getActiveIwwfBinding(workspaceId: string, athleteId: string): Promise<IwwfBinding | null>;
  saveIwwfBinding(input: {
    workspaceId: string;
    verification: IwwfIdentityVerification;
    expectedVersion: number;
    clerkUserId: string;
    confirmedAt: string;
  }): Promise<IwwfBinding | null>;
  disableIwwfBinding(input: {
    workspaceId: string;
    athleteId: string;
    expectedVersion: number;
    clerkUserId: string;
  }): Promise<IwwfBinding | null>;
  listSafvBindings(workspaceId: string): Promise<SafvBinding[]>;
  getActiveSafvBinding(workspaceId: string, athleteId: string): Promise<SafvBinding | null>;
  saveSafvBinding(input: {
    workspaceId: string;
    verification: SafvTeamVerification;
    expectedVersion: number;
    clerkUserId: string;
    confirmedAt: string;
  }): Promise<SafvBinding | null>;
  disableSafvBinding(input: {
    workspaceId: string;
    athleteId: string;
    expectedVersion: number;
    clerkUserId: string;
  }): Promise<SafvBinding | null>;
  listBeBasketBindings(workspaceId: string): Promise<BeBasketBinding[]>;
  getActiveBeBasketBinding(workspaceId: string, athleteId: string): Promise<BeBasketBinding | null>;
  saveBeBasketBinding(input: {
    workspaceId: string;
    verification: BeBasketBindingVerification;
    expectedVersion: number;
    clerkUserId: string;
    confirmedAt: string;
  }): Promise<BeBasketBinding | null>;
  disableBeBasketBinding(input: {
    workspaceId: string;
    athleteId: string;
    expectedVersion: number;
    clerkUserId: string;
  }): Promise<BeBasketBinding | null>;
  listSwissBasketballBindings(workspaceId: string): Promise<SwissBasketballBinding[]>;
  getActiveSwissBasketballBindings(
    workspaceId: string,
    athleteId: string,
  ): Promise<SwissBasketballBinding[]>;
  saveSwissBasketballBinding(input: {
    workspaceId: string;
    verification: SwissBasketballBindingVerification;
    expectedVersion: number;
    clerkUserId: string;
    confirmedAt: string;
  }): Promise<SwissBasketballBinding | null>;
  disableSwissBasketballBinding(input: {
    workspaceId: string;
    bindingId: string;
    expectedVersion: number;
    clerkUserId: string;
  }): Promise<SwissBasketballBinding | null>;
};

export const PostgresSportsWatchRepository: SportsWatchRepository = {
  async startRun(input) {
    const sql = createContentStorageClient();
    const runId = randomUUID();
    if (!isScheduledSportsWatchRefreshEnabled()) {
      const rows = await sql.query(`
        WITH expired AS (
          UPDATE sports_watch_runs
          SET status = 'failed',
              message = 'Collecte expirée avant sa finalisation.',
              completed_at = NOW()
          WHERE workspace_id = $1
            AND source_key = $2
            AND status = 'running'
            AND expires_at <= $6::timestamptz
        ),
        inserted AS (
          INSERT INTO sports_watch_runs (
            id, workspace_id, source_key, athlete_id, athlete_name_snapshot,
            started_by_clerk_user_id, started_at, expires_at
          ) VALUES (
            $3::uuid, $1, $2, $4, $5, $7, $6::timestamptz,
            $6::timestamptz + INTERVAL '2 minutes'
          )
          ON CONFLICT (workspace_id, source_key) WHERE status = 'running'
          DO NOTHING
          RETURNING id
        )
        SELECT id FROM inserted
      `, [
        input.workspaceId,
        input.sourceKey,
        runId,
        input.athleteId,
        input.athleteName,
        input.now,
        input.clerkUserId,
      ]) as Array<{ id: string }>;
      return rows[0]?.id ?? null;
    }
    const transactionResults = await sql.transaction([
      sql.query("SELECT pg_advisory_xact_lock(hashtext($1))", [input.workspaceId]),
      sql.query(`
      WITH expired AS (
        UPDATE sports_watch_runs
        SET status = 'failed',
            message = 'Collecte expirée avant sa finalisation.',
            completed_at = NOW()
        WHERE workspace_id = $1
          AND source_key = $2
          AND status = 'running'
          AND expires_at <= $6::timestamptz
      ),
      inserted AS (
        INSERT INTO sports_watch_runs (
          id, workspace_id, source_key, athlete_id, athlete_name_snapshot,
          started_by_clerk_user_id, started_at, expires_at
        )
        SELECT
          $3::uuid, $1, $2, $4, $5, $7, $6::timestamptz,
          $6::timestamptz + INTERVAL '2 minutes'
        WHERE (
          $8::uuid IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM sports_watch_refresh_batches
            WHERE id = $8::uuid
              AND workspace_id = $1
              AND status = 'running'
          )
        ) OR (
          $8::uuid IS NULL
          AND NOT EXISTS (
            SELECT 1
            FROM sports_watch_refresh_batches
            WHERE workspace_id = $1
              AND status = 'running'
          )
        )
        ON CONFLICT (workspace_id, source_key) WHERE status = 'running'
        DO NOTHING
        RETURNING id
      )
      SELECT id FROM inserted
    `, [
      input.workspaceId,
      input.sourceKey,
      runId,
      input.athleteId,
      input.athleteName,
      input.now,
      input.clerkUserId,
      input.refreshBatchId ?? null,
    ]),
    ]);
    const rows = transactionResults[1] as Array<{ id: string }>;
    return rows[0]?.id ?? null;
  },

  async completeRun(input) {
    const sql = createContentStorageClient();
    await sql.query(`
      UPDATE sports_watch_runs
      SET status = 'completed',
          scanned_count = $3,
          recent_count = $4,
          created_count = $5,
          message = $6,
          completed_at = NOW()
      WHERE workspace_id = $1 AND id = $2::uuid AND status = 'running'
    `, [
      input.workspaceId,
      input.runId,
      input.scannedCount,
      input.recentCount,
      input.createdCount,
      input.message,
    ]);
  },

  async failRun(input) {
    const sql = createContentStorageClient();
    await sql.query(`
      UPDATE sports_watch_runs
      SET status = 'failed', message = $3, completed_at = NOW()
      WHERE workspace_id = $1 AND id = $2::uuid AND status = 'running'
    `, [input.workspaceId, input.runId, input.message]);
  },

  async countCandidateCorrections(workspaceId, candidates) {
    if (candidates.length === 0) return 0;
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT COUNT(*)::integer AS count
      FROM jsonb_to_recordset($2::jsonb)
        candidate(athlete_id TEXT, logical_key TEXT, content_hash TEXT)
      JOIN LATERAL (
        SELECT stored.content_hash
        FROM sports_watch_candidates stored
        WHERE stored.workspace_id = $1
          AND stored.athlete_id = candidate.athlete_id
          AND stored.logical_key = candidate.logical_key
        ORDER BY stored.created_at DESC
        LIMIT 1
      ) previous ON previous.content_hash <> candidate.content_hash
    `, [
      workspaceId,
      JSON.stringify(candidates.map((candidate) => ({
        athlete_id: candidate.athlete.id,
        logical_key: candidate.logicalKey,
        content_hash: candidate.contentHash,
      }))),
    ]) as Array<{ count: number | string }>;
    return Number(rows[0]?.count ?? 0);
  },

  async saveCandidates(workspaceId, candidates) {
    const sql = createContentStorageClient();
    let createdCount = 0;
    for (const candidate of candidates) {
      const rows = await sql.query(`
        WITH previous AS (
          SELECT id
          FROM sports_watch_candidates
          WHERE workspace_id = $1
            AND athlete_id = $2
            AND logical_key = $3
          ORDER BY created_at DESC
          LIMIT 1
        )
        INSERT INTO sports_watch_candidates (
          id, workspace_id, source_key, athlete_id, athlete_name_snapshot,
          athlete_sport_snapshot, athlete_club_snapshot, source_name, source_url,
          article_url, title, excerpt, result_kind, publication_date,
          event_date_from, event_date_to, collected_at, attribution_status,
          attribution_evidence_json, factual_verification_status,
          logical_key, content_hash, supersedes_candidate_id,
          football_evidence_json
        ) VALUES (
          $4::uuid, $1, $21, $2, $5, $6, $7, $8, $9,
          $10, $11, $12, $13, $14::timestamptz,
          $15::date, $16::date, $17::timestamptz, $18,
          $19::jsonb, $23, $3, $20, (SELECT id FROM previous), $22::jsonb
        )
        ON CONFLICT (workspace_id, athlete_id, logical_key, content_hash)
        DO NOTHING
        RETURNING id
      `, [
        workspaceId,
        candidate.athlete.id,
        candidate.logicalKey,
        randomUUID(),
        candidate.athlete.name,
        candidate.athlete.sport,
        candidate.athlete.club,
        candidate.sourceName,
        candidate.sourceUrl,
        candidate.articleUrl,
        candidate.title,
        candidate.excerpt,
        candidate.resultKind,
        candidate.publicationDate,
        candidate.eventDateFrom,
        candidate.eventDateTo,
        candidate.collectedAt,
        candidate.attributionStatus,
        JSON.stringify(candidate.attributionEvidence),
        candidate.contentHash,
        candidate.sourceKey,
        candidate.footballEvidence ? JSON.stringify(candidate.footballEvidence) : null,
        candidate.verificationStatus ?? "unverified",
      ]) as Array<{ id: string }>;
      if (rows[0]) createdCount += 1;
    }
    return createdCount;
  },

  async listCandidates(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}
      FROM sports_watch_candidates
      WHERE workspace_id = $1
      ORDER BY CASE admin_status WHEN 'pending' THEN 0 WHEN 'validated' THEN 1 ELSE 2 END,
               collected_at DESC
      LIMIT 50
    `, [workspaceId]) as CandidateRow[];
    return rows.map(mapCandidate);
  },

  async listCandidatePage(workspaceId, input) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}
      FROM sports_watch_candidates AS candidate
      WHERE candidate.workspace_id = $1
        AND (
          (
            $2::text IN ('pending', 'validated')
            AND candidate.admin_status = $2::text
            AND NOT EXISTS (
              SELECT 1
              FROM sports_watch_candidates AS replacement
              WHERE replacement.workspace_id = candidate.workspace_id
                AND replacement.supersedes_candidate_id = candidate.id
            )
          )
          OR (
            $2::text = 'history'
            AND (
              candidate.admin_status IN ('exploited', 'rejected', 'dismissed')
              OR EXISTS (
                SELECT 1
                FROM sports_watch_candidates AS replacement
                WHERE replacement.workspace_id = candidate.workspace_id
                  AND replacement.supersedes_candidate_id = candidate.id
              )
            )
          )
        )
        AND (
          $3::timestamptz IS NULL
          OR (candidate.collected_at, candidate.id) < ($3::timestamptz, $4::uuid)
        )
      ORDER BY candidate.collected_at DESC, candidate.id DESC
      LIMIT $5
    `, [
      workspaceId,
      input.group,
      input.cursor?.collectedAt ?? null,
      input.cursor?.id ?? null,
      input.limit + 1,
    ]) as CandidateRow[];
    const hasMore = rows.length > input.limit;
    const items = rows.slice(0, input.limit).map(mapCandidate);
    return {
      group: input.group,
      items,
      hasMore,
      nextCursor: hasMore && items.length > 0
        ? encodeCandidateCursor(items[items.length - 1])
        : null,
      limit: input.limit,
    };
  },

  async countCandidates(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        COUNT(*) FILTER (WHERE admin_status = 'pending') AS pending,
        COUNT(*) FILTER (WHERE admin_status = 'validated') AS validated,
        COUNT(*) FILTER (WHERE admin_status = 'exploited') AS exploited,
        COUNT(*) FILTER (WHERE admin_status = 'rejected') AS rejected,
        COUNT(*) FILTER (WHERE admin_status = 'dismissed') AS dismissed,
        COUNT(*) FILTER (
          WHERE admin_status IN ('pending', 'validated')
            AND EXISTS (
              SELECT 1
              FROM sports_watch_candidates AS replacement
              WHERE replacement.workspace_id = candidate.workspace_id
                AND replacement.supersedes_candidate_id = candidate.id
            )
        ) AS superseded,
        COUNT(*) FILTER (
          WHERE admin_status = 'pending'
            AND EXISTS (
              SELECT 1
              FROM sports_watch_candidates AS replacement
              WHERE replacement.workspace_id = candidate.workspace_id
                AND replacement.supersedes_candidate_id = candidate.id
            )
        ) AS superseded_pending,
        COUNT(*) FILTER (
          WHERE admin_status = 'validated'
            AND EXISTS (
              SELECT 1
              FROM sports_watch_candidates AS replacement
              WHERE replacement.workspace_id = candidate.workspace_id
                AND replacement.supersedes_candidate_id = candidate.id
            )
        ) AS superseded_validated
      FROM sports_watch_candidates AS candidate
      WHERE candidate.workspace_id = $1
    `, [workspaceId]) as CandidateTotalsRow[];
    const row = rows[0];
    return {
      pending: Number(row?.pending ?? 0),
      validated: Number(row?.validated ?? 0),
      exploited: Number(row?.exploited ?? 0),
      rejected: Number(row?.rejected ?? 0),
      dismissed: Number(row?.dismissed ?? 0),
      superseded: Number(row?.superseded ?? 0),
      supersededPending: Number(row?.superseded_pending ?? 0),
      supersededValidated: Number(row?.superseded_validated ?? 0),
    };
  },

  async countCandidatesByAthlete(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        athlete_id,
        MAX(athlete_name_snapshot) AS athlete_name_snapshot,
        COUNT(*) FILTER (WHERE admin_status = 'pending') AS pending,
        COUNT(*) FILTER (WHERE admin_status = 'validated') AS validated
      FROM sports_watch_candidates
      WHERE workspace_id = $1
        AND admin_status IN ('pending', 'validated')
        AND NOT EXISTS (
          SELECT 1
          FROM sports_watch_candidates AS replacement
          WHERE replacement.workspace_id = sports_watch_candidates.workspace_id
            AND replacement.supersedes_candidate_id = sports_watch_candidates.id
        )
      GROUP BY athlete_id
      ORDER BY athlete_id
    `, [workspaceId]) as AthleteCandidateTotalsRow[];
    return rows.map((row) => ({
      athleteId: row.athlete_id,
      athleteName: row.athlete_name_snapshot,
      pending: Number(row.pending),
      validated: Number(row.validated),
    }));
  },

  async getOldestActiveCandidateAt(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT MIN(candidate.created_at) AS oldest_at
      FROM sports_watch_candidates AS candidate
      WHERE candidate.workspace_id = $1
        AND candidate.admin_status IN ('pending', 'validated')
        AND NOT EXISTS (
          SELECT 1
          FROM sports_watch_candidates AS replacement
          WHERE replacement.workspace_id = candidate.workspace_id
            AND replacement.supersedes_candidate_id = candidate.id
        )
    `, [workspaceId]) as Array<{ oldest_at: string | Date | null }>;
    return normalizeTimestamp(rows[0]?.oldest_at ?? null);
  },

  async getCandidate(workspaceId, candidateId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}
      FROM sports_watch_candidates
      WHERE workspace_id = $1 AND id = $2::uuid
      LIMIT 1
    `, [workspaceId, candidateId]) as CandidateRow[];
    return rows[0] ? mapCandidate(rows[0]) : null;
  },

  async reviewCandidate(input) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      WITH changed AS (
        UPDATE sports_watch_candidates
        SET admin_status = $3,
            reviewed_by_clerk_user_id = $4,
            reviewed_at = NOW(),
            dismissed_by_clerk_user_id = CASE
              WHEN $3 = 'dismissed' THEN $4
              ELSE dismissed_by_clerk_user_id
            END,
            dismissed_at = CASE
              WHEN $3 = 'dismissed' THEN NOW()
              ELSE dismissed_at
            END,
            version = version + 1,
            updated_at = NOW()
        WHERE workspace_id = $1
          AND id = $2::uuid
          AND version = $5
          AND admin_status = $6
        RETURNING *
      ),
      logged AS (
        INSERT INTO sports_watch_candidate_events (
          id, workspace_id, candidate_id, action, from_status, to_status,
          actor_clerk_user_id
        )
        SELECT
          $7::uuid,
          workspace_id,
          id,
          CASE WHEN $3 = 'dismissed' THEN 'dismissed' ELSE 'restored' END,
          $6,
          $3,
          $4
        FROM changed
        WHERE ($6 = 'validated' AND $3 = 'dismissed')
           OR ($6 = 'dismissed' AND $3 = 'validated')
      )
      SELECT ${candidateColumns}
      FROM changed
    `, [
      input.workspaceId,
      input.candidateId,
      input.status,
      input.clerkUserId,
      input.expectedVersion,
      input.expectedAdminStatus,
      randomUUID(),
    ]) as CandidateRow[];
    return rows[0] ? mapCandidate(rows[0]) : null;
  },

  async getValidatedCandidate(workspaceId, candidateId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}
      FROM sports_watch_candidates
      WHERE workspace_id = $1
        AND id = $2::uuid
        AND admin_status IN ('validated', 'exploited')
      LIMIT 1
    `, [workspaceId, candidateId]) as CandidateRow[];
    return rows[0] ? mapCandidate(rows[0]) : null;
  },

  async getArticleCandidates(workspaceId, candidateIds) {
    if (candidateIds.length === 0) return [];
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}
      FROM sports_watch_candidates candidate
      WHERE candidate.workspace_id = $1
        AND candidate.id = ANY($2::uuid[])
        AND candidate.admin_status = 'validated'
        AND NOT EXISTS (
          SELECT 1
          FROM sports_watch_candidates replacement
          WHERE replacement.workspace_id = candidate.workspace_id
            AND replacement.supersedes_candidate_id = candidate.id
        )
      ORDER BY array_position($2::uuid[], candidate.id)
    `, [workspaceId, candidateIds]) as CandidateRow[];
    return rows.map(mapCandidate);
  },

  async getInterviewCandidates(workspaceId, athleteId, preferredCandidateId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}
      FROM sports_watch_candidates candidate
      WHERE candidate.workspace_id = $1
        AND candidate.athlete_id = $2
        AND candidate.admin_status IN ('pending', 'validated', 'exploited')
        AND NOT EXISTS (
          SELECT 1
          FROM sports_watch_candidates replacement
          WHERE replacement.workspace_id = candidate.workspace_id
            AND replacement.supersedes_candidate_id = candidate.id
        )
      ORDER BY
        CASE WHEN candidate.id = $3::uuid THEN 0 ELSE 1 END,
        COALESCE(
          candidate.event_date_from::timestamp,
          candidate.publication_date::timestamp,
          candidate.collected_at
        ) DESC,
        candidate.collected_at DESC,
        candidate.id DESC
    `, [workspaceId, athleteId, preferredCandidateId || null]) as CandidateRow[];
    return rows.map(mapCandidate);
  },

  async getBriefCandidates(workspaceId, preferredCandidateId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}
      FROM sports_watch_candidates candidate
      WHERE candidate.workspace_id = $1
        AND candidate.admin_status IN ('validated', 'exploited')
        AND NOT EXISTS (
          SELECT 1
          FROM sports_watch_candidates replacement
          WHERE replacement.workspace_id = candidate.workspace_id
            AND replacement.supersedes_candidate_id = candidate.id
        )
      ORDER BY
        CASE WHEN candidate.id = $2::uuid THEN 0 ELSE 1 END,
        COALESCE(
          candidate.event_date_from::timestamp,
          candidate.publication_date::timestamp,
          candidate.collected_at
        ) DESC,
        candidate.collected_at DESC,
        candidate.id DESC
      LIMIT 12
    `, [workspaceId, preferredCandidateId || null]) as CandidateRow[];
    return rows.map(mapCandidate);
  },

  async getManualEntryByIdempotency(workspaceId, idempotencyKey) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}, content_hash
      FROM sports_watch_candidates
      WHERE workspace_id = $1
        AND source_key = 'manual-entry'
        AND idempotency_key = $2
      LIMIT 1
    `, [workspaceId, idempotencyKey]) as Array<CandidateRow & { content_hash: string }>;
    return rows[0]
      ? { candidate: mapCandidate(rows[0]), contentHash: rows[0].content_hash }
      : null;
  },

  async getExactManualEntry(workspaceId, athleteId, logicalKey, contentHash) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}
      FROM sports_watch_candidates
      WHERE workspace_id = $1
        AND source_key = 'manual-entry'
        AND athlete_id = $2
        AND logical_key = $3
        AND content_hash = $4
      ORDER BY created_at DESC
      LIMIT 1
    `, [workspaceId, athleteId, logicalKey, contentHash]) as CandidateRow[];
    return rows[0] ? mapCandidate(rows[0]) : null;
  },

  async listManualEntryDuplicates(workspaceId, athleteId, eventDate) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT ${candidateColumns}, source_key
      FROM sports_watch_candidates AS candidate
      WHERE workspace_id = $1
        AND athlete_id = $2
        AND event_date_from = $3::date
        AND admin_status IN ('pending', 'validated', 'exploited')
        AND NOT EXISTS (
          SELECT 1
          FROM sports_watch_candidates AS replacement
          WHERE replacement.workspace_id = candidate.workspace_id
            AND replacement.supersedes_candidate_id = candidate.id
        )
      ORDER BY collected_at DESC
      LIMIT 20
    `, [workspaceId, athleteId, eventDate]) as Array<CandidateRow & { source_key: string }>;
    return rows.map((row) => ({
      candidate: mapCandidate(row),
      sourceKey: row.source_key,
    }));
  },

  async createManualEntry(input) {
    const sql = createContentStorageClient();
    const candidate = input.candidate;
    const reviewed = candidate.initialStatus === "validated";
    const rows = await sql.query(`
      WITH previous AS (
        SELECT id
        FROM sports_watch_candidates
        WHERE workspace_id = $1
          AND athlete_id = $2
          AND logical_key = $3
        ORDER BY created_at DESC
        LIMIT 1
      ),
      inserted AS (
        INSERT INTO sports_watch_candidates (
          id, workspace_id, source_key, athlete_id, athlete_name_snapshot,
          athlete_sport_snapshot, athlete_club_snapshot, source_name, source_url,
          article_url, title, excerpt, result_kind, publication_date,
          event_date_from, event_date_to, collected_at, attribution_status,
          attribution_evidence_json, factual_verification_status, admin_status,
          reviewed_by_clerk_user_id, reviewed_at, logical_key, content_hash,
          supersedes_candidate_id, manual_entry_json, created_by_clerk_user_id,
          idempotency_key
        ) VALUES (
          $4::uuid, $1, 'manual-entry', $2, $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13, NULL,
          $14::date, $14::date, $15::timestamptz, 'matched',
          $16::jsonb, 'unverified', $17,
          CASE WHEN $18 THEN $19 ELSE NULL END,
          CASE WHEN $18 THEN $15::timestamptz ELSE NULL END,
          $3, $20, (SELECT id FROM previous),
          $21::jsonb, $19, $22
        )
        ON CONFLICT DO NOTHING
        RETURNING *
      ),
      logged AS (
        INSERT INTO sports_watch_candidate_events (
          id, workspace_id, candidate_id, action, from_status, to_status,
          actor_clerk_user_id, created_at
        )
        SELECT
          $23::uuid, $1, id, 'manual_created', admin_status, admin_status,
          $19, $15::timestamptz
        FROM inserted
        RETURNING candidate_id
      )
      SELECT ${candidateColumns}
      FROM inserted
      WHERE EXISTS (SELECT 1 FROM logged WHERE logged.candidate_id = inserted.id)
    `, [
      input.workspaceId,
      candidate.athlete.id,
      candidate.logicalKey,
      candidate.id,
      candidate.athlete.name,
      candidate.athlete.sport,
      candidate.athlete.club,
      candidate.sourceName,
      candidate.sourceUrl,
      candidate.articleUrl,
      candidate.title,
      candidate.excerpt,
      candidate.resultKind,
      candidate.eventDate,
      candidate.collectedAt,
      JSON.stringify(candidate.attributionEvidence),
      candidate.initialStatus,
      reviewed,
      input.clerkUserId,
      candidate.contentHash,
      JSON.stringify(candidate.metadata),
      candidate.idempotencyKey,
      randomUUID(),
    ]) as CandidateRow[];
    return rows[0] ? mapCandidate(rows[0]) : null;
  },

  async listSwissBindings(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, profile_url, profile_uuid::text AS profile_uuid,
        official_player_id, official_name_snapshot, official_club_snapshot,
        club_comparison, verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
      FROM sports_watch_swiss_bindings
      WHERE workspace_id = $1
      ORDER BY active DESC, updated_at DESC
    `, [workspaceId]) as SwissBindingRow[];
    return rows.map(mapSwissBinding);
  },

  async getActiveSwissBinding(workspaceId, athleteId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, profile_url, profile_uuid::text AS profile_uuid,
        official_player_id, official_name_snapshot, official_club_snapshot,
        club_comparison, verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
      FROM sports_watch_swiss_bindings
      WHERE workspace_id = $1 AND athlete_id = $2 AND active
      LIMIT 1
    `, [workspaceId, athleteId]) as SwissBindingRow[];
    return rows[0] ? mapSwissBinding(rows[0]) : null;
  },

  async saveSwissBinding(input) {
    const sql = createContentStorageClient();
    const official = input.verification.officialIdentity;
    const rows = await sql.query(`
      INSERT INTO sports_watch_swiss_bindings (
        id, workspace_id, athlete_id, profile_url, profile_uuid,
        official_player_id, official_name_snapshot, official_club_snapshot,
        club_comparison, verification_evidence_json, verified_at,
        confirmed_by_clerk_user_id, confirmed_at
      )
      SELECT
        $1::uuid, $2, $3, $4, $5::uuid,
        $6, $7, $8, $9, $10::jsonb, $11::timestamptz, $12, $13::timestamptz
      WHERE $14 = 0
         OR EXISTS (
           SELECT 1
           FROM sports_watch_swiss_bindings
           WHERE workspace_id = $2 AND athlete_id = $3
         )
      ON CONFLICT (workspace_id, athlete_id) DO UPDATE
      SET profile_url = EXCLUDED.profile_url,
          profile_uuid = EXCLUDED.profile_uuid,
          official_player_id = EXCLUDED.official_player_id,
          official_name_snapshot = EXCLUDED.official_name_snapshot,
          official_club_snapshot = EXCLUDED.official_club_snapshot,
          club_comparison = EXCLUDED.club_comparison,
          verification_evidence_json = EXCLUDED.verification_evidence_json,
          verified_at = EXCLUDED.verified_at,
          confirmed_by_clerk_user_id = EXCLUDED.confirmed_by_clerk_user_id,
          confirmed_at = EXCLUDED.confirmed_at,
          active = TRUE,
          disabled_by_clerk_user_id = NULL,
          disabled_at = NULL,
          version = sports_watch_swiss_bindings.version + 1,
          updated_at = NOW()
      WHERE sports_watch_swiss_bindings.version = $14
      RETURNING
        id, athlete_id, profile_url, profile_uuid::text AS profile_uuid,
        official_player_id, official_name_snapshot, official_club_snapshot,
        club_comparison, verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
    `, [
      randomUUID(),
      input.workspaceId,
      input.verification.athlete.id,
      official.profileUrl,
      official.profileUuid,
      official.playerId,
      official.name,
      official.club,
      input.verification.clubComparison,
      JSON.stringify(input.verification.evidence),
      input.verification.verifiedAt,
      input.clerkUserId,
      input.confirmedAt,
      input.expectedVersion,
    ]) as SwissBindingRow[];
    return rows[0] ? mapSwissBinding(rows[0]) : null;
  },

  async disableSwissBinding(input) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      UPDATE sports_watch_swiss_bindings
      SET active = FALSE,
          disabled_by_clerk_user_id = $4,
          disabled_at = NOW(),
          version = version + 1,
          updated_at = NOW()
      WHERE workspace_id = $1
        AND athlete_id = $2
        AND version = $3
        AND active
      RETURNING
        id, athlete_id, profile_url, profile_uuid::text AS profile_uuid,
        official_player_id, official_name_snapshot, official_club_snapshot,
        club_comparison, verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
    `, [
      input.workspaceId,
      input.athleteId,
      input.expectedVersion,
      input.clerkUserId,
    ]) as SwissBindingRow[];
    return rows[0] ? mapSwissBinding(rows[0]) : null;
  },

  async listIwwfBindings(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, profile_url, official_athlete_id,
        official_name_snapshot, official_birth_year_snapshot,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
      FROM sports_watch_iwwf_bindings
      WHERE workspace_id = $1
      ORDER BY active DESC, updated_at DESC
    `, [workspaceId]) as IwwfBindingRow[];
    return rows.map(mapIwwfBinding);
  },

  async getActiveIwwfBinding(workspaceId, athleteId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, profile_url, official_athlete_id,
        official_name_snapshot, official_birth_year_snapshot,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
      FROM sports_watch_iwwf_bindings
      WHERE workspace_id = $1 AND athlete_id = $2 AND active
      LIMIT 1
    `, [workspaceId, athleteId]) as IwwfBindingRow[];
    return rows[0] ? mapIwwfBinding(rows[0]) : null;
  },

  async saveIwwfBinding(input) {
    const sql = createContentStorageClient();
    const official = input.verification.officialIdentity;
    const rows = await sql.query(`
      INSERT INTO sports_watch_iwwf_bindings (
        id, workspace_id, athlete_id, profile_url, official_athlete_id,
        official_name_snapshot, official_birth_year_snapshot,
        verification_evidence_json, verified_at,
        confirmed_by_clerk_user_id, confirmed_at
      )
      SELECT
        $1::uuid, $2, $3, $4, $5,
        $6, $7, $8::jsonb, $9::timestamptz, $10, $11::timestamptz
      WHERE $12 = 0
         OR EXISTS (
           SELECT 1
           FROM sports_watch_iwwf_bindings
           WHERE workspace_id = $2 AND athlete_id = $3
         )
      ON CONFLICT (workspace_id, athlete_id) DO UPDATE
      SET profile_url = EXCLUDED.profile_url,
          official_athlete_id = EXCLUDED.official_athlete_id,
          official_name_snapshot = EXCLUDED.official_name_snapshot,
          official_birth_year_snapshot = EXCLUDED.official_birth_year_snapshot,
          verification_evidence_json = EXCLUDED.verification_evidence_json,
          verified_at = EXCLUDED.verified_at,
          confirmed_by_clerk_user_id = EXCLUDED.confirmed_by_clerk_user_id,
          confirmed_at = EXCLUDED.confirmed_at,
          active = TRUE,
          disabled_by_clerk_user_id = NULL,
          disabled_at = NULL,
          version = sports_watch_iwwf_bindings.version + 1,
          updated_at = NOW()
      WHERE sports_watch_iwwf_bindings.version = $12
      RETURNING
        id, athlete_id, profile_url, official_athlete_id,
        official_name_snapshot, official_birth_year_snapshot,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
    `, [
      randomUUID(),
      input.workspaceId,
      input.verification.athlete.id,
      official.profileUrl,
      official.athleteId,
      official.name,
      official.birthYear,
      JSON.stringify(input.verification.evidence),
      input.verification.verifiedAt,
      input.clerkUserId,
      input.confirmedAt,
      input.expectedVersion,
    ]) as IwwfBindingRow[];
    return rows[0] ? mapIwwfBinding(rows[0]) : null;
  },

  async disableIwwfBinding(input) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      UPDATE sports_watch_iwwf_bindings
      SET active = FALSE,
          disabled_by_clerk_user_id = $4,
          disabled_at = NOW(),
          version = version + 1,
          updated_at = NOW()
      WHERE workspace_id = $1
        AND athlete_id = $2
        AND version = $3
        AND active
      RETURNING
        id, athlete_id, profile_url, official_athlete_id,
        official_name_snapshot, official_birth_year_snapshot,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
    `, [
      input.workspaceId,
      input.athleteId,
      input.expectedVersion,
      input.clerkUserId,
    ]) as IwwfBindingRow[];
    return rows[0] ? mapIwwfBinding(rows[0]) : null;
  },

  async listSafvBindings(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, schedule_url, league_id, official_team_id,
        official_team_name_snapshot, competition_name_snapshot,
        season_id_snapshot, season_name_snapshot, club_comparison,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
      FROM sports_watch_safv_bindings
      WHERE workspace_id = $1
      ORDER BY active DESC, updated_at DESC
    `, [workspaceId]) as SafvBindingRow[];
    return rows.map(mapSafvBinding);
  },

  async getActiveSafvBinding(workspaceId, athleteId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, schedule_url, league_id, official_team_id,
        official_team_name_snapshot, competition_name_snapshot,
        season_id_snapshot, season_name_snapshot, club_comparison,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
      FROM sports_watch_safv_bindings
      WHERE workspace_id = $1 AND athlete_id = $2 AND active
      LIMIT 1
    `, [workspaceId, athleteId]) as SafvBindingRow[];
    return rows[0] ? mapSafvBinding(rows[0]) : null;
  },

  async saveSafvBinding(input) {
    const sql = createContentStorageClient();
    const official = input.verification.officialTeam;
    const rows = await sql.query(`
      INSERT INTO sports_watch_safv_bindings (
        id, workspace_id, athlete_id, schedule_url, league_id,
        official_team_id, official_team_name_snapshot,
        competition_name_snapshot, season_id_snapshot, season_name_snapshot,
        club_comparison, verification_evidence_json, verified_at,
        confirmed_by_clerk_user_id, confirmed_at
      )
      SELECT
        $1::uuid, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12::jsonb, $13::timestamptz, $14, $15::timestamptz
      WHERE $16 = 0
         OR EXISTS (
           SELECT 1
           FROM sports_watch_safv_bindings
           WHERE workspace_id = $2 AND athlete_id = $3
         )
      ON CONFLICT (workspace_id, athlete_id) DO UPDATE
      SET schedule_url = EXCLUDED.schedule_url,
          league_id = EXCLUDED.league_id,
          official_team_id = EXCLUDED.official_team_id,
          official_team_name_snapshot = EXCLUDED.official_team_name_snapshot,
          competition_name_snapshot = EXCLUDED.competition_name_snapshot,
          season_id_snapshot = EXCLUDED.season_id_snapshot,
          season_name_snapshot = EXCLUDED.season_name_snapshot,
          club_comparison = EXCLUDED.club_comparison,
          verification_evidence_json = EXCLUDED.verification_evidence_json,
          verified_at = EXCLUDED.verified_at,
          confirmed_by_clerk_user_id = EXCLUDED.confirmed_by_clerk_user_id,
          confirmed_at = EXCLUDED.confirmed_at,
          active = TRUE,
          disabled_by_clerk_user_id = NULL,
          disabled_at = NULL,
          version = sports_watch_safv_bindings.version + 1,
          updated_at = NOW()
      WHERE sports_watch_safv_bindings.version = $16
      RETURNING
        id, athlete_id, schedule_url, league_id, official_team_id,
        official_team_name_snapshot, competition_name_snapshot,
        season_id_snapshot, season_name_snapshot, club_comparison,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
    `, [
      randomUUID(),
      input.workspaceId,
      input.verification.athlete.id,
      official.scheduleUrl,
      official.leagueId,
      official.teamId,
      official.teamName,
      official.competitionName,
      official.seasonId,
      official.seasonName,
      input.verification.clubComparison,
      JSON.stringify(input.verification.evidence),
      input.verification.verifiedAt,
      input.clerkUserId,
      input.confirmedAt,
      input.expectedVersion,
    ]) as SafvBindingRow[];
    return rows[0] ? mapSafvBinding(rows[0]) : null;
  },

  async disableSafvBinding(input) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      UPDATE sports_watch_safv_bindings
      SET active = FALSE,
          disabled_by_clerk_user_id = $4,
          disabled_at = NOW(),
          version = version + 1,
          updated_at = NOW()
      WHERE workspace_id = $1
        AND athlete_id = $2
        AND version = $3
        AND active
      RETURNING
        id, athlete_id, schedule_url, league_id, official_team_id,
        official_team_name_snapshot, competition_name_snapshot,
        season_id_snapshot, season_name_snapshot, club_comparison,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
    `, [
      input.workspaceId,
      input.athleteId,
      input.expectedVersion,
      input.clerkUserId,
    ]) as SafvBindingRow[];
    return rows[0] ? mapSafvBinding(rows[0]) : null;
  },

  async listBeBasketBindings(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, calendar_url, team_slug, team_name_snapshot,
        player_name_snapshot, verification_evidence_json, verified_at,
        confirmed_at, active, disabled_at, version
      FROM sports_watch_bebasket_bindings
      WHERE workspace_id = $1
      ORDER BY active DESC, updated_at DESC
    `, [workspaceId]) as BeBasketBindingRow[];
    return rows.map(mapBeBasketBinding);
  },

  async getActiveBeBasketBinding(workspaceId, athleteId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, calendar_url, team_slug, team_name_snapshot,
        player_name_snapshot, verification_evidence_json, verified_at,
        confirmed_at, active, disabled_at, version
      FROM sports_watch_bebasket_bindings
      WHERE workspace_id = $1 AND athlete_id = $2 AND active
      LIMIT 1
    `, [workspaceId, athleteId]) as BeBasketBindingRow[];
    return rows[0] ? mapBeBasketBinding(rows[0]) : null;
  },

  async saveBeBasketBinding(input) {
    const sql = createContentStorageClient();
    const official = input.verification.officialIdentity;
    const rows = await sql.query(`
      INSERT INTO sports_watch_bebasket_bindings (
        id, workspace_id, athlete_id, calendar_url, team_slug,
        team_name_snapshot, player_name_snapshot, verification_evidence_json,
        verified_at, confirmed_by_clerk_user_id, confirmed_at
      )
      SELECT
        $1::uuid, $2, $3, $4, $5,
        $6, $7, $8::jsonb, $9::timestamptz, $10, $11::timestamptz
      WHERE $12 = 0
         OR EXISTS (
           SELECT 1
           FROM sports_watch_bebasket_bindings
           WHERE workspace_id = $2 AND athlete_id = $3
         )
      ON CONFLICT (workspace_id, athlete_id) DO UPDATE
      SET calendar_url = EXCLUDED.calendar_url,
          team_slug = EXCLUDED.team_slug,
          team_name_snapshot = EXCLUDED.team_name_snapshot,
          player_name_snapshot = EXCLUDED.player_name_snapshot,
          verification_evidence_json = EXCLUDED.verification_evidence_json,
          verified_at = EXCLUDED.verified_at,
          confirmed_by_clerk_user_id = EXCLUDED.confirmed_by_clerk_user_id,
          confirmed_at = EXCLUDED.confirmed_at,
          active = TRUE,
          disabled_by_clerk_user_id = NULL,
          disabled_at = NULL,
          version = sports_watch_bebasket_bindings.version + 1,
          updated_at = NOW()
      WHERE sports_watch_bebasket_bindings.version = $12
      RETURNING
        id, athlete_id, calendar_url, team_slug, team_name_snapshot,
        player_name_snapshot, verification_evidence_json, verified_at,
        confirmed_at, active, disabled_at, version
    `, [
      randomUUID(),
      input.workspaceId,
      input.verification.athlete.id,
      official.calendarUrl,
      official.teamSlug,
      official.teamName,
      official.playerName,
      JSON.stringify(input.verification.evidence),
      input.verification.verifiedAt,
      input.clerkUserId,
      input.confirmedAt,
      input.expectedVersion,
    ]) as BeBasketBindingRow[];
    return rows[0] ? mapBeBasketBinding(rows[0]) : null;
  },

  async disableBeBasketBinding(input) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      UPDATE sports_watch_bebasket_bindings
      SET active = FALSE,
          disabled_by_clerk_user_id = $4,
          disabled_at = NOW(),
          version = version + 1,
          updated_at = NOW()
      WHERE workspace_id = $1
        AND athlete_id = $2
        AND version = $3
        AND active
      RETURNING
        id, athlete_id, calendar_url, team_slug, team_name_snapshot,
        player_name_snapshot, verification_evidence_json, verified_at,
        confirmed_at, active, disabled_at, version
    `, [
      input.workspaceId,
      input.athleteId,
      input.expectedVersion,
      input.clerkUserId,
    ]) as BeBasketBindingRow[];
    return rows[0] ? mapBeBasketBinding(rows[0]) : null;
  },

  async listSwissBasketballBindings(workspaceId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, schedule_url, federation_id, season_id,
        season_name_snapshot, league_id, league_name_snapshot,
        official_team_id, official_team_name_snapshot, official_club_id,
        official_player_id, official_player_name_snapshot,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
      FROM sports_watch_swiss_basketball_bindings
      WHERE workspace_id = $1
      ORDER BY active DESC, athlete_id, league_name_snapshot, official_team_name_snapshot
    `, [workspaceId]) as SwissBasketballBindingRow[];
    return rows.map(mapSwissBasketballBinding);
  },

  async getActiveSwissBasketballBindings(workspaceId, athleteId) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT
        id, athlete_id, schedule_url, federation_id, season_id,
        season_name_snapshot, league_id, league_name_snapshot,
        official_team_id, official_team_name_snapshot, official_club_id,
        official_player_id, official_player_name_snapshot,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
      FROM sports_watch_swiss_basketball_bindings
      WHERE workspace_id = $1 AND athlete_id = $2 AND active
      ORDER BY league_name_snapshot, official_team_name_snapshot
    `, [workspaceId, athleteId]) as SwissBasketballBindingRow[];
    return rows.map(mapSwissBasketballBinding);
  },

  async saveSwissBasketballBinding(input) {
    const sql = createContentStorageClient();
    const official = input.verification.officialIdentity;
    const rows = await sql.query(`
      INSERT INTO sports_watch_swiss_basketball_bindings (
        id, workspace_id, athlete_id, schedule_url, federation_id,
        season_id, season_name_snapshot, league_id, league_name_snapshot,
        official_team_id, official_team_name_snapshot, official_club_id,
        official_player_id, official_player_name_snapshot,
        verification_evidence_json, verified_at,
        confirmed_by_clerk_user_id, confirmed_at
      )
      SELECT
        $1::uuid, $2, $3, $4, $5,
        $6, $7, $8, $9,
        $10, $11, $12,
        $13, $14,
        $15::jsonb, $16::timestamptz,
        $17, $18::timestamptz
      WHERE $19 = 0
         OR EXISTS (
           SELECT 1
           FROM sports_watch_swiss_basketball_bindings
           WHERE workspace_id = $2
             AND athlete_id = $3
             AND season_id = $6
             AND league_id = $8
             AND official_team_id = $10
         )
      ON CONFLICT (
        workspace_id, athlete_id, season_id, league_id, official_team_id
      ) DO UPDATE
      SET schedule_url = EXCLUDED.schedule_url,
          federation_id = EXCLUDED.federation_id,
          season_name_snapshot = EXCLUDED.season_name_snapshot,
          league_name_snapshot = EXCLUDED.league_name_snapshot,
          official_team_name_snapshot = EXCLUDED.official_team_name_snapshot,
          official_club_id = EXCLUDED.official_club_id,
          official_player_id = EXCLUDED.official_player_id,
          official_player_name_snapshot = EXCLUDED.official_player_name_snapshot,
          verification_evidence_json = EXCLUDED.verification_evidence_json,
          verified_at = EXCLUDED.verified_at,
          confirmed_by_clerk_user_id = EXCLUDED.confirmed_by_clerk_user_id,
          confirmed_at = EXCLUDED.confirmed_at,
          active = TRUE,
          disabled_by_clerk_user_id = NULL,
          disabled_at = NULL,
          version = sports_watch_swiss_basketball_bindings.version + 1,
          updated_at = NOW()
      WHERE sports_watch_swiss_basketball_bindings.version = $19
      RETURNING
        id, athlete_id, schedule_url, federation_id, season_id,
        season_name_snapshot, league_id, league_name_snapshot,
        official_team_id, official_team_name_snapshot, official_club_id,
        official_player_id, official_player_name_snapshot,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
    `, [
      randomUUID(),
      input.workspaceId,
      input.verification.athlete.id,
      official.scheduleUrl,
      official.federationId,
      official.seasonId,
      official.seasonName,
      official.leagueId,
      official.leagueName,
      official.teamId,
      official.teamName,
      official.clubId,
      official.playerId,
      official.playerName,
      JSON.stringify(input.verification.evidence),
      input.verification.verifiedAt,
      input.clerkUserId,
      input.confirmedAt,
      input.expectedVersion,
    ]) as SwissBasketballBindingRow[];
    return rows[0] ? mapSwissBasketballBinding(rows[0]) : null;
  },

  async disableSwissBasketballBinding(input) {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      UPDATE sports_watch_swiss_basketball_bindings
      SET active = FALSE,
          disabled_by_clerk_user_id = $4,
          disabled_at = NOW(),
          version = version + 1,
          updated_at = NOW()
      WHERE workspace_id = $1
        AND id = $2::uuid
        AND version = $3
        AND active
      RETURNING
        id, athlete_id, schedule_url, federation_id, season_id,
        season_name_snapshot, league_id, league_name_snapshot,
        official_team_id, official_team_name_snapshot, official_club_id,
        official_player_id, official_player_name_snapshot,
        verification_evidence_json, verified_at, confirmed_at,
        active, disabled_at, version
    `, [
      input.workspaceId,
      input.bindingId,
      input.expectedVersion,
      input.clerkUserId,
    ]) as SwissBasketballBindingRow[];
    return rows[0] ? mapSwissBasketballBinding(rows[0]) : null;
  },
};
