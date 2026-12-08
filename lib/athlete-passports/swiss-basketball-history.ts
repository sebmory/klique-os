import { createHash } from "node:crypto";
import type {
  AthletePassportBasketballHistoricalPreview,
  AthletePassportBasketballHistoricalSummary,
  AthletePassportBasketballOfficialMetric,
} from "@/types/athlete-passport";

const BASE_URL = "https://swiss.basketball/basketplan/";
const MAX_RESPONSE_BYTES = 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_GAME_SHEETS = 120;
const GAME_SHEET_CONCURRENCY = 6;

export const BASKETBALL_HISTORY_PILOT_SCOPE = {
  federationId: "12",
  seasonIds: ["30", "31"],
  leagueIds: ["6", "7"],
} as const;

type Dependencies = {
  fetch: typeof fetch;
  now: () => Date;
};

type Phase = {
  seasonId: string;
  season: string;
  leagueId: string;
  competition: string;
  leagueHoldingId: string;
  name: string;
  teamId: string;
  team: string;
  officialGameCount: number;
  metrics: Record<MetricKey, number | null>;
};

type MetricKey =
  | "minutes"
  | "points"
  | "rebounds"
  | "assists"
  | "steals"
  | "blocks"
  | "fieldGoalsMade"
  | "fieldGoalsAttempted";

const metricTags: Record<Exclude<MetricKey, "fieldGoalsMade" | "fieldGoalsAttempted">, string> = {
  minutes: "minAv",
  points: "pointsAv",
  rebounds: "reboundsTotalAv",
  assists: "assistsAv",
  steals: "recapturedBallesAv",
  blocks: "blocksAv",
};

export class SwissBasketballHistoryError extends Error {
  constructor(message: string) {
    super(`Historique Swiss Basketball : ${message}`);
    this.name = "SwissBasketballHistoryError";
  }
}

const fail = (message: string): never => {
  throw new SwissBasketballHistoryError(message);
};

const requireNumericId = (value: string, label: string): string => {
  const id = value.trim();
  if (!/^\d+$/.test(id)) fail(`${label} invalide.`);
  return id;
};

const decodeXml = (value: string): string => value
  .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number.parseInt(decimal, 10)))
  .replace(/&quot;/g, "\"")
  .replace(/&apos;/g, "'")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&amp;/g, "&");

const attributes = (value: string): Record<string, string> => {
  const result: Record<string, string> = {};
  for (const match of value.matchAll(/([A-Za-z0-9_:-]+)="([^"]*)"/g)) {
    result[match[1]] = decodeXml(match[2]);
  }
  return result;
};

const integer = (value: string | undefined): number | null => {
  if (!value || !/^-?\d+$/.test(value)) return null;
  return Number.parseInt(value, 10);
};

const metricSum = (block: string, tag: string): number | null => {
  const match = block.match(new RegExp(`<${tag}\\b([^>]*)\\/?`));
  if (!match) return null;
  const item = attributes(match[1]);
  return integer(item.sum);
};

const combinedMetric = (
  block: string,
  tags: string[],
): number | null => {
  const values = tags.map((tag) => metricSum(block, tag));
  if (values.some((value) => value === null)) return null;
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
};

const childId = (block: string, tag: string): string | null =>
  block.match(new RegExp(`<${tag}\\b[^>]*\\bid="(\\d+)"`))?.[1] ?? null;

