import type {
  AthletePassportDeclaredMetric,
  AthletePassportDeclaredSeason,
} from "@/types/athlete-passport";

export type DeclaredMetricMeasure = "total" | "average" | "percentage";

export type DeclaredMetricDefinition = {
  key: string;
  baseId: string;
  label: string;
  measure: DeclaredMetricMeasure;
  measureLabel: string;
  priority: number;
};

export type DeclaredPerformancePoint = {
  seasonId: string;
  season: string;
  value: number | null;
  displayValue: string | null;
};

export type DeclaredPerformanceSeries = {
  id: string;
  metric: DeclaredMetricDefinition;
  competition: string;
  points: DeclaredPerformancePoint[];
};

export type DeclaredProgressSummary = {
  first: DeclaredPerformancePoint;
  last: DeclaredPerformancePoint;
  absoluteChange: number;
  relativeChangePercent: number | null;
};

const normalizedText = (value: string): string => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[%]/g, " pourcent ")
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const baseMetrics: Array<{
  id: string;
  label: string;
  aliases: RegExp[];
}> = [
  {
    id: "two_points",
    label: "Réussite à 2 pts",
    aliases: [/\b2 (?:points?|pts?)\b/, /\btwo points?\b/],
  },
  {
    id: "three_points",
    label: "Réussite à 3 pts",
    aliases: [/\b3 (?:points?|pts?)\b/, /\bthree points?\b/],
  },
  {
    id: "free_throws",
    label: "Réussite aux lancers francs",
    aliases: [/\blancers? francs?\b/, /\bfree throws?\b/],
  },
  {
    id: "field_goals",
    label: "Réussite aux tirs",
    aliases: [/\breussite aux tirs\b/, /\bfield goals?\b/, /\btirs?\b/],
  },
  { id: "points", label: "Points", aliases: [/\bpoints?\b/, /\bpts?\b/] },
  {
    id: "assists",
    label: "Passes décisives",
    aliases: [/\bpasses? decisives?\b/, /\bassists?\b/, /\bast\b/],
  },
  { id: "rebounds", label: "Rebonds", aliases: [/\brebonds?\b/, /\brebounds?\b/, /\breb\b/] },
  { id: "minutes", label: "Minutes", aliases: [/\bminutes?\b/, /\bmins?\b/] },
  { id: "steals", label: "Interceptions", aliases: [/\binterceptions?\b/, /\bsteals?\b/] },
  { id: "blocks", label: "Contres", aliases: [/\bcontres?\b/, /\bblocks?\b/] },
  {
    id: "turnovers",
    label: "Pertes de balle",
    aliases: [/\bpertes? de balle\b/, /\bturnovers?\b/],
  },
  { id: "games", label: "Matchs", aliases: [/\bmatchs?\b/, /\bgames?\b/, /\bapparitions?\b/] },
];

const basePriority = ["points", "assists", "rebounds", "minutes", "games"];

const metricMeasure = (label: string): DeclaredMetricMeasure => {
  const normalized = normalizedText(label);
  if (
    normalized.includes("pourcent")
    || normalized.includes("reussite")
    || /\bpct\b/.test(normalized)
  ) return "percentage";
  if (
    normalized.includes("par match")
    || normalized.includes("per game")
    || normalized.includes("moyenne")
    || /\bavg\b/.test(normalized)
    || /\/\s*(?:match|game)/i.test(label)
  ) return "average";
  return "total";
};

const measurePriority = (measure: DeclaredMetricMeasure): number =>
  measure === "average" ? 0 : measure === "total" ? 1 : 2;

export const normalizeDeclaredMetric = (
  label: string,
): DeclaredMetricDefinition => {
  const normalized = normalizedText(label);
  const known = baseMetrics.find((candidate) =>
    candidate.aliases.some((alias) => alias.test(normalized)));
  const measure = metricMeasure(label);
  const baseId = known?.id || `custom-${normalized.replace(/\s+/g, "-") || "metric"}`;
  const baseLabel = known?.label || label.trim() || "Indicateur";
  const metricLabel = measure === "average"
    ? `${baseLabel} / match`
    : measure === "percentage"
      ? `${baseLabel} (%)`
      : baseLabel;
  const priorityIndex = basePriority.indexOf(baseId);
  return {
    key: `${baseId}:${measure}`,
    baseId,
    label: metricLabel,
    measure,
    measureLabel: measure === "average"
      ? "Moyenne"
      : measure === "percentage"
        ? "Pourcentage"
        : "Total",
    priority: (priorityIndex < 0 ? 100 : priorityIndex * 3) + measurePriority(measure),
  };
};

