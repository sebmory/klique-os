import { randomUUID } from "node:crypto";
import { AthletePassportBasketballHistoryRepository } from "@/lib/athlete-passports/basketball-history-repository";
import { collectSwissBasketballHistoricalPreview } from "@/lib/athlete-passports/swiss-basketball-history";
import { createContentStorageClient } from "@/lib/content-storage/db";
import { PostgresSportsWatchRepository } from "@/lib/sports-watch/repository";
import type {
  AthletePassportBasketballOfficialBinding,
  AthletePassportRefreshState,
} from "@/types/athlete-passport";
import type {
  SportsWatchCollectionSourceKey,
  SportsWatchRunResult,
} from "@/types/sports-watch";

const AUTOMATIC_ACTOR = "player-passport-automatic-refresh";
const REFRESH_SOURCES = new Set<SportsWatchCollectionSourceKey>([
  "swiss-badminton",
  "swiss-basketball",
]);

type RefreshSource = AthletePassportRefreshState["sourceKey"];
type ClaimResult =
  | { status: "claimed"; leaseToken: string }
  | { status: "missing_passport" }
  | { status: "busy" };

type StateRow = {
  source_key: RefreshSource;
  status: AthletePassportRefreshState["status"];
  last_attempt_at: string | Date | null;
  last_successful_at: string | Date | null;
  coverage: AthletePassportRefreshState["coverage"];
  created_count: number | string;
  corrected_count: number | string;
  error: string | null;
};

const timestamp = (value: string | Date | null): string | null =>
  value === null ? null : value instanceof Date ? value.toISOString() : value;

const mapState = (row: StateRow): AthletePassportRefreshState => ({
  sourceKey: row.source_key,
  status: row.status,
  lastAttemptAt: timestamp(row.last_attempt_at),
  lastSuccessfulAt: timestamp(row.last_successful_at),
  coverage: row.coverage,
  createdCount: Number(row.created_count),
  correctedCount: Number(row.corrected_count),
  error: row.error,
});

const coverageFromResult = (
  result: SportsWatchRunResult,
): NonNullable<AthletePassportRefreshState["coverage"]> =>
  result.observations?.some((observation) => observation.status === "binding_error")
    ? "partial"
    : "complete";

const confirmedBasketballBinding = async (
  workspaceId: string,
  athleteId: string,
): Promise<AthletePassportBasketballOfficialBinding> => {
  const bindings = await PostgresSportsWatchRepository.getActiveSwissBasketballBindings(
    workspaceId,
    athleteId,
  );
  const personIds = new Set(bindings.map((binding) => binding.officialIdentity.playerId));
  if (bindings.length === 0 || personIds.size !== 1) {
    throw new Error(
      "L’actualisation Passport exige un rattachement Swiss Basketball actif et non ambigu.",
    );
  }
  return {
    officialPersonId: bindings[0].officialIdentity.playerId,
    officialName: bindings[0].officialIdentity.playerName,
    confirmedAt: bindings[0].confirmedAt,
  };
};

const claim = async (
  workspaceId: string,
  athleteId: string,
  sourceKey: RefreshSource,
): Promise<ClaimResult> => {
  const sql = createContentStorageClient();
  const leaseToken = randomUUID();
  const rows = await sql.query(`
    INSERT INTO athlete_passport_refresh_state (
      workspace_id, athlete_id, source_key, status, lease_token,
      lease_expires_at, last_attempt_at, error
    )
    SELECT $1, $2, $3, 'running', $4::uuid, NOW() + INTERVAL '6 minutes', NOW(), NULL
    WHERE EXISTS (
      SELECT 1 FROM athlete_passports
      WHERE workspace_id = $1 AND athlete_id = $2
    )
    ON CONFLICT (workspace_id, athlete_id, source_key) DO UPDATE
    SET status = 'running',
        lease_token = EXCLUDED.lease_token,
        lease_expires_at = EXCLUDED.lease_expires_at,
        last_attempt_at = NOW(),
        error = NULL,
        updated_at = NOW()
    WHERE athlete_passport_refresh_state.status <> 'running'
       OR athlete_passport_refresh_state.lease_expires_at <= NOW()
    RETURNING lease_token::text AS lease_token
  `, [workspaceId, athleteId, sourceKey, leaseToken]) as Array<{ lease_token: string }>;
  if (rows[0]) return { status: "claimed", leaseToken: rows[0].lease_token };
  const passportRows = await sql.query(`
    SELECT EXISTS (
      SELECT 1
      FROM athlete_passports
      WHERE workspace_id = $1 AND athlete_id = $2
    ) AS exists
  `, [workspaceId, athleteId]) as Array<{ exists: boolean }>;
  return {
    status: passportRows[0]?.exists ? "busy" : "missing_passport",
  };
};

