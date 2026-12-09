import { createContentStorageClient } from "@/lib/content-storage/db";
import {
  AthletePassportBasketballHistoryRepository,
  isBasketballHistorySchemaMissingError,
} from "@/lib/athlete-passports/basketball-history-repository";
import type {
  AthletePassportBasketballCareerValue,
  AthletePassportBasketballHistoricalSummary,
  AthletePassportBasketballStat,
  AthletePassportBasketballStats,
} from "@/types/athlete-passport";

type BasketballCandidateRow = {
  excerpt: string;
  event_date_from: string | Date | null;
};

export type VerifiedBasketballPerformance = {
  club: string;
  competition: string;
  season: string;
  eventDate: string;
  minutes: number | null;
  points: number | null;
  rebounds: number | null;
  assists: number | null;
  steals: number | null;
  blocks: number | null;
  fieldGoalsMade: number | null;
  fieldGoalsAttempted: number | null;
  twoPointsMade: number | null;
  twoPointsAttempted: number | null;
  threePointsMade: number | null;
  threePointsAttempted: number | null;
  freeThrowsMade: number | null;
  freeThrowsAttempted: number | null;
};

const numberFormatter = new Intl.NumberFormat("fr-CH", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 0,
});

const officialAverageFormatter = new Intl.NumberFormat("fr-CH", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
});

const clean = (value: string): string => value.trim();

const parseNumber = (value: string | undefined): number | null => {
  if (!value) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const parseMinutes = (value: string | undefined): number | null => {
  if (!value) return null;
  const duration = value.match(/^(\d+):([0-5]\d)$/);
  if (duration) return Number(duration[1]) + Number(duration[2]) / 60;
  return parseNumber(value);
};

const parseMadeAttempted = (
  value: string | undefined,
): { made: number; attempted: number } | null => {
  const match = value?.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) return null;
  const made = Number(match[1]);
  const attempted = Number(match[2]);
  if (made > attempted) return null;
  return { made, attempted };
};

const parseStatistics = (value: string): Map<string, string> => {
  const statistics = new Map<string, string>();
  for (const fragment of value.split(" · ")) {
    const match = fragment.trim().match(/^(\S+)\s+(.+)$/);
    if (match) statistics.set(match[1].toUpperCase(), match[2].trim());
  }
  return statistics;
};

export const parseVerifiedBasketballPerformance = (
  row: BasketballCandidateRow,
): VerifiedBasketballPerformance | null => {
  const context = row.excerpt.match(
    /^Source : Swiss Basketball — source officielle\. Compétition : (.+?) · (.+?)\. Équipe : (.+?)\. Match :/,
  );
  if (!context) return null;
  const statisticsValue = row.excerpt.match(
    /Statistiques individuelles explicitement présentes : (.+?)\./,
  )?.[1];
  const statistics = statisticsValue ? parseStatistics(statisticsValue) : new Map<string, string>();
  const eventDate = row.event_date_from instanceof Date
    ? row.event_date_from.toISOString().slice(0, 10)
    : row.event_date_from?.slice(0, 10) ?? "";
  if (!eventDate) return null;
  const fieldGoals = parseMadeAttempted(statistics.get("TIRS"));
  return {
    club: clean(context[3]),
    competition: clean(context[1]),
    season: clean(context[2]),
    eventDate,
    minutes: parseMinutes(statistics.get("MIN")),
    points: parseNumber(statistics.get("PTS")),
    rebounds: parseNumber(statistics.get("REB")),
    assists: parseNumber(statistics.get("PD")),
    steals: parseNumber(statistics.get("INT")),
    blocks: parseNumber(statistics.get("CTR")),
    fieldGoalsMade: fieldGoals?.made ?? null,
    fieldGoalsAttempted: fieldGoals?.attempted ?? null,
    twoPointsMade: null,
    twoPointsAttempted: null,
    threePointsMade: null,
    threePointsAttempted: null,
    freeThrowsMade: null,
    freeThrowsAttempted: null,
  };
};

const average = (
  performances: VerifiedBasketballPerformance[],
  select: (performance: VerifiedBasketballPerformance) => number | null,
): number | null => {
  const values = performances.map(select);
  if (values.some((value) => value === null)) return null;
  return values.reduce<number>((total, value) => total + (value ?? 0), 0) / values.length;
};

