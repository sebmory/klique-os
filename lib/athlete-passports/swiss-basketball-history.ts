import { createHash } from "node:crypto";
import type {
  AthletePassportBasketballHistoricalPreview,
  AthletePassportBasketballHistoricalGame,
  AthletePassportBasketballHistoricalSummary,
  AthletePassportBasketballOfficialMetric,
  AthletePassportBasketballParticipationEvidence,
} from "@/types/athlete-passport";

const BASE_URL = "https://swiss.basketball/basketplan/";
const MAX_RESPONSE_BYTES = 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_GAME_SHEETS = 320;
const SCHEDULE_CONCURRENCY = 6;
const GAME_SHEET_CONCURRENCY = 10;

export const BASKETBALL_HISTORY_LEGACY_SCOPE = {
  federationId: "12",
  seasonIdsByLeagueId: {
    "6": ["30", "31"],
    "7": ["28", "29", "30", "31"],
  },
} as const;

type HistoricalScope = {
  federationId: string;
  seasonIdsByLeagueId: Readonly<Record<string, readonly string[]>>;
};

type DiscoveredHistoricalScope = HistoricalScope & {
  gameCountByScope: ReadonlyMap<string, number>;
};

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

type ScheduledGame = Omit<
  AthletePassportBasketballHistoricalGame,
  | "namedOnSheet"
  | "participationStatus"
  | "participationEvidence"
  | "minutes"
  | "points"
  | "rebounds"
  | "assists"
  | "steals"
  | "blocks"
  | "fieldGoalsMade"
  | "fieldGoalsAttempted"
  | "twoPointsMade"
  | "twoPointsAttempted"
  | "threePointsMade"
  | "threePointsAttempted"
  | "freeThrowsMade"
  | "freeThrowsAttempted"
>;

type MetricKey =
  | "minutes"
  | "points"
  | "rebounds"
  | "assists"
  | "steals"
  | "blocks"
  | "fieldGoalsMade"
  | "fieldGoalsAttempted"
  | "twoPointsMade"
  | "twoPointsAttempted"
  | "threePointsMade"
  | "threePointsAttempted"
  | "freeThrowsMade"
  | "freeThrowsAttempted";

const metricTags: Record<Exclude<
  MetricKey,
  "fieldGoalsMade" | "fieldGoalsAttempted"