const complete = async (input: {
  workspaceId: string;
  athleteId: string;
  sourceKey: RefreshSource;
  leaseToken: string;
  coverage: NonNullable<AthletePassportRefreshState["coverage"]>;
  createdCount: number;
  correctedCount: number;
}): Promise<void> => {
  const sql = createContentStorageClient();
  const rows = await sql.query(`
    UPDATE athlete_passport_refresh_state
    SET status = 'idle', lease_token = NULL, lease_expires_at = NULL,
        last_successful_at = NOW(), coverage = $5,
        created_count = $6, corrected_count = $7, error = NULL, updated_at = NOW()
    WHERE workspace_id = $1 AND athlete_id = $2 AND source_key = $3
      AND lease_token = $4::uuid AND status = 'running'
    RETURNING source_key
  `, [
    input.workspaceId, input.athleteId, input.sourceKey, input.leaseToken,
    input.coverage, input.createdCount, input.correctedCount,
  ]) as Array<{ source_key: string }>;
  if (!rows[0]) throw new Error("La lease d’actualisation du Passport n’est plus valide.");
};

const fail = async (input: {
  workspaceId: string;
  athleteId: string;
  sourceKey: RefreshSource;
  leaseToken: string;
  message: string;
}): Promise<void> => {
  const sql = createContentStorageClient();
  await sql.query(`
    UPDATE athlete_passport_refresh_state
    SET status = 'failed', lease_token = NULL, lease_expires_at = NULL,
        error = $5, updated_at = NOW()
    WHERE workspace_id = $1 AND athlete_id = $2 AND source_key = $3
      AND lease_token = $4::uuid AND status = 'running'
  `, [
    input.workspaceId, input.athleteId, input.sourceKey, input.leaseToken, input.message,
  ]);
};

type AutomaticRefreshDependencies = {
  claim: typeof claim;
  complete: typeof complete;
  fail: typeof fail;
  confirmedBasketballBinding: typeof confirmedBasketballBinding;
  collectBasketballPreview: typeof collectSwissBasketballHistoricalPreview;
  saveBasketballRefresh: typeof AthletePassportBasketballHistoryRepository.saveAutomaticRefresh;
};

const defaultDependencies: AutomaticRefreshDependencies = {
  claim,
  complete,
  fail,
  confirmedBasketballBinding,
  collectBasketballPreview: collectSwissBasketballHistoricalPreview,
  saveBasketballRefresh: AthletePassportBasketballHistoryRepository.saveAutomaticRefresh,
};

export class AthletePassportRefreshConflictError extends Error {
  constructor() {
    super("Une actualisation du Player Passport est déjà en cours.");
    this.name = "AthletePassportRefreshConflictError";
  }
}

export const createAthletePassportAutomaticRefresh = (
  overrides: Partial<AutomaticRefreshDependencies> = {},
) => {
  const dependencies = { ...defaultDependencies, ...overrides };
  return {
  async listStates(
    workspaceId: string,
    athleteId: string,
  ): Promise<AthletePassportRefreshState[]> {
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT source_key, status, last_attempt_at, last_successful_at, coverage,
             created_count, corrected_count, error
      FROM athlete_passport_refresh_state
      WHERE workspace_id = $1 AND athlete_id = $2
      ORDER BY source_key
    `, [workspaceId, athleteId]) as StateRow[];
    return rows.map(mapState);
  },

  async run(input: {
    workspaceId: string;
    athleteId: string;
    sourceKey: SportsWatchCollectionSourceKey;
    actorClerkUserId?: string;
  }, execute: () => Promise<SportsWatchRunResult>): Promise<SportsWatchRunResult> {
    if (!REFRESH_SOURCES.has(input.sourceKey)) return execute();
    const sourceKey = input.sourceKey as RefreshSource;
    const claimed = await dependencies.claim(
      input.workspaceId,
      input.athleteId,
      sourceKey,
    );
    if (claimed.status === "missing_passport") return execute();
    if (claimed.status === "busy") throw new AthletePassportRefreshConflictError();
    const leaseToken = claimed.leaseToken;
    try {
      const result = await execute();
      let correctedCount = result.correctedCount ?? 0;
      let createdCount = Math.max(0, result.createdCount - correctedCount);
      let coverage = coverageFromResult(result);
      if (sourceKey === "swiss-basketball") {
        const confirmedBinding = await dependencies.confirmedBasketballBinding(
          input.workspaceId,
          input.athleteId,
        );
        const preview = await dependencies.collectBasketballPreview(
          confirmedBinding.officialPersonId,
          { lookbackDays: 30 },
        );
        const saved = await dependencies.saveBasketballRefresh({
          workspaceId: input.workspaceId,
          athleteId: input.athleteId,
          actorClerkUserId: input.actorClerkUserId ?? AUTOMATIC_ACTOR,
          preview,
          confirmedBinding,
        });
        createdCount = saved.createdCount;
        correctedCount = saved.correctedCount;
        coverage = preview.summaries.some((summary) => summary.sourceCoverage !== "verified")
          ? "partial"
          : "complete";
      }
      await dependencies.complete({
        workspaceId: input.workspaceId,
        athleteId: input.athleteId,
        sourceKey,
        leaseToken,
        coverage,
        createdCount,
        correctedCount,
      });
      return {
        ...result,
        message: [
          result.message,
          `Passport actualisé : ${createdCount} nouveauté(s), ${correctedCount} correction(s).`,
        ].join(" "),
      };
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "L’actualisation du Player Passport a échoué.";
      await dependencies.fail({
        workspaceId: input.workspaceId,
        athleteId: input.athleteId,
        sourceKey,
        leaseToken,
        message,
      });
      throw error;
    }
  },
  };
};

export const AthletePassportAutomaticRefresh = createAthletePassportAutomaticRefresh();