const fetchXml = async (url: string, dependencies: Dependencies): Promise<string> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await dependencies.fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/xml,text/xml;q=0.9,*/*;q=0.1" },
      signal: controller.signal,
    });
    if (!response.ok) fail(`la source a répondu HTTP ${response.status}.`);
    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (contentLength > MAX_RESPONSE_BYTES) fail("la réponse dépasse la taille autorisée.");
    const body = await response.text();
    if (new TextEncoder().encode(body).byteLength > MAX_RESPONSE_BYTES) {
      fail("la réponse dépasse la taille autorisée.");
    }
    if (!body.includes("<basketplan")) fail("la réponse XML publique est invalide.");
    return body;
  } catch (error) {
    if (error instanceof SwissBasketballHistoryError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      return fail("la source n’a pas répondu dans le délai autorisé.");
    }
    return fail(error instanceof Error ? error.message : "la lecture de la source a échoué.");
  } finally {
    clearTimeout(timer);
  }
};

const personUrl = (personId: string): string =>
  `${BASE_URL}showPersonStatisticOverView.do?personId=${encodeURIComponent(personId)}&xmlView=rss`;

const scheduleUrl = (
  federationId: string,
  phase: Pick<Phase, "seasonId" | "leagueId" | "leagueHoldingId">,
): string =>
  `${BASE_URL}showLeagueSchedule.do?lang=fr&xmlView=rss&federationId=${encodeURIComponent(federationId)}&seasonId=${encodeURIComponent(phase.seasonId)}&leagueId=${encodeURIComponent(phase.leagueId)}&leagueHoldingId=${encodeURIComponent(phase.leagueHoldingId)}&daysBack=2500&daysFuture=2250&totalGames=200&resultType=big`;

const gameUrl = (gameId: string): string =>
  `${BASE_URL}showGameOverview.do?lang=fr&xmlView=rss&gameId=${encodeURIComponent(gameId)}`;

const parsePerson = (xml: string): {
  officialName: string;
  birthYear: string | null;
} => {
  const match = xml.match(/<PersonOverView\b([^>]*)>/);
  if (!match) throw new SwissBasketballHistoryError("la personne officielle est introuvable.");
  const item = attributes(match[1]);
  const officialName = [item.playerFirstName, item.playerFamilyName].filter(Boolean).join(" ").trim();
  if (!officialName) fail("le nom officiel est absent.");
  return {
    officialName,
    birthYear: /^\d{4}$/.test(item.birthYear ?? "") ? item.birthYear : null,
  };
};

export const parseSwissBasketballHistoricalPhases = (
  xml: string,
  scope: { seasonIds: readonly string[]; leagueIds: readonly string[] },
): Phase[] => {
  const phases: Phase[] = [];
  for (const seasonMatch of xml.matchAll(
    /<PersonOverViewSeason\b([^>]*)>([\s\S]*?)<\/PersonOverViewSeason>/g,
  )) {
    const seasonItem = attributes(seasonMatch[1]);
    const seasonId = childId(seasonMatch[2], "seasonId");
    if (!seasonId || !scope.seasonIds.includes(seasonId)) continue;
    for (const phaseMatch of seasonMatch[2].matchAll(
      /<PersonOverViewLeagueHolding\b([^>]*)>([\s\S]*?)<\/PersonOverViewLeagueHolding>/g,
    )) {
      const item = attributes(phaseMatch[1]);
      const leagueId = childId(phaseMatch[2], "leagueId");
      const leagueHoldingId = childId(phaseMatch[2], "leagueHoldingId");
      const teamId = childId(phaseMatch[2], "teamId");
      const officialGameCount = integer(item.gameCount);
      if (
        !leagueId
        || !scope.leagueIds.includes(leagueId)
        || !leagueHoldingId
        || !teamId
        || officialGameCount === null
      ) continue;
      const block = phaseMatch[2];
      phases.push({
        seasonId,
        season: seasonItem.seasonName ?? "",
        leagueId,
        competition: item.leagueName ?? "",
        leagueHoldingId,
        name: item.leagueHoldingName ?? "",
        teamId,
        team: item.teamName ?? "",
        officialGameCount,
        metrics: {
          ...Object.fromEntries(
            Object.entries(metricTags).map(([key, tag]) => [key, metricSum(block, tag)]),
          ) as Record<keyof typeof metricTags, number | null>,
          fieldGoalsMade: combinedMetric(block, ["twoPointsSuccessAv", "threePointsSuccessAv"]),
          fieldGoalsAttempted: combinedMetric(block, ["twoPointsTryAv", "threePointsTryAv"]),
        },
      });
    }
  }
  return phases;
};

const scheduleGameIds = (xml: string, teamId: string): string[] =>
  [...xml.matchAll(/<GameRSS\b([^>]*)>([\s\S]*?)<\/GameRSS>/g)]
    .filter((match) => {
      const item = attributes(match[1]);
      if (!item.id) return false;
      const home = match[2].match(/<homeTeam\b([^>]*)\/?/);
      const guest = match[2].match(/<guestTeam\b([^>]*)\/?/);
      return [home, guest].some((team) => team && attributes(team[1]).id === teamId);
    })
    .map((match) => attributes(match[1]).id)
    .filter(Boolean);

const inspectGameSheet = (
  xml: string,
  officialPersonId: string,
): { named: boolean; established: boolean } => {
  const rows = [...xml.matchAll(/<PersonGameRow\b([^>]*)\/?>/g)]
    .map((match) => attributes(match[1]))
    .filter((row) => row.playerId === officialPersonId);
  if (rows.length === 0) return { named: false, established: false };
  if (rows.length > 1) fail("une feuille contient plusieurs lignes pour le même identifiant joueur.");
  const row = rows[0];
  const reliableParticipationFields = [
    "points",
    "min",
    "assists",
    "blocks",
    "reboundsTotal",
    "recapturedBalles",
    "twoPointsSuccess",
    "threePointsSuccess",
    "freeThrowPointsSuccess",
  ];
  return {
    named: true,
    established: reliableParticipationFields.some((field) => {
      const value = Number(row[field]);
      return Number.isFinite(value) && value > 0;
    }),
  };
};

const mapWithConcurrency = async <T, R>(
  values: T[],
  concurrency: number,
  map: (value: T) => Promise<R>,
): Promise<R[]> => {
  const results: R[] = new Array(values.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (nextIndex < values.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await map(values[index]);
    }
  });
  await Promise.all(workers);
  return results;
};

const aggregateMetric = (
  phases: Phase[],
  key: MetricKey,
  gameCount: number,
): AthletePassportBasketballOfficialMetric => {
  const values = phases.map((phase) => phase.metrics[key]);
  const total = values.some((value) => value === null)
    ? null
    : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  return {
    total,
    average: total === null || gameCount === 0 ? null : total / gameCount,
  };
};

const aggregate = (
  phases: Phase[],
  sheets: Map<string, { named: number; established: number }>,
): AthletePassportBasketballHistoricalSummary[] => {
  const groups = new Map<string, Phase[]>();
  for (const phase of phases) {
    const key = [phase.seasonId, phase.leagueId, phase.teamId].join("|");
    groups.set(key, [...(groups.get(key) ?? []), phase]);
  }
  return [...groups.values()].map((group) => {
    const first = group[0];
    const officialGameCount = group.reduce((sum, phase) => sum + phase.officialGameCount, 0);
    const sheetCounts = group.reduce(
      (total, phase) => {
        const value = sheets.get(phase.leagueHoldingId);
        return {
          named: total.named + (value?.named ?? 0),
          established: total.established + (value?.established ?? 0),
        };
      },
      { named: 0, established: 0 },
    );
    const metric = (key: MetricKey) => aggregateMetric(group, key, officialGameCount);
    return {
      seasonId: first.seasonId,
      season: first.season,
      leagueId: first.leagueId,
      competition: first.competition,
      teamId: first.teamId,
      team: first.team,
      officialGameCount,
      namedSheetCount: sheetCounts.named,
      establishedParticipationCount: sheetCounts.established,
      phases: group.map((phase) => ({
        leagueHoldingId: phase.leagueHoldingId,
        name: phase.name,
        officialGameCount: phase.officialGameCount,
      })),
      metrics: {
        minutes: metric("minutes"),
        points: metric("points"),
        rebounds: metric("rebounds"),
        assists: metric("assists"),
        steals: metric("steals"),
        blocks: metric("blocks"),
        fieldGoalsMade: metric("fieldGoalsMade"),
        fieldGoalsAttempted: metric("fieldGoalsAttempted"),
      },
    };
  }).sort((left, right) =>
    right.seasonId.localeCompare(left.seasonId)
    || left.leagueId.localeCompare(right.leagueId));
};

export const collectSwissBasketballHistoricalPreview = async (
  officialPersonIdInput: string,
  options: {
    scope?: {
      federationId: string;
      seasonIds: readonly string[];
      leagueIds: readonly string[];
    };
    dependencies?: Partial<Dependencies>;
  } = {},
): Promise<AthletePassportBasketballHistoricalPreview> => {
  const officialPersonId = requireNumericId(officialPersonIdInput, "identifiant personne");
  const scope = options.scope ?? BASKETBALL_HISTORY_PILOT_SCOPE;
  const federationId = requireNumericId(scope.federationId, "identifiant de fédération");
  const dependencies: Dependencies = {
    fetch,
    now: () => new Date(),
    ...options.dependencies,
  };
  const sourceUrl = personUrl(officialPersonId);
  const xml = await fetchXml(sourceUrl, dependencies);
  const person = parsePerson(xml);
  const phases = parseSwissBasketballHistoricalPhases(xml, scope);
  if (phases.length === 0) fail("aucun bilan LNA/LNB ne correspond aux saisons pilotes.");

  const gamesByPhase = new Map<string, string[]>();
  for (const phase of phases) {
    const schedule = await fetchXml(scheduleUrl(federationId, phase), dependencies);
    gamesByPhase.set(phase.leagueHoldingId, scheduleGameIds(schedule, phase.teamId));
  }
  const gameIds = [...new Set([...gamesByPhase.values()].flat())];
  if (gameIds.length > MAX_GAME_SHEETS) fail("le nombre de feuilles à relire dépasse la limite autorisée.");
  const sheetResults = await mapWithConcurrency(gameIds, GAME_SHEET_CONCURRENCY, async (gameId) => ({
    gameId,
    result: inspectGameSheet(
      await fetchXml(gameUrl(gameId), dependencies),
      officialPersonId,
    ),
  }));
  const sheetByGame = new Map(sheetResults.map(({ gameId, result }) => [gameId, result]));
  const sheetCounts = new Map<string, { named: number; established: number }>();
  for (const [phaseId, ids] of gamesByPhase) {
    sheetCounts.set(phaseId, ids.reduce(
      (total, id) => {
        const value = sheetByGame.get(id);
        return {
          named: total.named + (value?.named ? 1 : 0),
          established: total.established + (value?.established ? 1 : 0),
        };
      },
      { named: 0, established: 0 },
    ));
  }
  return {
    sourceUrl,
    officialPersonId,
    officialName: person.officialName,
    birthYear: person.birthYear,
    summaries: aggregate(phases, sheetCounts),
    collectedAt: dependencies.now().toISOString(),
  };
};

export const hashBasketballHistoricalSummary = (
  summary: AthletePassportBasketballHistoricalSummary,
): string => createHash("sha256").update(JSON.stringify(summary)).digest("hex");
