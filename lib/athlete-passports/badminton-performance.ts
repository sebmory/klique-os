import type {
  AthletePassportBadmintonData,
  AthletePassportBadmintonDiscipline,
  AthletePassportBadmintonInterclubMatch,
  AthletePassportBadmintonRankingFamily,
  AthletePassportBadmintonRankingSnapshot,
  AthletePassportBadmintonTournament,
} from "@/types/athlete-passport";

export type BadmintonPerformanceContext = "all" | "tournament" | "interclub";
export type BadmintonPerformancePeriod = "all" | "12m" | "24m";

export type BadmintonPerformanceFilters = {
  season: string;
  period: BadmintonPerformancePeriod;
  discipline: "all" | AthletePassportBadmintonDiscipline;
  context: BadmintonPerformanceContext;
  rankingFamily: AthletePassportBadmintonRankingFamily;
};

export type BadmintonPerformanceMatch = {
  id: string;
  context: Exclude<BadmintonPerformanceContext, "all">;
  season: string;
  date: string | null;
  discipline: AthletePassportBadmintonDiscipline;
  partner: string | null;
  opponents: string;
  outcome: AthletePassportBadmintonInterclubMatch["outcome"];
  setsWon: number | null;
  setsLost: number | null;
};

export type BadmintonPerformanceSummary = {
  matches: number;
  victories: number;
  defeats: number;
  winRate: number | null;
  setsWon: number | null;
  setsLost: number | null;
  partnerPerformance: Array<{ label: string; matches: number; victories: number; winRate: number }>;
  opponentPerformance: Array<{ label: string; matches: number; victories: number; winRate: number }>;
};

const publicationOrdinal = (snapshot: Pick<
  AthletePassportBadmintonRankingSnapshot,
  "year" | "week"
>): number => snapshot.year * 53 + snapshot.week;

const periodWeeks: Record<Exclude<BadmintonPerformancePeriod, "all">, number> = {
  "12m": 52,
  "24m": 104,
};

const scoreSets = (score: string): { won: number; lost: number } | null => {
  const sets = [...score.matchAll(/(\d+)\s*[-–]\s*(\d+)/g)]
    .map((match) => [Number(match[1]), Number(match[2])] as const)
    .filter(([left, right]) => Number.isFinite(left) && Number.isFinite(right));
  if (sets.length === 0) return null;
  return sets.reduce(
    (total, [left, right]) => ({
      won: total.won + (left > right ? 1 : 0),
      lost: total.lost + (right > left ? 1 : 0),
    }),
    { won: 0, lost: 0 },
  );
};

const seasonFromDate = (date: string | null): string =>
  date?.slice(0, 4) || "Date inconnue";

export const badmintonPerformanceMatches = (
  tournaments: AthletePassportBadmintonTournament[],
  data: AthletePassportBadmintonData,
): BadmintonPerformanceMatch[] => {
  const tournamentMatches = tournaments.flatMap((tournament) =>
    tournament.disciplines.flatMap((group) =>
      group.matches.map((match) => {
        const sets = scoreSets(match.athleteScore);
        return {
          id: match.id,
          context: "tournament" as const,
          season: seasonFromDate(match.eventDate),
          date: match.eventDate,
          discipline: match.discipline,
          partner: match.partner,
          opponents: match.opponents,
          outcome: match.outcome,
          setsWon: sets?.won ?? null,
          setsLost: sets?.lost ?? null,
        };
      }),
    ),
  );
  const interclubMatches = data.interclubs.flatMap((season) =>
    season.matches.map((match) => ({
      id: match.id,
      context: "interclub" as const,
      season: season.season,
      date: match.eventDate,
      discipline: match.discipline,
      partner: match.partner,
      opponents: match.opponents,
      outcome: match.outcome,
      setsWon: match.setsWon,
      setsLost: match.setsLost,
    })),
  );
  return [...tournamentMatches, ...interclubMatches];
};

const periodDateCutoff = (
  matches: BadmintonPerformanceMatch[],
  period: BadmintonPerformancePeriod,
): number | null => {
  if (period === "all") return null;
  const latest = matches.reduce((maximum, match) => {
    const timestamp = match.date ? new Date(`${match.date}T00:00:00Z`).getTime() : Number.NaN;
    return Number.isNaN(timestamp) ? maximum : Math.max(maximum, timestamp);
  }, Number.NEGATIVE_INFINITY);
  if (!Number.isFinite(latest)) return null;
  const cutoff = new Date(latest);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - (period === "12m" ? 12 : 24));
  return cutoff.getTime();
};