const total = (
  performances: VerifiedBasketballPerformance[],
  select: (performance: VerifiedBasketballPerformance) => number | null,
): number | null => {
  const values = performances.map(select);
  if (values.some((value) => value === null)) return null;
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
};

const careerValue = (
  performances: VerifiedBasketballPerformance[],
  select: (performance: VerifiedBasketballPerformance) => number | null,
  suffix = "",
): AthletePassportBasketballCareerValue | null => {
  const totalValue = total(performances, select);
  if (totalValue === null) return null;
  return {
    total: `${numberFormatter.format(totalValue)}${suffix}`,
    average: performances.length > 1
      ? `${numberFormatter.format(totalValue / performances.length)}${suffix}`
      : null,
  };
};

const shootingValue = (
  performances: VerifiedBasketballPerformance[],
  madeSelector: (performance: VerifiedBasketballPerformance) => number | null,
  attemptedSelector: (performance: VerifiedBasketballPerformance) => number | null,
): AthletePassportBasketballCareerValue | null => {
  const made = total(performances, madeSelector);
  const attempted = total(performances, attemptedSelector);
  if (made === null || attempted === null) return null;
  return {
    total: `${numberFormatter.format(made)}/${numberFormatter.format(attempted)}`,
    average: attempted > 0
      ? `${numberFormatter.format(made / attempted * 100)} %`
      : null,
  };
};

const perGameStat = (
  key: AthletePassportBasketballStat["key"],
  label: string,
  value: number | null,
  suffix = "",
): AthletePassportBasketballStat | null =>
  value === null
    ? null
    : {
        key,
        label,
        value: `${numberFormatter.format(value)}${suffix}`,
      };

const countLabel = (value: number, singular: string, plural: string): string =>
  `${value} ${value === 1 ? singular : plural}`;

const officialCareerValue = (
  metric: AthletePassportBasketballHistoricalSummary["metrics"]["points"],
  suffix = "",
): AthletePassportBasketballCareerValue | null => metric.total === null
  ? null
  : {
      total: `${numberFormatter.format(metric.total)}${suffix}`,
      average: metric.average === null
        ? null
        : `${officialAverageFormatter.format(metric.average)}${suffix}`,
    };

const officialShootingValue = (
  madeMetric: AthletePassportBasketballHistoricalSummary["metrics"]["fieldGoalsMade"] | undefined,
  attemptedMetric:
    AthletePassportBasketballHistoricalSummary["metrics"]["fieldGoalsAttempted"] | undefined,
): AthletePassportBasketballCareerValue | null => {
  const made = madeMetric?.total ?? null;
  const attempted = attemptedMetric?.total ?? null;
  if (made === null || attempted === null) return null;
  return {
    total: `${numberFormatter.format(made)}/${numberFormatter.format(attempted)}`,
    average: attempted > 0
      ? `${numberFormatter.format(made / attempted * 100)} %`
      : null,
  };
};