>, string> = {
  minutes: "minAv",
  points: "pointsAv",
  rebounds: "reboundsTotalAv",
  assists: "assistsAv",
  steals: "recapturedBallesAv",
  blocks: "blocksAv",
  twoPointsMade: "twoPointsSuccessAv",
  twoPointsAttempted: "twoPointsTryAv",
  threePointsMade: "threePointsSuccessAv",
  threePointsAttempted: "threePointsTryAv",
  freeThrowsMade: "freeThrowPointsSuccessAv",
  freeThrowsAttempted: "freeThrowTrysAv",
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

const nonNegativeInteger = (value: string | undefined): number | null => {
  const parsed = integer(value);
  return parsed !== null && parsed >= 0 ? parsed : null;
};

const nonNegativeNumber = (value: string | undefined): number | null => {
  if (!value || !/^\d+(?:[.,]\d+)?$/.test(value)) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const combinedRowMetric = (
  row: Record<string, string>,
  fields: string[],
): number | null => {
  const values = fields.map((field) => nonNegativeInteger(row[field]));
  if (values.some((value) => value === null)) return null;
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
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

const scopeKey = (value: {
  seasonId: string;
  leagueId: string;
  teamId: string;
}): string => [value.seasonId, value.leagueId, value.teamId].join("|");

const seasonStartYear = (value: string): number | null => {
  const match = value.trim().match(/^(\d{4})\s*[/–-]\s*\d{2,4}$/);
  return match ? Number(match[1]) : null;
};

const isFriendlyCompetition = (value: string): boolean =>
  /\b(?:friendly|friendlies|amical(?:e|es|s)?)\b/i.test(value);

const competitionLabel = (leagueName: string, holdingName: string): string =>
  /^ECW\b/i.test(holdingName) ? "EuroCup Women" : leagueName;

export const discoverSwissBasketballHistoricalScope = (
  xml: string,
  options: { minimumSeasonStartYear?: number; federationId?: string } = {},
): DiscoveredHistoricalScope => {
  const minimumSeasonStartYear = options.minimumSeasonStartYear ?? 2021;
  const seasonIdsByLeagueId = new Map<string, Set<string>>();
  const gameCountByScope = new Map<string, number>();

  for (const leagueMatch of xml.matchAll(
    /<LLHSTLeague\b([^>]*)>([\s\S]*?)<\/LLHSTLeague>/g,
  )) {
    const league = attributes(leagueMatch[1]);
    if (isFriendlyCompetition(league.leagueName ?? "")) continue;
    const leagueId = childId(leagueMatch[2], "leagueId");
    if (!leagueId) continue;

    for (const seasonTeamMatch of leagueMatch[2].matchAll(
      /<LLHSTSeasonTeam\b([^>]*)>([\s\S]*?)<\/LLHSTSeasonTeam>/g,
    )) {
      const item = attributes(seasonTeamMatch[1]);
      const seasonId = childId(seasonTeamMatch[2], "seasonId");
      const teamId = item.key?.match(/(?:^|_)TeamId:\s*(\d+)(?:_|$)/)?.[1] ?? null;
      const gameCount = nonNegativeInteger(item.gameCount);
      const startYear = seasonStartYear(item.seasonName ?? "");
      if (
        !seasonId
        || !teamId
        || gameCount === null
        || startYear === null
        || startYear < minimumSeasonStartYear
      ) continue;
      const seasonIds = seasonIdsByLeagueId.get(leagueId) ?? new Set<string>();
      seasonIds.add(seasonId);
      seasonIdsByLeagueId.set(leagueId, seasonIds);
      const key = scopeKey({ seasonId, leagueId, teamId });
      gameCountByScope.set(key, (gameCountByScope.get(key) ?? 0) + gameCount);
    }
  }

  return {
    federationId: options.federationId ?? "12",
    seasonIdsByLeagueId: Object.fromEntries(
      [...seasonIdsByLeagueId].map(([leagueId, seasonIds]) => [
        leagueId,
        [...seasonIds],
      ]),
    ),
    gameCountByScope,
  };
};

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
  scope: Pick<HistoricalScope, "seasonIdsByLeagueId">,
): Phase[] => {
  const phases: Phase[] = [];
  for (const seasonMatch of xml.matchAll(
    /<PersonOverViewSeason\b([^>]*)>([\s\S]*?)<\/PersonOverViewSeason>/g,
  )) {
    const seasonItem = attributes(seasonMatch[1]);
    const seasonId = childId(seasonMatch[2], "seasonId");
    if (!seasonId) continue;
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
        || !scope.seasonIdsByLeagueId[leagueId]?.includes(seasonId)
        || !leagueHoldingId
        || !teamId
        || officialGameCount === null
      ) continue;
      const block = phaseMatch[2];
      phases.push({
        seasonId,
        season: seasonItem.seasonName ?? "",
        leagueId,
        competition: competitionLabel(item.leagueName ?? "", item.leagueHoldingName ?? ""),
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

const scheduleGames = (xml: string, phase: Phase): ScheduledGame[] =>
  [...xml.matchAll(/<GameRSS\b([^>]*)>([\s\S]*?)<\/GameRSS>/g)]
    .map((match): ScheduledGame | null => {
      const item = attributes(match[1]);
      const home = match[2].match(/<homeTeam\b([^>]*)\/?/);
      const guest = match[2].match(/<guestTeam\b([^>]*)\/?/);
      if (!item.id || !home || !guest) return null;
      const homeTeam = attributes(home[1]);
      const guestTeam = attributes(guest[1]);
      const side = homeTeam.id === phase.teamId
        ? "home"
        : guestTeam.id === phase.teamId
          ? "away"
          : null;
      if (!side) return null;
      const opponent = side === "home" ? guestTeam : homeTeam;
      return {
        gameId: item.id,
        seasonId: phase.seasonId,
        season: phase.season,
        leagueId: phase.leagueId,
        competition: phase.competition,
        leagueHoldingId: phase.leagueHoldingId,
        teamId: phase.teamId,
        team: phase.team,
        date: /^\d{4}-\d{2}-\d{2}$/.test(item.date ?? "") ? item.date : null,
        opponentTeamId: opponent.id && /^\d+$/.test(opponent.id) ? opponent.id : null,
        opponent: opponent.name?.trim() || "Adversaire non renseigné",
        side,
      };
    })
    .filter((game): game is ScheduledGame => game !== null);

const inspectGameSheet = (
  xml: string,
  officialPersonId: string,
  game: ScheduledGame,
): AthletePassportBasketballHistoricalGame | null => {
  const rows = [...xml.matchAll(/<PersonGameRow\b([^>]*)\/?>/g)]
    .map((match) => attributes(match[1]))
    .filter((row) => row.playerId === officialPersonId);
  if (rows.length === 0) return null;
  if (rows.length > 1) fail("une feuille contient plusieurs lignes pour le même identifiant joueur.");
  const row = rows[0];
  const reliableParticipationFields: AthletePassportBasketballParticipationEvidence["field"][] = [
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
  const participationEvidence = reliableParticipationFields
    .map((field) => ({ field, value: Number(row[field]) }))
    .find((evidence) => Number.isFinite(evidence.value) && evidence.value > 0) ?? null;
  return {
    ...game,
    namedOnSheet: true,
    participationStatus: participationEvidence ? "established" : "not_established",
    participationEvidence,
    minutes: nonNegativeNumber(row.min),
    points: nonNegativeInteger(row.points),
    rebounds: nonNegativeInteger(row.reboundsTotal),
    assists: nonNegativeInteger(row.assists),
    steals: nonNegativeInteger(row.recapturedBalles),
    blocks: nonNegativeInteger(row.blocks),
    fieldGoalsMade: combinedRowMetric(row, ["twoPointsSuccess", "threePointsSuccess"]),
    fieldGoalsAttempted: combinedRowMetric(row, ["twoPointsTry", "threePointsTry"]),
    twoPointsMade: nonNegativeInteger(row.twoPointsSuccess),
    twoPointsAttempted: nonNegativeInteger(row.twoPointsTry),
    threePointsMade: nonNegativeInteger(row.threePointsSuccess),
    threePointsAttempted: nonNegativeInteger(row.threePointsTry),
    freeThrowsMade: nonNegativeInteger(row.freeThrowPointsSuccess),
    freeThrowsAttempted: nonNegativeInteger(row.freeThrowTrys),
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
  gamesByPhase: Map<string, ScheduledGame[]>,
  sheetByGame: Map<string, AthletePassportBasketballHistoricalGame | null>,
  sourceGameCountByScope: ReadonlyMap<string, number> | null,
): AthletePassportBasketballHistoricalSummary[] => {
  const groups = new Map<string, Phase[]>();
  for (const phase of phases) {
    const key = [phase.seasonId, phase.leagueId, phase.teamId].join("|");
    groups.set(key, [...(groups.get(key) ?? []), phase]);
  }
  return [...groups.values()].map((group) => {
    const first = group[0];
    const officialGameCount = group.reduce((sum, phase) => sum + phase.officialGameCount, 0);
    const scheduledGameCount = new Set(group.flatMap((phase) => (
      (gamesByPhase.get(phase.leagueHoldingId) ?? []).map((game) => game.gameId)
    ))).size;
    const sourceScopeGameCount = sourceGameCountByScope?.get(scopeKey(first)) ?? null;
    const sourceCoverage: AthletePassportBasketballHistoricalSummary["sourceCoverage"] =
      sourceScopeGameCount === null
      ? "unverified"
      : sourceScopeGameCount === officialGameCount
        && scheduledGameCount >= officialGameCount
        ? "verified"
        : "partial";
    const namedGames = [...new Map(group.flatMap((phase) => (
      (gamesByPhase.get(phase.leagueHoldingId) ?? [])
        .map((game) => sheetByGame.get(game.gameId) ?? null)
        .filter((game): game is AthletePassportBasketballHistoricalGame => game !== null)
        .map((game) => [game.gameId, game] as const)
    ))).values()].sort((left, right) => (
      (left.date ?? "9999-12-31").localeCompare(right.date ?? "9999-12-31")
      || left.gameId.localeCompare(right.gameId)
    ));
    const metric = (key: MetricKey) => aggregateMetric(group, key, officialGameCount);
    return {
      seasonId: first.seasonId,
      season: first.season,
      leagueId: first.leagueId,
      competition: first.competition,
      teamId: first.teamId,
      team: first.team,
      officialGameCount,
      scheduledGameCount,
      sourceScopeGameCount,
      namedSheetCount: namedGames.length,
      establishedParticipationCount: namedGames.filter(
        (game) => game.participationStatus === "established",
      ).length,
      sourceCoverage,
      phases: group.map((phase) => ({
        leagueHoldingId: phase.leagueHoldingId,
        name: phase.name,
        officialGameCount: phase.officialGameCount,
        scheduledGameCount: new Set(
          (gamesByPhase.get(phase.leagueHoldingId) ?? []).map((game) => game.gameId),
        ).size,
        sourceScopeGameCount,
      })),
      games: namedGames,
      metrics: {
        minutes: metric("minutes"),
        points: metric("points"),
        rebounds: metric("rebounds"),
        assists: metric("assists"),
        steals: metric("steals"),
        blocks: metric("blocks"),
        fieldGoalsMade: metric("fieldGoalsMade"),
        fieldGoalsAttempted: metric("fieldGoalsAttempted"),
        twoPointsMade: metric("twoPointsMade"),
        twoPointsAttempted: metric("twoPointsAttempted"),
        threePointsMade: metric("threePointsMade"),
        threePointsAttempted: metric("threePointsAttempted"),
        freeThrowsMade: metric("freeThrowsMade"),
        freeThrowsAttempted: metric("freeThrowsAttempted"),
      },
    };
  }).sort((left, right) =>
    right.seasonId.localeCompare(left.seasonId)
    || left.leagueId.localeCompare(right.leagueId));
};

export const collectSwissBasketballHistoricalPreview = async (
  officialPersonIdInput: string,
  options: {
    scope?: HistoricalScope;
    lookbackDays?: number;
    dependencies?: Partial<Dependencies>;
  } = {},
): Promise<AthletePassportBasketballHistoricalPreview> => {
  const officialPersonId = requireNumericId(officialPersonIdInput, "identifiant personne");
  const dependencies: Dependencies = {
    fetch,
    now: () => new Date(),
    ...options.dependencies,
  };
  const sourceUrl = personUrl(officialPersonId);
  const xml = await fetchXml(sourceUrl, dependencies);
  const person = parsePerson(xml);
  const discoveredScope = options.scope
    ? null
    : discoverSwissBasketballHistoricalScope(xml);
  const scope = options.scope ?? discoveredScope ?? BASKETBALL_HISTORY_LEGACY_SCOPE;
  const federationId = requireNumericId(scope.federationId, "identifiant de fédération");
  const phases = parseSwissBasketballHistoricalPhases(xml, scope);
  if (phases.length === 0) {
    fail("aucun bilan officiel non amical ne correspond aux saisons depuis 2021–2022.");
  }

  const gamesByPhase = new Map<string, ScheduledGame[]>();
  const scheduledGames = new Map<string, ScheduledGame>();
  const phaseSchedules = await mapWithConcurrency(
    phases,
    SCHEDULE_CONCURRENCY,
    async (phase) => ({
      phase,
      schedule: await fetchXml(scheduleUrl(federationId, phase), dependencies),
    }),
  );
  for (const { phase, schedule } of phaseSchedules) {
    const games = scheduleGames(schedule, phase);
    gamesByPhase.set(phase.leagueHoldingId, games);
    for (const game of games) scheduledGames.set(game.gameId, game);
  }
  if (scheduledGames.size > MAX_GAME_SHEETS) {
    fail("le nombre de feuilles à relire dépasse la limite autorisée.");
  }
  const cutoff = options.lookbackDays === undefined
    ? null
    : new Date(
        dependencies.now().getTime() - Math.max(1, options.lookbackDays) * 86_400_000,
      ).toISOString().slice(0, 10);
  const inspectedGames = [...scheduledGames.values()].filter((game) =>
    cutoff === null || game.date === null || game.date >= cutoff);
  const sheetResults = await mapWithConcurrency(
    inspectedGames,
    GAME_SHEET_CONCURRENCY,
    async (game) => ({
    gameId: game.gameId,
    result: inspectGameSheet(
      await fetchXml(gameUrl(game.gameId), dependencies),
      officialPersonId,
      game,
    ),
  }));
  const sheetByGame = new Map(sheetResults.map(({ gameId, result }) => [gameId, result]));
  return {
    sourceUrl,
    officialPersonId,
    officialName: person.officialName,
    birthYear: person.birthYear,
    summaries: aggregate(
      phases,
      gamesByPhase,
      sheetByGame,
      discoveredScope?.gameCountByScope ?? null,
    ),
    inspectedGameIds: inspectedGames.map((game) => game.gameId),
    collectedAt: dependencies.now().toISOString(),
  };
};

export const hashBasketballHistoricalSummary = (
  summary: AthletePassportBasketballHistoricalSummary,
): string => createHash("sha256").update(JSON.stringify(summary)).digest("hex");

export const hashBasketballHistoricalGame = (
  game: AthletePassportBasketballHistoricalGame,
): string => createHash("sha256").update(JSON.stringify(game)).digest("hex");
