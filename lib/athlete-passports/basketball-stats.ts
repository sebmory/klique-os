import { createContentStorageClient } from "@/lib/content-storage/db";
import type {
  AthletePassportBasketballStat,
  AthletePassportBasketballStats,
} from "@/types/athlete-passport";

type BasketballCandidateRow = {
  excerpt: string;
  event_date_from: string | Date | null;
};

export type VerifiedBasketballPerformance = {
  competition: string;
  season: string;
  eventDate: string;
  minutes: number | null;
  points: number | null;
  rebounds: number | null;
  assists: number | null;
};

const numberFormatter = new Intl.NumberFormat("fr-CH", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 0,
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
    /^Source : Swiss Basketball — source officielle\. Compétition : (.+?) · (.+?)\./,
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
  return {
    competition: clean(context[1]),
    season: clean(context[2]),
    eventDate,
    minutes: parseMinutes(statistics.get("MIN")),
    points: parseNumber(statistics.get("PTS")),
    rebounds: parseNumber(statistics.get("REB")),
    assists: parseNumber(statistics.get("PD")),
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
    const key = `${performance.season}\u0000${performance.competition}`;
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
          competition: sorted[0].competition,
          coverage: "documented_matches" as const,
          summary: documentedSummary(sorted.length, pointsPerGame),
          stats: [
            {
              key: "gamesPlayed" as const,
              label: sorted.length === 1 ? "Match documenté" : "Matchs documentés",
              value: String(sorted.length),
            },
            ...optionalStats,
          ],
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
