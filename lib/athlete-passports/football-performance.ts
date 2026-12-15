import type {
  AthletePassportFootballData,
  AthletePassportFootballMatch,
  AthletePassportFootballSeason,
} from "@/types/athlete-passport";

export type FootballMetric =
  | "appearances"
  | "starts"
  | "minutes"
  | "goals"
  | "assists"
  | "yellowCards"
  | "redCards"
  | "goalsPer90"
  | "goalsConceded"
  | "cleanSheets"
  | "saves"
  | "penaltiesSaved";

export type FootballPerformanceFilters = {
  season: string;
  competition: string;
  team: string;
};

export type FootballPerformancePoint = {
  id: string;
  label: string;
  value: number;
  secondaryLabel: string;
};

const participated = (match: AthletePassportFootballMatch): boolean =>
  match.presenceStatus === "starter" || match.presenceStatus === "substitute_entered";

const matchValue = (
  match: AthletePassportFootballMatch,
  metric: FootballMetric,
): number | null => {
  if (!participated(match)) return null;
  if (metric === "appearances") return 1;
  if (metric === "starts") return match.presenceStatus === "starter" ? 1 : 0;
  if (metric === "goalsPer90") {
    if (match.goals === null || match.minutes === null || match.minutes <= 0) return null;
    return (match.goals * 90) / match.minutes;
  }
  if (metric === "cleanSheets") {
    return match.cleanSheet === null ? null : match.cleanSheet ? 1 : 0;
  }
  return match[metric] ?? null;
};

const seasonValue = (
  season: AthletePassportFootballSeason,
  metric: FootballMetric,
): number | null => {
  if (metric === "goalsPer90") {
    if (
      season.minutesCoverage !== "complete"
      || season.totals.minutes === null
      || season.totals.goals === null
      || season.totals.minutes < 450
    ) {
      return null;
    }
    return (season.totals.goals * 90) / season.totals.minutes;
  }
  return season.totals[metric] ?? null;
};

const seasonMatchesFilters = (
  season: AthletePassportFootballSeason,
  filters: FootballPerformanceFilters,
): boolean =>
  (!filters.season || season.season === filters.season)
  && (!filters.competition || season.competition === filters.competition)
  && (!filters.team || season.team === filters.team);

export const buildFootballSeasonSeries = (
  data: AthletePassportFootballData,
  metric: FootballMetric,
  filters: FootballPerformanceFilters,
): FootballPerformancePoint[] =>
  data.seasons
    .filter((season) => seasonMatchesFilters(season, filters))
    .flatMap((season) => {
      const value = seasonValue(season, metric);
      return value === null
        ? []
        : [{
            id: season.id,
            label: season.season,
            value,
            secondaryLabel: [season.team, season.competition].filter(Boolean).join(" · "),
          }];
    });

export const buildFootballMatchSeries = (
  data: AthletePassportFootballData,
  metric: FootballMetric,
  filters: FootballPerformanceFilters,
): FootballPerformancePoint[] => {
  const seasons = new Map(data.seasons.map((season) => [season.id, season]));
  return data.matches.flatMap((match) => {
    const season = seasons.get(match.seasonId);
    if (!season || !seasonMatchesFilters(season, filters)) return [];
    const value = matchValue(match, metric);
    return value === null
      ? []
      : [{
          id: match.id,
          label: match.eventDate ?? season.season,
          value,
          secondaryLabel: `${match.opponent}${match.score ? ` · ${match.score}` : ""}`,
        }];
  });
};

export const availableFootballMetrics = (
  data: AthletePassportFootballData,
): FootballMetric[] => {
  const candidates: FootballMetric[] = [
    "appearances",
    "starts",
    "minutes",
    "goals",
    "assists",
    "yellowCards",
    "redCards",
    "goalsPer90",
  ];
  const goalkeeperMetrics: FootballMetric[] = [
    "goalsConceded",
    "cleanSheets",
    "saves",
    "penaltiesSaved",
  ];
  const hasGoalkeeperEvidence = data.profile?.primaryPosition === "goalkeeper"
    || data.seasons.some((season) =>
      goalkeeperMetrics.some((metric) => seasonValue(season, metric) !== null))
    || data.matches.some((match) =>
      goalkeeperMetrics.some((metric) => matchValue(match, metric) !== null));
  if (hasGoalkeeperEvidence) candidates.push(...goalkeeperMetrics);
  return candidates.filter((metric) =>
    data.seasons.some((season) => seasonValue(season, metric) !== null)
    || data.matches.some((match) => matchValue(match, metric) !== null));
};