export const parseDeclaredMetricValue = (value: string): number | null => {
  const normalized = value
    .trim()
    .replace(/[\s\u00a0']/g, "")
    .replace(/%$/, "")
    .replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const seasonRank = (value: string): number => {
  const year = value.match(/\b(19|20)\d{2}\b/)?.[0];
  return year ? Number(year) : Number.MAX_SAFE_INTEGER;
};

export const sortDeclaredSeasons = (
  seasons: AthletePassportDeclaredSeason[],
): AthletePassportDeclaredSeason[] => seasons
  .map((season, index) => ({ season, index }))
  .sort((left, right) => (
    seasonRank(left.season.season) - seasonRank(right.season.season)
    || left.season.season.localeCompare(right.season.season, "fr")
    || left.index - right.index
  ))
  .map(({ season }) => season);

export const buildDeclaredMetricCatalog = (
  seasons: AthletePassportDeclaredSeason[],
): DeclaredMetricDefinition[] => {
  const catalog = new Map<string, DeclaredMetricDefinition>();
  for (const season of seasons) {
    for (const metric of season.metrics) {
      const definition = normalizeDeclaredMetric(metric.label);
      if (!catalog.has(definition.key)) catalog.set(definition.key, definition);
    }
  }
  return [...catalog.values()].sort((left, right) => (
    left.priority - right.priority
    || left.label.localeCompare(right.label, "fr")
  ));
};

export const findDeclaredMetric = (
  metrics: AthletePassportDeclaredMetric[],
  key: string,
): AthletePassportDeclaredMetric | undefined => metrics.find(
  (metric) => normalizeDeclaredMetric(metric.label).key === key,
);

const competitionKey = (value: string): string =>
  normalizedText(value) || "competition-non-renseignee";

export const buildDeclaredPerformanceSeries = (
  seasons: AthletePassportDeclaredSeason[],
): DeclaredPerformanceSeries[] => {
  const sortedSeasons = sortDeclaredSeasons(seasons);
  const catalog = buildDeclaredMetricCatalog(sortedSeasons);
  const competitions = new Map<string, {
    label: string;
    seasons: AthletePassportDeclaredSeason[];
  }>();
  for (const season of sortedSeasons) {
    const key = competitionKey(season.competition);
    const current = competitions.get(key) ?? {
      label: season.competition.trim() || "Compétition non renseignée",
      seasons: [],
    };
    current.seasons.push(season);
    competitions.set(key, current);
  }

  const result: DeclaredPerformanceSeries[] = [];
  for (const [key, competition] of competitions) {
    for (const metric of catalog) {
      const points = competition.seasons.map((season): DeclaredPerformancePoint => {
        const source = findDeclaredMetric(season.metrics, metric.key);
        const displayValue = source?.value.trim() || null;
        return {
          seasonId: season.id,
          season: season.season || "Saison non précisée",
          value: displayValue ? parseDeclaredMetricValue(displayValue) : null,
          displayValue,
        };
      });
      if (points.filter((point) => point.value !== null).length < 2) continue;
      result.push({
        id: `${key}:${metric.key}`,
        metric,
        competition: competition.label,
        points,
      });
    }
  }
  return result.sort((left, right) => (
    left.metric.priority - right.metric.priority
    || left.metric.label.localeCompare(right.metric.label, "fr")
    || left.competition.localeCompare(right.competition, "fr")
  ));
};

export const summarizeDeclaredProgress = (
  series: DeclaredPerformanceSeries,
): DeclaredProgressSummary | null => {
  const comparable = series.points.filter(
    (point): point is DeclaredPerformancePoint & { value: number } =>
      point.value !== null,
  );
  const first = comparable[0];
  const last = comparable.at(-1);
  if (!first || !last || first.seasonId === last.seasonId) return null;
  const absoluteChange = last.value - first.value;
  return {
    first,
    last,
    absoluteChange,
    relativeChangePercent: first.value === 0
      ? null
      : absoluteChange / Math.abs(first.value) * 100,
  };
};
