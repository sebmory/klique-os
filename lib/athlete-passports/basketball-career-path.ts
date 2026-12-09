import type { AthletePassportBasketballStats } from "@/types/athlete-passport";

export type BasketballCareerPathStage = {
  key: string;
  team: string;
  seasonLabel: string;
  summaries: AthletePassportBasketballStats[];
  competitions: string[];
  hasPartialCoverage: boolean;
};

export type BasketballCareerPathPage = {
  stages: BasketballCareerPathStage[];
  continuation: boolean;
};

const seasonBounds = (season: string): { start: number; end: number } | null => {
  const match = /^(\d{4})[\/–-](\d{4})$/.exec(season.trim());
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  return Number.isInteger(start) && Number.isInteger(end) ? { start, end } : null;
};

const normalizeTeam = (team: string): string => team
  .normalize("NFKD")
  .replace(/\p{Diacritic}/gu, "")
  .replace(/\s+/g, " ")
  .trim()
  .toLowerCase();

const summaryKey = (summary: AthletePassportBasketballStats): string => [
  summary.officialSeasonId || summary.season,
  summary.officialLeagueId || summary.competition,
  summary.officialTeamId || summary.club,
].join("|");

const stageSeasonLabel = (summaries: AthletePassportBasketballStats[]): string => {
  const bounds = summaries
    .map((summary) => seasonBounds(summary.season))
    .filter((value): value is { start: number; end: number } => value !== null)
    .sort((left, right) => left.start - right.start);
  if (bounds.length === 0) return summaries.map((summary) => summary.season).join(" · ");
  const first = bounds[0];
  const last = bounds.at(-1) ?? first;
  return first.start === last.start ? `${first.start}–${first.end}` : `${first.start}–${last.end}`;
};

export const buildBasketballCareerPath = (
  statistics: AthletePassportBasketballStats[],
): BasketballCareerPathStage[] => {
  const byTeam = new Map<string, AthletePassportBasketballStats[]>();
  for (const summary of statistics) {
    const key = normalizeTeam(summary.club);
    if (!key) continue;
    const current = byTeam.get(key) ?? [];
    if (!current.some((candidate) => summaryKey(candidate) === summaryKey(summary))) {
      current.push(summary);
      byTeam.set(key, current);
    }
  }

  const stages: BasketballCareerPathStage[] = [];
  for (const [teamKey, teamSummaries] of byTeam) {
    const bySeason = new Map<number, AthletePassportBasketballStats[]>();
    const undated: AthletePassportBasketballStats[] = [];
    for (const summary of teamSummaries) {
      const bounds = seasonBounds(summary.season);
      if (!bounds) {
        undated.push(summary);
        continue;
      }
      bySeason.set(bounds.start, [...(bySeason.get(bounds.start) ?? []), summary]);
    }
    const starts = [...bySeason.keys()].sort((left, right) => left - right);
    let consecutive: AthletePassportBasketballStats[] = [];
    let previousStart: number | null = null;
    const pushStage = (summaries: AthletePassportBasketballStats[]) => {
      if (summaries.length === 0) return;
      const sorted = [...summaries].sort((left, right) => (
        (seasonBounds(left.season)?.start ?? 0) - (seasonBounds(right.season)?.start ?? 0)
        || left.competition.localeCompare(right.competition, "fr")
      ));
      stages.push({
        key: `${teamKey}|${stageSeasonLabel(sorted)}`,
        team: sorted[0].club,
        seasonLabel: stageSeasonLabel(sorted),
        summaries: sorted,
        competitions: [...new Set(sorted.map((summary) => summary.competition))],
        hasPartialCoverage: sorted.some((summary) => (
          summary.sourceCoverage === "partial" || summary.sourceCoverage === "unverified"
        )),
      });
    };
    for (const start of starts) {
      if (previousStart !== null && start !== previousStart + 1) {
        pushStage(consecutive);
        consecutive = [];
      }
      consecutive.push(...(bySeason.get(start) ?? []));
      previousStart = start;
    }
    pushStage(consecutive);
    pushStage(undated);
  }

  return stages.sort((left, right) => {
    const leftStart = seasonBounds(left.summaries[0]?.season ?? "")?.start ?? 0;
    const rightStart = seasonBounds(right.summaries[0]?.season ?? "")?.start ?? 0;
    return leftStart - rightStart || left.team.localeCompare(right.team, "fr");
  });
};

export const paginateBasketballCareerPath = (
  stages: BasketballCareerPathStage[],
): BasketballCareerPathPage[] => {
  const pages: BasketballCareerPathPage[] = [];
  let current: BasketballCareerPathStage[] = [];
  let weight = 0;
  for (const stage of stages) {
    const stageWeight = 2 + Math.min(stage.summaries.length, 5);
    if (current.length > 0 && weight + stageWeight > 12) {
      pages.push({ stages: current, continuation: pages.length > 0 });
      current = [];
      weight = 0;
    }
    current.push(stage);
    weight += stageWeight;
  }
  if (current.length > 0) pages.push({ stages: current, continuation: pages.length > 0 });
  return pages;
};
