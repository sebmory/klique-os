import type {
  AthletePassportDeclaredMetric,
  AthletePassportDeclaredSeason,
} from "@/types/athlete-passport";
import { formatStatisticValue } from "./statistic-format";

export type DeclaredMetricMeasure = "total" | "average" | "percentage" | "value";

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
    aliases: [/\bpasses?(?: decisives?)?\b/, /\bassists?\b/, /\bast\b/],
  },
  { id: "rebounds", label: "Rebonds", aliases: [/\brebonds?\b/, /\brebounds?\b/, /\breb\b/] },
  { id: "minutes", label: "Minutes", aliases: [/\bminutes?\b/, /\bmins?\b/] },
  { id: "steals", label: "Interceptions", aliases: [/\binterceptions?\b/, /\bsteals?\b/] },
  { id: "blocks", label: "Contres", aliases: [/\bcontres?\b/, /\bblocks?\b/] },
  {
    id: "turnovers",
    label: "Pertes de balle",
    aliases: [/\bpertes? de balle\b/, /\bballes? perdues?\b/, /\bturnovers?\b/],
  },
  { id: "games", label: "Matchs", aliases: [/\bmatchs?\b/, /\bgames?\b/, /\bapparitions?\b/] },
];

const basePriority = ["points", "assists", "rebounds", "minutes", "games"];

const legacyBasketballAverageLabels = new Set([
  "minutes",
  "points",
  "rebonds",
  "passes decisives",
  "interceptions",
  "contres",
  "pertes de balle",
]);

const explicitTotalPattern = /\b(?:total|totaux|cumule|cumules|cumul|saison)\b/;

const metricSubject = (label: string): string => {
  const normalized = normalizedText(label);
  if (/^(?:matchs?|games?|apparitions?)(?: joues?)?$/.test(normalized)) return normalized;
  return normalized
    .replace(/\b(?:par match|per game|moyenne|avg)\b/g, " ")
    .replace(/\b(?:match|game)\b$/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

const isBasketball = (sport: string | undefined): boolean =>
  /\bbasket(?:ball)?\b/i.test(sport ?? "");

const isHistoricalBasketballPreset = (
  metrics: AthletePassportDeclaredMetric[],
  sport: string | undefined,
): boolean => {
  if (!isBasketball(sport)) return false;
  const labels = new Set(metrics.map((metric) => normalizedText(metric.label)));
  const hasGames = labels.has("matchs") || labels.has("matchs joues");
  const averageCount = [...legacyBasketballAverageLabels]
    .filter((label) => labels.has(label)).length;
  return hasGames && averageCount >= 3;
};

const metricMeasure = ({
  baseId,
  label,
  value,
  historicalBasketballPreset,
}: {
  baseId: string;
  label: string;
  value?: string;
  historicalBasketballPreset?: boolean;
}): DeclaredMetricMeasure => {
  const normalized = normalizedText(label);
  if (baseId === "games") return "total";
  if (
    normalized.includes("pourcent")
    || normalized.includes("reussite")
    || /\bpct\b/.test(normalized)
    || /%\s*$/.test(value?.trim() ?? "")
  ) return "percentage";
  if (
    normalized.includes("par match")
    || normalized.includes("per game")
    || normalized.includes("moyenne")
    || /\bavg\b/.test(normalized)
    || /\/\s*(?:match|game)/i.test(label)
  ) return "average";
  if (
    historicalBasketballPreset
    && legacyBasketballAverageLabels.has(normalized)
  ) return "average";
  if (explicitTotalPattern.test(normalized)) return "total";
  return "value";
};

const measurePriority = (measure: DeclaredMetricMeasure): number =>
  measure === "average" ? 0
    : measure === "total" ? 1
      : measure === "percentage" ? 2
        : 3;

export const normalizeDeclaredMetric = (
  label: string,
  context: {
    value?: string;
    historicalBasketballPreset?: boolean;
  } = {},
): DeclaredMetricDefinition => {
  const normalized = metricSubject(label);
  const known = baseMetrics.find((candidate) =>
    candidate.aliases.some((alias) => alias.test(normalized)));
  const baseId = known?.id || `custom-${normalized.replace(/\s+/g, "-") || "metric"}`;
  const measure = metricMeasure({
    baseId,
    label,
    value: context.value,
    historicalBasketballPreset: context.historicalBasketballPreset,
  });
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
        : measure === "total"
          ? "Total"
          : "Valeur",
    priority: (priorityIndex < 0 ? 100 : priorityIndex * 3) + measurePriority(measure),
  };
};

export const normalizeDeclaredSeasonMetric = (
  metric: AthletePassportDeclaredMetric,
  metrics: AthletePassportDeclaredMetric[],
  sport?: string,
): DeclaredMetricDefinition => normalizeDeclaredMetric(metric.label, {
  value: metric.value,
  historicalBasketballPreset: isHistoricalBasketballPreset(metrics, sport),
});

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
  sport?: string,
): DeclaredMetricDefinition[] => {
  const catalog = new Map<string, DeclaredMetricDefinition>();
  for (const season of seasons) {
    for (const metric of season.metrics) {
      if (!metric.value.trim()) continue;
      const definition = normalizeDeclaredSeasonMetric(metric, season.metrics, sport);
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
  sport?: string,
): AthletePassportDeclaredMetric | undefined => metrics
  .filter((metric) => normalizeDeclaredSeasonMetric(metric, metrics, sport).key === key)
  .sort((left, right) => Number(Boolean(right.value.trim())) - Number(Boolean(left.value.trim())))
  .at(0);

const competitionKey = (value: string): string =>
  normalizedText(value) || "competition-non-renseignee";

export const buildDeclaredPerformanceSeries = (
  seasons: AthletePassportDeclaredSeason[],
  sport?: string,
): DeclaredPerformanceSeries[] => {
  const sortedSeasons = sortDeclaredSeasons(seasons);
  const catalog = buildDeclaredMetricCatalog(sortedSeasons, sport);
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
        const source = findDeclaredMetric(season.metrics, metric.key, sport);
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

export const declaredSeasonMetricRows = (
  season: AthletePassportDeclaredSeason,
  sport?: string,
): Array<{ label: string; value: string }> => buildDeclaredMetricCatalog([season], sport)
  .map((definition) => {
    const source = findDeclaredMetric(season.metrics, definition.key, sport);
    return source?.value.trim()
      ? { label: definition.label, value: formatStatisticValue(source.value, definition.measure) }
      : null;
  })
  .filter((row): row is { label: string; value: string } => row !== null);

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