export const mapOfficialBasketballStats = (
  summaries: AthletePassportBasketballHistoricalSummary[],
): AthletePassportBasketballStats[] => summaries.map((summary) => {
  const pointsPerGame = summary.metrics.points.average;
  const coverageVerification = summary.sourceCoverage === "verified"
    ? "périmètre officiel recoupé"
    : summary.sourceCoverage === "partial"
      ? summary.sourceScopeGameCount === null
        || summary.sourceScopeGameCount === undefined
        ? "couverture officielle partielle"
        : `couverture officielle partielle · index ${summary.sourceScopeGameCount}`
          + ` / détail ${summary.officialGameCount}`
      : summary.sourceCoverage === "unverified"
        ? "couverture officielle non recoupée"
        : null;
  const coverageLabel = [
    countLabel(summary.officialGameCount, "match officiel", "matchs officiels"),
    countLabel(
      summary.namedSheetCount,
      "feuille nominative disponible",
      "feuilles nominatives disponibles",
    ),
    ...(coverageVerification ? [coverageVerification] : []),
  ].join(" · ");
  const optionalStats = [
    perGameStat("minutesPerGame", "Minutes / match", summary.metrics.minutes.average, " min"),
    perGameStat("pointsPerGame", "Points / match", pointsPerGame),
    perGameStat("reboundsPerGame", "Rebonds / match", summary.metrics.rebounds.average),
    perGameStat("assistsPerGame", "Passes / match", summary.metrics.assists.average),
  ].filter((stat): stat is AthletePassportBasketballStat => stat !== null);
  return {
    season: summary.season,
    club: summary.team,
    competition: summary.competition,
    officialSeasonId: summary.seasonId,
    officialLeagueId: summary.leagueId,
    officialTeamId: summary.teamId,
    sourceCoverage: summary.sourceCoverage,
    coverage: "official_season",
    coverageLabel,
    summary: pointsPerGame === null
      ? coverageLabel
      : `${coverageLabel} · ${numberFormatter.format(pointsPerGame)} points / match`,
    stats: [
      {
        key: "gamesPlayed",
        label: summary.officialGameCount === 1 ? "Match officiel" : "Matchs officiels",
        value: String(summary.officialGameCount),
      },
      ...optionalStats,
    ],
    career: {
      games: summary.officialGameCount,
      minutes: officialCareerValue(summary.metrics.minutes, " min"),
      points: officialCareerValue(summary.metrics.points),
      rebounds: officialCareerValue(summary.metrics.rebounds),
      assists: officialCareerValue(summary.metrics.assists),
      steals: officialCareerValue(summary.metrics.steals),
      blocks: officialCareerValue(summary.metrics.blocks),
      fieldGoals: officialShootingValue(
        summary.metrics.fieldGoalsMade,
        summary.metrics.fieldGoalsAttempted,
      ),
      twoPoints: officialShootingValue(
        summary.metrics.twoPointsMade,
        summary.metrics.twoPointsAttempted,
      ),
      threePoints: officialShootingValue(
        summary.metrics.threePointsMade,
        summary.metrics.threePointsAttempted,
      ),
      freeThrows: officialShootingValue(
        summary.metrics.freeThrowsMade,
        summary.metrics.freeThrowsAttempted,
      ),
    },
    gameDetails: summary.games == null
      ? null
      : {
          establishedParticipationCount: summary.establishedParticipationCount,
          namedWithoutEstablishedParticipationCount:
            summary.namedSheetCount - summary.establishedParticipationCount,
          games: summary.games
            .filter((game) => game.participationStatus === "established")
            .map((game) => ({
              gameId: game.gameId,
              date: game.date,
              opponent: game.opponent,
              side: game.side,
              minutes: game.minutes,
              points: game.points,
              rebounds: game.rebounds,
              assists: game.assists,
              steals: game.steals,
              blocks: game.blocks,
              fieldGoalsMade: game.fieldGoalsMade,
              fieldGoalsAttempted: game.fieldGoalsAttempted,
              twoPointsMade: game.twoPointsMade,
              twoPointsAttempted: game.twoPointsAttempted,
              threePointsMade: game.threePointsMade,
              threePointsAttempted: game.threePointsAttempted,
              freeThrowsMade: game.freeThrowsMade,
              freeThrowsAttempted: game.freeThrowsAttempted,
            })),
        },
  };
});

const documentedSummary = (
  games: number,
  pointsPerGame: number | null,
): string => {
  const gamesLabel = countLabel(games, "match documenté", "matchs documentés");
  if (pointsPerGame === null) return gamesLabel;
  const points = numberFormatter.format(pointsPerGame);
  return games === 1
    ? `${gamesLabel} · ${points} ${pointsPerGame === 1 ? "point" : "points"}`
    : `${gamesLabel} · ${points} points / match`;
};