export const filterBadmintonPerformanceMatches = (
  matches: BadmintonPerformanceMatch[],
  filters: BadmintonPerformanceFilters,
): BadmintonPerformanceMatch[] => {
  const cutoff = periodDateCutoff(matches, filters.period);
  return matches.filter((match) => {
    if (filters.season !== "all" && match.season !== filters.season) return false;
    if (filters.discipline !== "all" && match.discipline !== filters.discipline) return false;
    if (filters.context !== "all" && match.context !== filters.context) return false;
    if (cutoff !== null && match.date) {
      return new Date(`${match.date}T00:00:00Z`).getTime() >= cutoff;
    }
    return cutoff === null;
  });
};

const groupedPerformance = (
  matches: BadmintonPerformanceMatch[],
  label: (match: BadmintonPerformanceMatch) => string | null,
): Array<{ label: string; matches: number; victories: number; winRate: number }> => {
  const groups = new Map<string, { matches: number; victories: number }>();
  for (const match of matches) {
    const value = label(match)?.trim();
    if (!value) continue;
    const current = groups.get(value) ?? { matches: 0, victories: 0 };
    current.matches += 1;
    current.victories += match.outcome === "victory" ? 1 : 0;
    groups.set(value, current);
  }
  return [...groups.entries()]
    .map(([groupLabel, totals]) => ({
      label: groupLabel,
      ...totals,
      winRate: totals.matches === 0 ? 0 : totals.victories / totals.matches,
    }))
    .sort((left, right) =>
      right.winRate - left.winRate
      || right.matches - left.matches
      || left.label.localeCompare(right.label, "fr"))
    .slice(0, 6);
};

export const summarizeBadmintonPerformance = (
  matches: BadmintonPerformanceMatch[],
): BadmintonPerformanceSummary => {
  const completed = matches.filter((match) =>
    match.outcome === "victory" || match.outcome === "defeat");
  const victories = completed.filter((match) => match.outcome === "victory").length;
  const defeats = completed.filter((match) => match.outcome === "defeat").length;
  const documentedSets = matches.filter((match) =>
    match.setsWon !== null && match.setsLost !== null);
  return {
    matches: matches.length,
    victories,
    defeats,
    winRate: completed.length === 0 ? null : victories / completed.length,
    setsWon: documentedSets.length === 0
      ? null
      : documentedSets.reduce((sum, match) => sum + (match.setsWon ?? 0), 0),
    setsLost: documentedSets.length === 0
      ? null
      : documentedSets.reduce((sum, match) => sum + (match.setsLost ?? 0), 0),
    partnerPerformance: groupedPerformance(matches, (match) => match.partner),
    opponentPerformance: groupedPerformance(matches, (match) => match.opponents),
  };
};

export const filterBadmintonRankings = (
  rankings: AthletePassportBadmintonRankingSnapshot[],
  filters: BadmintonPerformanceFilters,
): AthletePassportBadmintonRankingSnapshot[] => {
  const familyRankings = rankings.filter((ranking) =>
    ranking.family === filters.rankingFamily
    && (filters.discipline === "all" || ranking.discipline === filters.discipline)
    && (filters.season === "all" || String(ranking.year) === filters.season));
  if (filters.period === "all" || familyRankings.length === 0) {
    return familyRankings;
  }
  const latest = Math.max(...familyRankings.map(publicationOrdinal));
  const cutoff = latest - periodWeeks[filters.period];
  return familyRankings.filter((ranking) => publicationOrdinal(ranking) >= cutoff);
};

export const latestBadmintonRankings = (
  rankings: AthletePassportBadmintonRankingSnapshot[],
  family: AthletePassportBadmintonRankingFamily,
): AthletePassportBadmintonRankingSnapshot[] => {
  const byDiscipline = new Map<
    AthletePassportBadmintonDiscipline,
    AthletePassportBadmintonRankingSnapshot
  >();
  for (const ranking of rankings.filter((candidate) => candidate.family === family)) {
    const current = byDiscipline.get(ranking.discipline);
    if (!current || publicationOrdinal(ranking) > publicationOrdinal(current)) {
      byDiscipline.set(ranking.discipline, ranking);
    }
  }
  return (["simple", "double", "mixte"] as const)
    .flatMap((discipline) => byDiscipline.get(discipline) ?? []);
};

export const bestDocumentedBadmintonRank = (
  rankings: AthletePassportBadmintonRankingSnapshot[],
): AthletePassportBadmintonRankingSnapshot | null =>
  rankings
    .filter((ranking) => ranking.rank !== null)
    .sort((left, right) =>
      (left.rank ?? Number.POSITIVE_INFINITY) - (right.rank ?? Number.POSITIVE_INFINITY)
      || publicationOrdinal(right) - publicationOrdinal(left))[0] ?? null;