export const aggregateVerifiedBasketballStats = (
  performances: VerifiedBasketballPerformance[],
): AthletePassportBasketballStats[] => {
  const groups = new Map<string, VerifiedBasketballPerformance[]>();
  for (const performance of performances) {
    const key = `${performance.season}\u0000${performance.club}\u0000${performance.competition}`;
    groups.set(key, [...(groups.get(key) ?? []), performance]);
  }

  return [...groups.values()]
    .map((group) => {
      const sorted = [...group].sort((left, right) => right.eventDate.localeCompare(left.eventDate));
      const pointsPerGame = average(sorted, (performance) => performance.points);
      const optionalStats = [
        perGameStat(
          "minutesPerGame",
          "Minutes / match",
          average(sorted, (performance) => performance.minutes),
          " min",
        ),
        perGameStat(
          "pointsPerGame",
          "Points / match",
          pointsPerGame,
        ),
        perGameStat(
          "reboundsPerGame",
          "Rebonds / match",
          average(sorted, (performance) => performance.rebounds),
        ),
        perGameStat(
          "assistsPerGame",
          "Passes / match",
          average(sorted, (performance) => performance.assists),
        ),
      ].filter((stat): stat is AthletePassportBasketballStat => stat !== null);
      return {
        latestEventDate: sorted[0].eventDate,
        summary: {
          season: sorted[0].season,
          club: sorted[0].club,
          competition: sorted[0].competition,
          coverage: "documented_matches" as const,
          coverageLabel: countLabel(
            sorted.length,
            "match documenté",
            "matchs documentés",
          ),
          summary: documentedSummary(sorted.length, pointsPerGame),
          stats: [
            {
              key: "gamesPlayed" as const,
              label: sorted.length === 1 ? "Match documenté" : "Matchs documentés",
              value: String(sorted.length),
            },
            ...optionalStats,
          ],
          career: {
            games: sorted.length,
            minutes: careerValue(sorted, (performance) => performance.minutes, " min"),
            points: careerValue(sorted, (performance) => performance.points),
            rebounds: careerValue(sorted, (performance) => performance.rebounds),
            assists: careerValue(sorted, (performance) => performance.assists),
            steals: careerValue(sorted, (performance) => performance.steals),
            blocks: careerValue(sorted, (performance) => performance.blocks),
            fieldGoals: shootingValue(
              sorted,
              (performance) => performance.fieldGoalsMade,
              (performance) => performance.fieldGoalsAttempted,
            ),
            twoPoints: shootingValue(
              sorted,
              (performance) => performance.twoPointsMade,
              (performance) => performance.twoPointsAttempted,
            ),
            threePoints: shootingValue(
              sorted,
              (performance) => performance.threePointsMade,
              (performance) => performance.threePointsAttempted,
            ),
            freeThrows: shootingValue(
              sorted,
              (performance) => performance.freeThrowsMade,
              (performance) => performance.freeThrowsAttempted,
            ),
          },
          gameDetails: null,
        },
      };
    })
    .sort((left, right) => right.latestEventDate.localeCompare(left.latestEventDate))
    .map(({ summary }) => summary);
};

export const AthletePassportBasketballStatsRepository = {
  async list(
    workspaceId: string,
    athleteId: string,
  ): Promise<AthletePassportBasketballStats[]> {
    try {
      const official = await AthletePassportBasketballHistoryRepository.listSummaries(
        workspaceId,
        athleteId,
      );
      if (official.length > 0) return mapOfficialBasketballStats(official);
    } catch (error) {
      if (!isBasketballHistorySchemaMissingError(error)) throw error;
    }
    const sql = createContentStorageClient();
    const rows = await sql.query(`
      SELECT candidate.excerpt, candidate.event_date_from
      FROM sports_watch_candidates AS candidate
      WHERE candidate.workspace_id = $1
        AND candidate.athlete_id = $2
        AND candidate.source_key = 'swiss-basketball'
        AND candidate.result_kind = 'individual_result'
        AND candidate.factual_verification_status = 'verified'
        AND candidate.admin_status IN ('validated', 'exploited')
        AND NOT EXISTS (
          SELECT 1
          FROM sports_watch_candidates AS replacement
          WHERE replacement.workspace_id = candidate.workspace_id
            AND replacement.supersedes_candidate_id = candidate.id
        )
      ORDER BY candidate.event_date_from DESC, candidate.collected_at DESC
    `, [workspaceId, athleteId]) as BasketballCandidateRow[];
    return aggregateVerifiedBasketballStats(
      rows
        .map(parseVerifiedBasketballPerformance)
        .filter((performance): performance is VerifiedBasketballPerformance => performance !== null),
    );
  },
};
