"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  AthletePassportDeclaredPage,
  buildDeclaredPassportPages,
} from "@/components/crm/AthletePassportDeclaredPage";
import styles from "@/components/crm/AthletePassportBasketballPreview.module.css";
import {
  buildBasketballCareerPath,
  paginateBasketballCareerPath,
  type BasketballCareerPathStage,
} from "@/lib/athlete-passports/basketball-career-path";
import { nationalityFlagSvg } from "@/lib/athlete-passports/nationalities";
import type {
  AthletePassportBasketballCareerGame,
  AthletePassportBasketballCareerValue,
  AthletePassportBasketballStats,
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportHonour,
  AthletePassportHonourKind,
  AthletePassportNationality,
} from "@/types/athlete-passport";

export type BasketballPassportSection = "profile" | "career" | "performance" | "honours" | "gallery";

const sectionLabels: Record<BasketballPassportSection, string> = {
  profile: "Profil",
  career: "Carrière",
  performance: "Performances",
  honours: "Palmarès",
  gallery: "Médias",
};

const femininePositionLabels: Record<string, string> = {
  "1": "Meneuse",
  "2": "Arrière",
  "3": "Ailière",
  "4": "Ailière forte",
  "5": "Pivot",
};

const honourKindLabels: Record<AthletePassportHonourKind, string> = {
  selection: "Sélection",
  team_title: "Titre collectif",
  individual_distinction: "Distinction individuelle",
};

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

function PassportNationalities({
  nationalities,
}: {
  nationalities: AthletePassportNationality[];
}) {
  if (nationalities.length === 0) return null;
  return (
    <ul className={styles.profileNationalities} aria-label="Nationalités confirmées">
      {nationalities.map((nationality) => {
        const flagSvg = nationalityFlagSvg(nationality.countryCode);
        return (
          <li key={`${nationality.countryCode ?? "other"}-${nationality.countryName}`}>
            {flagSvg ? (
              <span
                className={styles.nationalityFlag}
                aria-hidden="true"
                dangerouslySetInnerHTML={{ __html: flagSvg }}
              />
            ) : null}
            <span>{nationality.countryName}</span>
          </li>
        );
      })}
    </ul>
  );
}

export const basketballPositionLabel = (
  value: string,
  explicitGender?: "feminine" | "masculine" | null,
): string => {
  const parts = value
    .split(/\s*[,;/]\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return value;
  const numericPositions = parts.every((part) => /^[1-5]$/.test(part));
  if (!numericPositions) return value;
  if (explicitGender === "feminine") {
    return parts.map((part) => femininePositionLabels[part]).join(" · ");
  }
  return `${parts.length === 1 ? "Poste" : "Postes"} ${parts.join(" · ")}`;
};

export const basketballPassportSeasonLabel = (season: string): string =>
  season.replace(/^(\d{4})[\/–-](\d{4})$/, "$1–$2");

export const basketballPassportIsCurrentSeason = (
  season: string,
  today = new Date(),
): boolean => {
  const match = /^(\d{4})[\/–-](\d{4})$/.exec(season);
  if (!match) return false;
  const startYear = Number(match[1]);
  const endYear = Number(match[2]);
  if (endYear !== startYear + 1) return false;
  const timestamp = today.getTime();
  return timestamp >= Date.UTC(startYear, 6, 1)
    && timestamp < Date.UTC(endYear, 6, 1);
};

const honourPeriodRank = (honour: AthletePassportHonour): number => {
  const years = honour.period.match(/\d{4}/g)?.map(Number) ?? [];
  return years.length > 0 ? Math.max(...years) : 0;
};

const chunk = <Item,>(items: Item[], size: number): Item[][] => {
  const chunks: Item[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};

type HonourPageItem = {
  honour: AthletePassportHonour;
};
type CareerMetric = {
  label: string;
  total: string;
  average: string | null;
  averageLabel: "Moy." | "Réussite";
};

type CareerPage = {
  season: string;
  summaries: AthletePassportBasketballStats[];
  continuation: boolean;
};

export type BasketballPassportCurrentCompetition = {
  season: string;
  officialSeasonId: string;
  officialLeagueId: string;
  shortLabel: string;
  competition: string;
};

export type BasketballPassportPerformanceMetricKey =
  | "points"
  | "minutes"
  | "rebounds"
  | "assists"
  | "steals"
  | "blocks"
  | "fieldGoals"
  | "twoPoints"
  | "threePoints"
  | "freeThrows";

type BasketballPassportShootingMetricKey =
  | "fieldGoals"
  | "twoPoints"
  | "threePoints"
  | "freeThrows";

type BasketballPassportPerformanceMetricDefinition = {
  key: BasketballPassportPerformanceMetricKey;
  label: string;
  chartLabel: string;
  matchLabel: string;
  unit: string;
  supportsBest: boolean;
};

export type BasketballPassportMetricChartDatum = {
  season: string;
  average: number | null;
  averageLabel: string | null;
  totalLabel: string | null;
  games: number;
  current: boolean;
  available: boolean;
};

type PerformanceExplorerRequest = {
  returnPageIndex: number;
  summary: AthletePassportBasketballStats;
};

const pointsAverageFormatter = new Intl.NumberFormat("fr-CH", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const performanceMetricDefinitions: BasketballPassportPerformanceMetricDefinition[] = [
  {
    key: "points",
    label: "Points",
    chartLabel: "Points par match",
    matchLabel: "Points match par match",
    unit: "point",
    supportsBest: true,
  },
  {
    key: "minutes",
    label: "Minutes",
    chartLabel: "Minutes par match",
    matchLabel: "Minutes match par match",
    unit: "minute",
    supportsBest: true,
  },
  {
    key: "rebounds",
    label: "Rebonds",
    chartLabel: "Rebonds par match",
    matchLabel: "Rebonds match par match",
    unit: "rebond",
    supportsBest: true,
  },
  {
    key: "assists",
    label: "Passes",
    chartLabel: "Passes par match",
    matchLabel: "Passes match par match",
    unit: "passe",
    supportsBest: true,
  },
  {
    key: "steals",
    label: "Interceptions",
    chartLabel: "Interceptions par match",
    matchLabel: "Interceptions match par match",
    unit: "interception",
    supportsBest: true,
  },
  {
    key: "blocks",
    label: "Contres",
    chartLabel: "Contres par match",
    matchLabel: "Contres match par match",
    unit: "contre",
    supportsBest: true,
  },
  {
    key: "fieldGoals",
    label: "Tirs de champ (2 + 3 pts, hors LF)",
    chartLabel: "Réussite · Tirs de champ (2 + 3 pts, hors LF)",
    matchLabel: "Tirs de champ match par match",
    unit: "%",
    supportsBest: false,
  },
  {
    key: "twoPoints",
    label: "2 points",
    chartLabel: "Réussite · 2 points",
    matchLabel: "2 points match par match",
    unit: "%",
    supportsBest: false,
  },
  {
    key: "threePoints",
    label: "3 points",
    chartLabel: "Réussite · 3 points",
    matchLabel: "3 points match par match",
    unit: "%",
    supportsBest: false,
  },
  {
    key: "freeThrows",
    label: "Lancers francs",
    chartLabel: "Réussite · Lancers francs",
    matchLabel: "Lancers francs match par match",
    unit: "%",
    supportsBest: false,
  },
];

const shootingMetricFields: Record<
  BasketballPassportShootingMetricKey,
  {
    made: keyof AthletePassportBasketballCareerGame;
    attempted: keyof AthletePassportBasketballCareerGame;
  }
> = {
  fieldGoals: { made: "fieldGoalsMade", attempted: "fieldGoalsAttempted" },
  twoPoints: { made: "twoPointsMade", attempted: "twoPointsAttempted" },
  threePoints: { made: "threePointsMade", attempted: "threePointsAttempted" },
  freeThrows: { made: "freeThrowsMade", attempted: "freeThrowsAttempted" },
};

const isShootingMetric = (
  key: BasketballPassportPerformanceMetricKey,
): key is BasketballPassportShootingMetricKey => key in shootingMetricFields;

const basketballPassportShootingValues = (
  game: AthletePassportBasketballCareerGame,
  metricKey: BasketballPassportShootingMetricKey,
): { made: number | null; attempted: number | null } => {
  const fields = shootingMetricFields[metricKey];
  const made = game[fields.made];
  const attempted = game[fields.attempted];
  return {
    made: typeof made === "number" ? made : null,
    attempted: typeof attempted === "number" ? attempted : null,
  };
};

const performanceMetricDefinition = (
  key: BasketballPassportPerformanceMetricKey,
): BasketballPassportPerformanceMetricDefinition =>
  performanceMetricDefinitions.find((definition) => definition.key === key)
  ?? performanceMetricDefinitions[0];

const readFormattedNumber = (value: string | null | undefined): number | null => {
  const match = value?.match(/^\d+(?:[.,]\d+)?/);
  if (!match) return null;
  const parsed = Number(match[0].replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};

const gameDateFormatter = new Intl.DateTimeFormat("fr-CH", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  timeZone: "UTC",
});

const basketballPassportGameDateLabel = (value: string | null): string => {
  if (!value) return "Date inconnue";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  return gameDateFormatter.format(new Date(Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  )));
};

const basketballPassportGameShortDateLabel = (value: string | null): string => {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}.${match[2]}` : value;
};

const basketballPassportGameDomId = (gameId: string): string =>
  `career-game-${gameId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

export const basketballPassportDocumentedScoring = (
  summary: AthletePassportBasketballStats,
): {
  games: AthletePassportBasketballCareerGame[];
  documentedCount: number;
  bestPoints: number | null;
  bestGames: AthletePassportBasketballCareerGame[];
} => {
  const games = [...(summary.gameDetails?.games ?? [])].sort((left, right) => (
    (left.date ?? "9999-99-99").localeCompare(right.date ?? "9999-99-99")
    || left.gameId.localeCompare(right.gameId)
  ));
  const documentedGames = games.filter(
    (game): game is AthletePassportBasketballCareerGame & { points: number } =>
      game.points !== null,
  );
  const bestPoints = documentedGames.length > 0
    ? Math.max(...documentedGames.map((game) => game.points))
    : null;
  return {
    games,
    documentedCount: documentedGames.length,
    bestPoints,
    bestGames: bestPoints === null
      ? []
      : documentedGames.filter((game) => game.points === bestPoints),
  };
};

const basketballPassportCareerMetric = (
  summary: AthletePassportBasketballStats,
  metricKey: BasketballPassportPerformanceMetricKey,
): {
  available: boolean;
  average: number | null;
  averageLabel: string | null;
  totalLabel: string | null;
} => {
  if (isShootingMetric(metricKey)) {
    const total = summary.career[metricKey]?.total ?? null;
    const match = total?.match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/);
    if (!match) {
      return { available: false, average: null, averageLabel: null, totalLabel: null };
    }
    const made = Number(match[1].replace(",", "."));
    const attempted = Number(match[2].replace(",", "."));
    const percentage = attempted > 0 ? made / attempted * 100 : null;
    return {
      available: true,
      average: percentage,
      averageLabel: percentage === null ? null : `${pointsAverageFormatter.format(percentage)} %`,
      totalLabel: `${made}/${attempted}`,
    };
  }
  const career = summary.career[metricKey];
  const average = readFormattedNumber(career?.average);
  return {
    available: career !== null,
    average,
    averageLabel: average === null
      ? null
      : `${pointsAverageFormatter.format(average)}${
        metricKey === "minutes" ? " min" : ""
      }`,
    totalLabel: career?.total ?? null,
  };
};

const basketballPassportGameMetricValue = (
  game: AthletePassportBasketballCareerGame,
  metricKey: BasketballPassportPerformanceMetricKey,
): number | null => {
  if (isShootingMetric(metricKey)) {
    const { made, attempted } = basketballPassportShootingValues(game, metricKey);
    return made === null || attempted === null || attempted === 0
      ? null
      : made / attempted * 100;
  }
  return game[metricKey] ?? null;
};

const basketballPassportMetricValueLabel = (
  value: number | null,
  metricKey: BasketballPassportPerformanceMetricKey,
): string => {
  if (value === null) return "—";
  if (isShootingMetric(metricKey)) return `${pointsAverageFormatter.format(value)} %`;
  if (metricKey === "minutes") return `${pointsAverageFormatter.format(value)} min`;
  return Number.isInteger(value) ? String(value) : pointsAverageFormatter.format(value);
};

const basketballPassportMetricNumberLabel = (
  value: number,
  metricKey: BasketballPassportPerformanceMetricKey,
): string => metricKey === "minutes"
  ? pointsAverageFormatter.format(value)
  : Number.isInteger(value)
    ? String(value)
    : pointsAverageFormatter.format(value);

const basketballPassportMetricSpokenLabel = (
  value: number | null,
  metricKey: BasketballPassportPerformanceMetricKey,
): string => {
  if (value === null) return `${performanceMetricDefinition(metricKey).label} indisponible`;
  if (isShootingMetric(metricKey)) {
    return `${pointsAverageFormatter.format(value)} pour cent de réussite · ${
      performanceMetricDefinition(metricKey).label
    }`;
  }
  const definition = performanceMetricDefinition(metricKey);
  const formattedValue = metricKey === "minutes"
    ? pointsAverageFormatter.format(value)
    : basketballPassportMetricValueLabel(value, metricKey);
  return `${formattedValue} ${definition.unit}${
    value === 1 ? "" : "s"
  }`;
};

const basketballPassportMetricAxisLabel = (
  value: number,
  metricKey: BasketballPassportPerformanceMetricKey,
): string => `${pointsAverageFormatter.format(value)}${isShootingMetric(metricKey) ? " %" : ""}`;

const basketballPassportMetricTotalLabel = (
  value: string | null,
  metricKey: BasketballPassportPerformanceMetricKey,
): string | null => {
  if (value === null) return null;
  if (metricKey === "minutes" || isShootingMetric(metricKey)) return value;
  const suffixes: Record<
    Exclude<
      BasketballPassportPerformanceMetricKey,
      "minutes" | BasketballPassportShootingMetricKey
    >,
    string
  > = {
    points: "pts",
    rebounds: "rebonds",
    assists: "passes",
    steals: "interceptions",
    blocks: "contres",
  };
  return `${value} ${suffixes[metricKey]}`;
};

const basketballPassportGameMetricDisplayLabel = (
  game: AthletePassportBasketballCareerGame,
  metricKey: BasketballPassportPerformanceMetricKey,
): string => {
  const value = basketballPassportGameMetricValue(game, metricKey);
  if (!isShootingMetric(metricKey)) {
    return basketballPassportMetricValueLabel(value, metricKey);
  }
  const { made, attempted } = basketballPassportShootingValues(game, metricKey);
  if (made === null || attempted === null) return "—";
  return `${made}/${attempted}${value === null
    ? ""
    : ` · ${basketballPassportMetricValueLabel(value, metricKey)}`}`;
};

export const basketballPassportDocumentedMetric = (
  summary: AthletePassportBasketballStats,
  metricKey: BasketballPassportPerformanceMetricKey,
) => {
  const games = [...(summary.gameDetails?.games ?? [])].sort((left, right) => (
    (left.date ?? "9999-99-99").localeCompare(right.date ?? "9999-99-99")
    || left.gameId.localeCompare(right.gameId)
  )).map((game) => ({
    game,
    value: basketballPassportGameMetricValue(game, metricKey),
  }));
  const documentedGames = games.filter(
    (entry): entry is typeof entry & { value: number } => entry.value !== null,
  );
  const bestValue = performanceMetricDefinition(metricKey).supportsBest
    && documentedGames.length > 0
    ? Math.max(...documentedGames.map(({ value }) => value))
    : null;
  const documentedShooting = isShootingMetric(metricKey)
    ? games.flatMap(({ game }) => {
        const { made, attempted } = basketballPassportShootingValues(game, metricKey);
        return made === null || attempted === null ? [] : [{ made, attempted }];
      })
    : [];
  const shootingMade = documentedShooting.reduce((sum, value) => sum + value.made, 0);
  const shootingAttempted = documentedShooting.reduce(
    (sum, value) => sum + value.attempted,
    0,
  );
  return {
    games,
    documentedCount: isShootingMetric(metricKey)
      ? documentedShooting.length
      : documentedGames.length,
    bestValue,
    bestGames: bestValue === null
      ? []
      : documentedGames.filter(({ value }) => value === bestValue),
    shootingMade,
    shootingAttempted,
    shootingPercentage: shootingAttempted > 0
      ? shootingMade / shootingAttempted * 100
      : null,
  };
};

export const basketballPassportMetricChartData = (
  statistics: AthletePassportBasketballStats[],
  competition: string,
  metricKey: BasketballPassportPerformanceMetricKey,
  today = new Date(),
): BasketballPassportMetricChartDatum[] => {
  const seasons = new Map<string, BasketballPassportMetricChartDatum>();
  for (const summary of statistics) {
    const matchesCompetition = competition.startsWith("official:")
      ? basketballPassportCompetitionKey(summary) === competition
      : summary.competition === competition;
    if (!matchesCompetition || seasons.has(summary.season)) continue;
    const metric = basketballPassportCareerMetric(summary, metricKey);
    seasons.set(summary.season, {
      season: summary.season,
      average: metric.average,
      averageLabel: metric.averageLabel,
      totalLabel: metric.totalLabel,
      games: summary.career.games,
      current: basketballPassportIsCurrentSeason(summary.season, today),
      available: metric.available,
    });
  }
  return [...seasons.values()].sort((left, right) => (
    basketballPassportSeasonLabel(left.season)
      .localeCompare(basketballPassportSeasonLabel(right.season), "fr")
  ));
};

export const basketballPassportPointsChartData = (
  statistics: AthletePassportBasketballStats[],
  competition: string,
  today = new Date(),
): BasketballPassportMetricChartDatum[] =>
  basketballPassportMetricChartData(statistics, competition, "points", today);

export const basketballPassportLeagueShortLabel = (
  officialLeagueId: string | undefined,
  competition: string,
): string => {
  if (officialLeagueId === "6") return "LNA";
  if (officialLeagueId === "7") return "LNB";
  return competition;
};

export const basketballPassportCurrentCompetitions = (
  statistics: AthletePassportBasketballStats[],
  today = new Date(),
): BasketballPassportCurrentCompetition[] => {
  const competitions = new Map<string, BasketballPassportCurrentCompetition>();
  for (const summary of statistics) {
    const officialSeasonId = summary.officialSeasonId?.trim() ?? "";
    const officialLeagueId = summary.officialLeagueId?.trim() ?? "";
    if (
      summary.coverage !== "official_season"
      || !officialSeasonId
      || !officialLeagueId
      || !basketballPassportIsCurrentSeason(summary.season, today)
    ) continue;
    const key = `${officialSeasonId}\u0000${officialLeagueId}`;
    if (competitions.has(key)) continue;
    competitions.set(key, {
      season: summary.season,
      officialSeasonId,
      officialLeagueId,
      shortLabel: basketballPassportLeagueShortLabel(
        officialLeagueId,
        summary.competition,
      ),
      competition: summary.competition,
    });
  }
  return [...competitions.values()].sort((left, right) => (
    Number(left.officialLeagueId) - Number(right.officialLeagueId)
    || left.competition.localeCompare(right.competition, "fr")
  ));
};

const emptyCrmReference: AthletePassportCrmProjectReference = {
  objective: "",
  longTerm: "",
  desiredAreas: "",
  heightWeight: "",
  birthDate: "",
};

type BirthDateParts = { year: number; month: number; day: number };

const readFullBirthDate = (value: string): BirthDateParts | null => {
  const cleaned = value.trim();
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(cleaned);
  const europeanMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+.*)?$/.exec(cleaned);
  const parts = isoMatch
    ? { year: Number(isoMatch[1]), month: Number(isoMatch[2]), day: Number(isoMatch[3]) }
    : europeanMatch
      ? {
          year: Number(europeanMatch[3]),
          month: Number(europeanMatch[2]),
          day: Number(europeanMatch[1]),
        }
      : null;
  if (!parts) return null;
  const parsed = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return parsed.getUTCFullYear() === parts.year
    && parsed.getUTCMonth() === parts.month - 1
    && parsed.getUTCDate() === parts.day
    ? parts
    : null;
};

export const basketballPassportAgeLabel = (
  birthDate: string,
  today = new Date(),
): string | null => {
  const cleaned = birthDate.trim();
  const yearOnly = /^(\d{4})$/.exec(cleaned);
  if (yearOnly) return `Génération ${yearOnly[1]}`;
  const parts = readFullBirthDate(cleaned);
  if (!parts) return null;
  let age = today.getUTCFullYear() - parts.year;
  const currentMonth = today.getUTCMonth() + 1;
  const currentDay = today.getUTCDate();
  if (
    currentMonth < parts.month
    || (currentMonth === parts.month && currentDay < parts.day)
  ) {
    age -= 1;
  }
  return age >= 0 ? `${age} ans` : null;
};

export const basketballPassportHeightLabel = (
  heightWeight: string,
): string | null => {
  const cleaned = heightWeight.replace(/~/g, "").trim();
  const centimetres = /(?:^|[^\d])(\d{2,3}(?:[.,]\d+)?)\s*cm\b/i.exec(cleaned);
  if (centimetres) {
    const height = Number(centimetres[1].replace(",", "."));
    return height >= 100 && height <= 250 ? `${height} cm` : null;
  }
  const metres = /(?:^|[^\d])([12])[.,](\d{1,2})\s*m\b/i.exec(cleaned);
  if (!metres) return null;
  const height = Number(metres[1]) * 100
    + Number(metres[2].padEnd(2, "0").slice(0, 2));
  return height >= 100 && height <= 250 ? `${height} cm` : null;
};

const hasVisibleProject = (data: AthletePassportData): boolean => {
  const project = data.sportingProject;
  return Boolean(
    project.availability.trim()
    || project.soughtProjects.trim()
    || project.education.trim()
    || project.diploma.trim()
    || project.languages.trim(),
  );
};

const paginateHonours = (honours: AthletePassportHonour[]): HonourPageItem[][] => {
  const pages: HonourPageItem[][] = [];
  let pageWeight = 0;
  for (const honour of honours) {
    const itemWeight =
      1
      + Math.ceil(honour.fact.length / 140)
      + Math.ceil(honour.competition.length / 90);
    const currentPage = pages.at(-1);
    if (!currentPage || currentPage.length >= 6 || pageWeight + itemWeight > 18) {
      pages.push([{ honour }]);
      pageWeight = itemWeight;
    } else {
      currentPage.push({ honour });
      pageWeight += itemWeight;
    }
  }
  return pages;
};

const careerMetric = (
  label: string,
  value: AthletePassportBasketballCareerValue | null,
  averageLabel: CareerMetric["averageLabel"] = "Moy.",
): CareerMetric | null => value
  ? { label, total: value.total, average: value.average, averageLabel }
  : null;

const careerMetrics = (summary: AthletePassportBasketballStats): CareerMetric[] => [
  { label: "Matchs", total: String(summary.career.games), average: null, averageLabel: "Moy." },
  careerMetric("Minutes", summary.career.minutes),
  careerMetric("Points", summary.career.points),
  careerMetric("Rebonds", summary.career.rebounds),
  careerMetric("Passes", summary.career.assists),
  careerMetric("Interceptions", summary.career.steals),
  careerMetric("Contres", summary.career.blocks),
  careerMetric(
    "Tirs de champ (2 + 3 pts, hors LF)",
    summary.career.fieldGoals,
    "Réussite",
  ),
  careerMetric("2 points", summary.career.twoPoints ?? null, "Réussite"),
  careerMetric("3 points", summary.career.threePoints ?? null, "Réussite"),
  careerMetric("Lancers francs", summary.career.freeThrows ?? null, "Réussite"),
].filter((metric): metric is CareerMetric => metric !== null);

const paginateCareer = (
  statistics: AthletePassportBasketballStats[],
): CareerPage[] => {
  const seasons = new Map<string, AthletePassportBasketballStats[]>();
  for (const summary of statistics) {
    seasons.set(summary.season, [...(seasons.get(summary.season) ?? []), summary]);
  }
  const pages: CareerPage[] = [];
  for (const [season, summaries] of seasons) {
    let pageSummaries: AthletePassportBasketballStats[] = [];
    let pageWeight = 0;
    for (const summary of summaries) {
      const metricCount = careerMetrics(summary).length;
      const summaryWeight = 4 + Math.ceil(metricCount / 4) * 3;
      if (pageSummaries.length > 0 && pageWeight + summaryWeight > 22) {
        pages.push({
          season,
          summaries: pageSummaries,
          continuation: pages.some((page) => page.season === season),
        });
        pageSummaries = [];
        pageWeight = 0;
      }
      pageSummaries.push(summary);
      pageWeight += summaryWeight;
    }
    if (pageSummaries.length > 0) {
      pages.push({
        season,
        summaries: pageSummaries,
        continuation: pages.some((page) => page.season === season),
      });
    }
  }
  return pages;
};

const basketballPassportCompetitionKey = (
  summary: AthletePassportBasketballStats,
): string => summary.officialLeagueId
  ? `official:${summary.officialLeagueId}`
  : `label:${summary.competition}`;

function Sheet({
  section,
  pageIndex,
  pageCount,
  onPrevious,
  onNext,
  previousDestination,
  nextDestination,
  children,
}: {
  section: BasketballPassportSection;
  pageIndex: number;
  pageCount: number;
  onPrevious: () => void;
  onNext: () => void;
  previousDestination?: string;
  nextDestination?: string;
  children: ReactNode;
}) {
  return (
    <article
      className={styles.sheet}
      data-passport-sheet={section}
      aria-label={`${sectionLabels[section]} · page ${pageIndex + 1} sur ${pageCount}`}
    >
      <header className={styles.sheetHeader}>
        <span>KLIQUE · Player Passport</span>
        <span>Privé</span>
      </header>
      <div className={styles.sheetBody} data-passport-scroll>{children}</div>
      <footer className={styles.sheetFooter}>
        <span>{sectionLabels[section]} · {pageIndex + 1}/{pageCount}</span>
        <div>
          <button
            type="button"
            onClick={onPrevious}
            disabled={pageIndex === 0}
            aria-label={previousDestination
              ? `Page précédente : ${previousDestination}`
              : "Page précédente"}
            data-destination={previousDestination ? "true" : undefined}
          >
            <span aria-hidden="true">←</span>
            {previousDestination ? <span>{previousDestination}</span> : null}
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={pageIndex === pageCount - 1}
            aria-label={nextDestination
              ? `Page suivante : ${nextDestination}`
              : "Page suivante"}
            data-destination={nextDestination ? "true" : undefined}
          >
            {nextDestination ? <span>{nextDestination}</span> : null}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </footer>
    </article>
  );
}

function ProfileMainPage({
  data,
  presentation,
  crmReference,
  confirmedTeam,
  confirmedCompetition,
  currentCompetitions,
  mainStatistics,
  onSelectCareer,
}: {
  data: AthletePassportData;
  presentation: string;
  crmReference: AthletePassportCrmProjectReference;
  confirmedTeam: string;
  confirmedCompetition: string;
  currentCompetitions: Array<BasketballPassportCurrentCompetition & { pageIndex: number }>;
  mainStatistics: Array<{ label: string; value: string }>;
  onSelectCareer: (pageIndex: number) => void;
}) {
  const hasMeasurements = data.wingspanCm !== null || data.standingReachCm !== null;
  const availability = data.sportingProject.availability.trim();
  const identityFacts = [
    basketballPassportAgeLabel(data.birthDate || crmReference.birthDate),
    data.heightCm
      ? `${data.heightCm} cm`
      : basketballPassportHeightLabel(crmReference.heightWeight),
    data.weightKg ? `${data.weightKg} kg` : null,
    basketballPositionLabel(data.positionDiscipline),
  ].filter((value): value is string => Boolean(value));
  const team = confirmedTeam && confirmedTeam !== data.clubTeam ? confirmedTeam : "";
  return (
    <div className={styles.profilePage}>
      <div className={styles.profilePortrait}>
        {data.portraitUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.portraitUrl} alt={`Portrait de ${data.athleteName}`} />
        ) : (
          <div className={styles.portraitFallback}>{initials(data.athleteName)}</div>
        )}
        <div className={styles.profileIdentity}>
          <p className={styles.profileBadge}>Profil basket</p>
          <h3>{data.athleteName}</h3>
          <PassportNationalities
            nationalities={(data.nationalities ?? []).length
              ? data.nationalities ?? []
              : crmReference.nationalities ?? []}
          />
          {identityFacts.length > 0 ? (
            <ul className={styles.profileFacts}>
              {identityFacts.map((fact) => <li key={fact}>{fact}</li>)}
            </ul>
          ) : null}
          {data.clubTeam ? <strong>{data.clubTeam}</strong> : null}
          {team ? <span>Équipe · {team}</span> : null}
          {currentCompetitions.length > 0 ? (
            <div className={styles.profileCompetitions}>
              <p>
                Compétitions · {basketballPassportSeasonLabel(currentCompetitions[0].season)}
              </p>
              <div>
                {currentCompetitions.map((competition) => (
                  <button
                    type="button"
                    key={`${competition.officialSeasonId}-${competition.officialLeagueId}`}
                    onClick={() => onSelectCareer(competition.pageIndex)}
                    aria-label={`Ouvrir Carrière · ${competition.shortLabel} · ${competition.competition} · ${basketballPassportSeasonLabel(competition.season)}`}
                  >
                    <strong>{competition.shortLabel}</strong>
                    <span>{competition.competition}</span>
                    <i aria-hidden="true">→</i>
                  </button>
                ))}
              </div>
            </div>
          ) : confirmedCompetition ? (
            <span>Compétition · {confirmedCompetition}</span>
          ) : null}
        </div>
      </div>
      <div className={styles.profileSummary}>
        <div className={styles.profileSummaryCopy}>
          {availability ? (
            <p className={styles.profileAvailability}>
              <span>Disponibilité</span>
              <strong>{availability}</strong>
            </p>
          ) : null}
          {presentation ? <p>{presentation}</p> : null}
        </div>
        {hasMeasurements || mainStatistics.length > 0 ? (
          <dl className={styles.profileMeasurements}>
            {mainStatistics.slice(0, 4).map((statistic) => (
              <div key={statistic.label}><dt>{statistic.label}</dt><dd>{statistic.value}</dd></div>
            ))}
            {data.wingspanCm !== null ? (
              <div><dt>Envergure</dt><dd>{data.wingspanCm} cm</dd></div>
            ) : null}
            {data.standingReachCm !== null ? (
              <div><dt>Portée debout</dt><dd>{data.standingReachCm} cm</dd></div>
            ) : null}
          </dl>
        ) : null}
      </div>
    </div>
  );
}

function ProjectPage({
  data,
}: {
  data: AthletePassportData;
}) {
  const project = data.sportingProject;
  const projectCopy = project.soughtProjects.trim();
  const education = [
    project.education.trim(),
    project.diploma.trim(),
  ].filter(Boolean).join("\n");
  const details = [
    { label: "Formation et diplôme", value: education },
    { label: "Langues", value: project.languages.trim() },
  ].filter((entry) => entry.value);
  return (
    <div className={styles.projectPage}>
      <p className={styles.pageEyebrow}>Profil basket · Projet sportif</p>
      <h3>Projet sportif</h3>
      {projectCopy ? <p className={styles.projectCopy}>{projectCopy}</p> : null}
      {project.availability.trim() ? (
        <p className={styles.projectAvailability}>
          <span>Disponibilité</span>
          <strong>{project.availability.trim()}</strong>
        </p>
      ) : null}
      {details.length > 0 ? (
        <dl>
          {details.map((entry) => (
          <div key={`${entry.label}-${entry.value}`}>
            <dt>{entry.label}</dt>
            <dd>{entry.value}</dd>
          </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

function CareerPathPage({
  stages,
  continuation,
  hasPartialCoverage,
  onExplore,
}: {
  stages: BasketballCareerPathStage[];
  continuation: boolean;
  hasPartialCoverage: boolean;
  onExplore: (summary: AthletePassportBasketballStats) => void;
}) {
  return (
    <div className={styles.careerPathPage}>
      <p className={styles.pageEyebrow}>
        {continuation ? "Parcours documenté · suite" : "Parcours documenté"}
      </p>
      <div className={styles.careerPathHeading}>
        <h3>Parcours</h3>
        <span>Clubs, équipes et compétitions documentés</span>
      </div>
      {!continuation && hasPartialCoverage ? (
        <p className={styles.careerPathCoverage}>
          Historique documenté, non exhaustif : au moins un périmètre officiel présente une
          couverture partielle ou non recoupée.
        </p>
      ) : null}
      <ol className={styles.careerTimeline}>
        {stages.map((stage) => (
          <li key={stage.key}>
            <div className={styles.careerTimelineMarker} aria-hidden="true" />
            <article>
              <header>
                <span>{stage.seasonLabel}</span>
                <h4>{stage.team}</h4>
              </header>
              <p>{stage.competitions.join(" · ")}</p>
              {stage.hasPartialCoverage ? (
                <small>Couverture incomplète : cette étape ne constitue pas un relevé exhaustif.</small>
              ) : null}
              <div className={styles.careerPathLinks}>
                {stage.summaries.map((summary) => (
                  <button
                    type="button"
                    key={`${summary.season}-${basketballPassportCompetitionKey(summary)}`}
                    onClick={() => onExplore(summary)}
                    aria-label={`Ouvrir le bilan détaillé · ${summary.competition} · ${basketballPassportSeasonLabel(summary.season)}`}
                  >
                    <span>{basketballPassportSeasonLabel(summary.season)}</span>
                    <strong>{summary.competition}</strong>
                    <i aria-hidden="true">→</i>
                  </button>
                ))}
              </div>
            </article>
          </li>
        ))}
      </ol>
    </div>
  );
}

function CareerSeasonPage({
  season,
  summaries,
  continuation,
  onExplore,
}: {
  season: string;
  summaries: AthletePassportBasketballStats[];
  continuation: boolean;
  onExplore: (summary: AthletePassportBasketballStats) => void;
}) {
  return (
    <div className={styles.careerPage}>
      <p className={styles.pageEyebrow}>
        {continuation ? "Parcours documenté · suite" : "Parcours documenté"}
      </p>
      <div className={styles.careerHeading}>
        <h3>Carrière</h3>
        <strong>{basketballPassportSeasonLabel(season)}</strong>
      </div>
      <div className={styles.careerSeason} data-count={summaries.length}>
        {summaries.map((summary) => (
          <section
            className={styles.careerSeasonEntry}
            key={`${summary.season}-${summary.club}-${summary.competition}`}
          >
            <header>
              <h4>{summary.club}</h4>
              <p>{summary.competition}</p>
              <span>
                {summary.coverageLabel}
                {basketballPassportIsCurrentSeason(summary.season)
                  ? " · Saison en cours"
                  : ""}
              </span>
            </header>
            <dl className={styles.careerMetrics}>
              {careerMetrics(summary).map((metric) => (
                <div key={metric.label}>
                  <dt>{metric.label}</dt>
                  <dd>
                    <strong>{metric.total}</strong>
                    {metric.average ? (
                      <span>{metric.averageLabel} {metric.average}</span>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
            <button
              type="button"
              className={styles.careerExploreButton}
              aria-label={[
                "Explorer les performances",
                basketballPassportLeagueShortLabel(
                  summary.officialLeagueId,
                  summary.competition,
                ),
                basketballPassportSeasonLabel(summary.season),
              ].join(" · ")}
              onClick={() => onExplore(summary)}
            >
              Explorer les performances
              <span aria-hidden="true">→</span>
            </button>
          </section>
        ))}
      </div>
    </div>
  );
}

function CareerSeasonGames({
  summary,
  metricKey = "points",
  selectedGameId = null,
}: {
  summary: AthletePassportBasketballStats;
  metricKey?: BasketballPassportPerformanceMetricKey;
  selectedGameId?: string | null;
}) {
  const details = summary.gameDetails ?? null;
  if (details === null) {
    return (
      <section className={styles.careerGames}>
        <header>
          <h5>Matchs de la saison</h5>
        </header>
        <p className={styles.careerGamesEmpty}>
          Le détail officiel des rencontres n’a pas encore été importé pour cette saison.
        </p>
      </section>
    );
  }
  const officialGames = summary.career.games;
  const partial = details.establishedParticipationCount < officialGames;
  const games = basketballPassportDocumentedMetric(summary, metricKey).games;
  return (
    <section className={styles.careerGames}>
      <header>
        <h5>Matchs de la saison</h5>
        <p>
          {details.establishedParticipationCount} participation
          {details.establishedParticipationCount === 1 ? "" : "s"} confirmée
          {details.establishedParticipationCount === 1 ? "" : "s"}
          {" sur "}
          {officialGames} match{officialGames === 1 ? "" : "s"} officiel
          {officialGames === 1 ? "" : "s"}
        </p>
        {details.namedWithoutEstablishedParticipationCount > 0 ? (
          <small>
            {details.namedWithoutEstablishedParticipationCount} feuille
            {details.namedWithoutEstablishedParticipationCount === 1 ? "" : "s"} nominative
            {details.namedWithoutEstablishedParticipationCount === 1 ? "" : "s"} sans preuve
            {" de participation"}
          </small>
        ) : partial ? (
          <small>Couverture individuelle partielle</small>
        ) : null}
      </header>
      {games.length > 0 ? (
        <ol>
          {games.map(({ game, value }) => (
            <li
              key={game.gameId}
              id={basketballPassportGameDomId(game.gameId)}
              data-game-id={game.gameId}
              data-selected={selectedGameId === game.gameId ? "true" : undefined}
              aria-current={selectedGameId === game.gameId ? "true" : undefined}
            >
              <time dateTime={game.date ?? undefined}>
                {basketballPassportGameDateLabel(game.date)}
              </time>
              <span>
                <i aria-hidden="true">
                  {game.side === "home" ? "DOM" : game.side === "away" ? "EXT" : "—"}
                </i>
                {game.opponent}
              </span>
              <strong aria-label={basketballPassportMetricSpokenLabel(value, metricKey)}>
                {basketballPassportGameMetricDisplayLabel(game, metricKey)}
                {value !== null && !isShootingMetric(metricKey) ? (
                  <small>
                    {metricKey === "minutes"
                      ? " min"
                      : metricKey === "points"
                        ? " pts"
                        : ""}
                  </small>
                ) : null}
              </strong>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.careerGamesEmpty}>
          Aucune participation n’est établie par les feuilles importées.
        </p>
      )}
    </section>
  );
}

function DocumentedMetricReference({
  summary,
  metricKey,
}: {
  summary: AthletePassportBasketballStats;
  metricKey: BasketballPassportPerformanceMetricKey;
}) {
  const details = summary.gameDetails;
  if (!details) return null;
  const metric = basketballPassportDocumentedMetric(summary, metricKey);
  const definition = performanceMetricDefinition(metricKey);
  const isShooting = isShootingMetric(metricKey);
  const unitLabel = (value: number): string => {
    if (definition.unit === "%") return "%";
    return `${definition.unit}${value === 1 ? "" : "s"}`;
  };
  return (
    <aside className={styles.documentedScoringHigh}>
      <p>
        {isShooting
          ? `Réussite documentée · ${definition.label}`
          : `Meilleure marque documentée · ${definition.label}`}
      </p>
      {isShooting ? (
        metric.shootingPercentage === null ? (
          <strong>Aucune réussite individuelle disponible</strong>
        ) : (
          <>
            <div
              className={styles.documentedScoringValue}
              aria-label={basketballPassportMetricSpokenLabel(
                metric.shootingPercentage,
                metricKey,
              )}
            >
              <strong>{pointsAverageFormatter.format(metric.shootingPercentage)}</strong>
              <span>%</span>
            </div>
            <span>
              {metric.shootingMade}/{metric.shootingAttempted} réussis/tentés
            </span>
          </>
        )
      ) : metric.bestValue === null ? (
        <strong>Aucune valeur individuelle disponible</strong>
      ) : (
        <>
          <div
            className={styles.documentedScoringValue}
            aria-label={basketballPassportMetricSpokenLabel(metric.bestValue, metricKey)}
          >
            <strong>{basketballPassportMetricNumberLabel(metric.bestValue, metricKey)}</strong>
            <span>{unitLabel(metric.bestValue)}</span>
          </div>
          {metric.bestGames.length > 1 ? (
            <span>{metric.bestGames.length} performances ex æquo</span>
          ) : null}
          <ul>
            {metric.bestGames.map(({ game }) => (
              <li key={game.gameId}>
                <time dateTime={game.date ?? undefined}>
                  {basketballPassportGameDateLabel(game.date)}
                </time>
                <span>{game.opponent}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <small>
        {metric.documentedCount} valeur
        {metric.documentedCount === 1 ? "" : "s"} documentée
        {metric.documentedCount === 1 ? "" : "s"} sur{" "}
        {details.establishedParticipationCount} participation
        {details.establishedParticipationCount === 1 ? "" : "s"} confirmée
        {details.establishedParticipationCount === 1 ? "" : "s"}.
        {" "}{isShooting
          ? "Pourcentage cumulé sur les tirs documentés ; aucun meilleur pourcentage individuel n’est attribué."
          : "Repère documenté, pas un record de carrière complet."}
      </small>
    </aside>
  );
}

function MatchMetricChart({
  summary,
  metricKey,
  selectedGameId,
  onSelectGame,
}: {
  summary: AthletePassportBasketballStats;
  metricKey: BasketballPassportPerformanceMetricKey;
  selectedGameId: string | null;
  onSelectGame: (gameId: string) => void;
}) {
  const details = summary.gameDetails;
  if (!details) return null;
  const metric = basketballPassportDocumentedMetric(summary, metricKey);
  const definition = performanceMetricDefinition(metricKey);
  const maximum = Math.max(0, ...metric.games.flatMap(({ value }) => (
    value === null ? [] : [value]
  )));
  const axisMaximum = maximum > 0 ? maximum : 1;
  return (
    <figure
      className={styles.matchPointsChart}
      aria-label={`${definition.matchLabel} · ${summary.competition} · ${basketballPassportSeasonLabel(summary.season)}`}
    >
      <figcaption>
        <div>
          <span>Saison sélectionnée</span>
          <strong>{definition.matchLabel}</strong>
        </div>
        <p>
          {metric.documentedCount} valeur
          {metric.documentedCount === 1 ? "" : "s"} documentée
          {metric.documentedCount === 1 ? "" : "s"} sur{" "}
          {details.establishedParticipationCount} participation
          {details.establishedParticipationCount === 1 ? "" : "s"} confirmée
          {details.establishedParticipationCount === 1 ? "" : "s"}
        </p>
      </figcaption>
      {metric.games.length > 0 ? (
        <div className={styles.matchPointsViewport}>
          <div
            className={styles.matchPointsPlot}
            style={{ minWidth: `${Math.max(32, metric.games.length * 3.2)}rem` }}
          >
            <div className={styles.matchPointsAxis} aria-hidden="true">
              <span>{basketballPassportMetricAxisLabel(axisMaximum, metricKey)}</span>
              <span>{basketballPassportMetricAxisLabel(axisMaximum / 2, metricKey)}</span>
              <span>0</span>
            </div>
            <div
              className={styles.matchPointsColumns}
              style={{ gridTemplateColumns: `repeat(${metric.games.length}, minmax(2.4rem, 1fr))` }}
            >
              {metric.games.map(({ game, value }) => {
                const selected = game.gameId === selectedGameId;
                const height = value === null || maximum === 0
                  ? "0"
                  : `${value / maximum * 100}%`;
                return (
                  <button
                    type="button"
                    className={styles.matchPointsColumn}
                    key={game.gameId}
                    data-selected={selected ? "true" : undefined}
                    aria-pressed={selected}
                    aria-controls={basketballPassportGameDomId(game.gameId)}
                    aria-label={[
                      basketballPassportGameDateLabel(game.date),
                      game.opponent,
                      basketballPassportMetricSpokenLabel(value, metricKey),
                    ].join(" · ")}
                    onClick={() => onSelectGame(game.gameId)}
                  >
                    <span className={styles.matchPointsDetail}>
                      <strong>{basketballPassportGameMetricDisplayLabel(game, metricKey)}</strong>
                      <small>{basketballPassportGameDateLabel(game.date)}</small>
                      <span>{game.opponent}</span>
                    </span>
                    <span className={styles.matchPointsValue}>
                      {basketballPassportMetricValueLabel(value, metricKey)}
                    </span>
                    <span className={styles.matchPointsTrack}>
                      {value !== null ? (
                        <i
                          className={styles.matchPointsBar}
                          data-zero={value === 0 ? "true" : undefined}
                          style={{ height }}
                        />
                      ) : null}
                    </span>
                    <time dateTime={game.date ?? undefined}>
                      {basketballPassportGameShortDateLabel(game.date)}
                    </time>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <p className={styles.careerGamesEmpty}>
          Aucune participation établie n’est disponible pour ce graphique.
        </p>
      )}
    </figure>
  );
}

function SeasonMatchPerformance({
  summary,
  metricKey,
}: {
  summary: AthletePassportBasketballStats;
  metricKey: BasketballPassportPerformanceMetricKey;
}) {
  const metric = basketballPassportDocumentedMetric(summary, metricKey);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(
    metric.games[0]?.game.gameId ?? null,
  );
  if (summary.gameDetails === null || summary.gameDetails === undefined) {
    return (
      <section className={styles.matchPerformance}>
        <CareerSeasonGames summary={summary} metricKey={metricKey} />
      </section>
    );
  }
  return (
    <section className={styles.matchPerformance}>
      <MatchMetricChart
        summary={summary}
        metricKey={metricKey}
        selectedGameId={selectedGameId}
        onSelectGame={setSelectedGameId}
      />
      <DocumentedMetricReference summary={summary} metricKey={metricKey} />
      <CareerSeasonGames
        summary={summary}
        metricKey={metricKey}
        selectedGameId={selectedGameId}
      />
    </section>
  );
}

function PerformanceExplorer({
  athleteName,
  statistics,
  initialSummary,
  onBack,
  allowExport,
}: {
  athleteName: string;
  statistics: AthletePassportBasketballStats[];
  initialSummary: AthletePassportBasketballStats;
  onBack: () => void;
  allowExport: boolean;
}) {
  const competitionOptions = Array.from(
    statistics.reduce((options, summary) => {
      const key = basketballPassportCompetitionKey(summary);
      if (!options.has(key)) {
        options.set(key, {
          key,
          label: summary.competition,
          shortLabel: basketballPassportLeagueShortLabel(
            summary.officialLeagueId,
            summary.competition,
          ),
        });
      }
      return options;
    }, new Map<string, { key: string; label: string; shortLabel: string }>()),
  ).map(([, option]) => option);
  const initialCompetitionKey = basketballPassportCompetitionKey(initialSummary);
  const [competitionKey, setCompetitionKey] = useState(initialCompetitionKey);
  const [metricKey, setMetricKey] =
    useState<BasketballPassportPerformanceMetricKey>("points");
  const [exportingCharts, setExportingCharts] = useState(false);
  const [chartExportError, setChartExportError] = useState("");
  const competitionStatistics = statistics.filter(
    (summary) => basketballPassportCompetitionKey(summary) === competitionKey,
  );
  const initialSeason = competitionStatistics.some(
    (summary) => summary.season === initialSummary.season,
  )
    ? initialSummary.season
    : competitionStatistics[0]?.season ?? "";
  const [selectedSeason, setSelectedSeason] = useState(initialSeason);
  const selectedSummary = competitionStatistics.find(
    (summary) => summary.season === selectedSeason,
  ) ?? competitionStatistics[0];
  const competition = selectedSummary?.competition ?? "";
  const availableMetricKeys = performanceMetricDefinitions
    .filter((definition) => competitionStatistics.some(
      (summary) => basketballPassportCareerMetric(summary, definition.key).available,
    ))
    .map(({ key }) => key);
  const unavailableMetrics = performanceMetricDefinitions.filter(
    ({ key }) => !availableMetricKeys.includes(key),
  );
  const metricDefinition = performanceMetricDefinition(metricKey);
  const metricPoints = basketballPassportMetricChartData(
    competitionStatistics,
    competitionKey,
    metricKey,
  );
  const availableSeasonCount = metricPoints.filter(({ available }) => available).length;
  const maximum = Math.max(0, ...metricPoints.flatMap((point) => (
    point.average === null ? [] : [point.average]
  )));
  const axisMaximum = maximum > 0 ? maximum : 1;
  const midpoint = axisMaximum / 2;

  const selectCompetition = (nextCompetitionKey: string) => {
    const nextStatistics = statistics.filter(
      (summary) => basketballPassportCompetitionKey(summary) === nextCompetitionKey,
    );
    setCompetitionKey(nextCompetitionKey);
    const nextMetricKeys = performanceMetricDefinitions
      .filter((definition) => nextStatistics.some(
        (summary) => basketballPassportCareerMetric(summary, definition.key).available,
      ))
      .map(({ key }) => key);
    setMetricKey((current) => (
      nextMetricKeys.includes(current) ? current : nextMetricKeys[0] ?? "points"
    ));
    setSelectedSeason(
      nextStatistics.find((summary) => basketballPassportIsCurrentSeason(summary.season))?.season
      ?? nextStatistics[0]?.season
      ?? "",
    );
  };

  if (!selectedSummary || metricPoints.length === 0) return null;
  const exportCharts = async () => {
    setExportingCharts(true);
    setChartExportError("");
    try {
      const exporter = await import(
        "@/lib/athlete-passports/basketball-performance-export"
      );
      const metric = basketballPassportDocumentedMetric(selectedSummary, metricKey);
      await exporter.downloadBasketballPerformanceChartsPng({
        athleteName,
        competition: selectedSummary.competition,
        season: basketballPassportSeasonLabel(selectedSummary.season),
        currentSeason: basketballPassportIsCurrentSeason(selectedSummary.season),
        metric: {
          key: metricKey,
          label: metricDefinition.label,
          chartLabel: metricDefinition.chartLabel,
          matchLabel: metricDefinition.matchLabel,
          unit: metricDefinition.unit,
          supportsBest: metricDefinition.supportsBest,
        },
        coverageLabel: `${availableSeasonCount} saison${
          availableSeasonCount === 1 ? "" : "s"
        } renseignée${availableSeasonCount === 1 ? "" : "s"} sur ${metricPoints.length}`,
        establishedParticipationCount:
          selectedSummary.gameDetails?.establishedParticipationCount ?? null,
        documentedValueCount: metric.documentedCount,
        evolution: metricPoints.map((point) => ({
          ...point,
          season: basketballPassportSeasonLabel(point.season),
          totalLabel: basketballPassportMetricTotalLabel(point.totalLabel, metricKey),
          selected: point.season === selectedSummary.season,
        })),
        matches: metric.games.map(({ game, value }) => ({
          gameId: game.gameId,
          dateLabel: basketballPassportGameDateLabel(game.date),
          shortDateLabel: basketballPassportGameShortDateLabel(game.date),
          opponent: game.opponent,
          value,
          valueLabel: basketballPassportGameMetricDisplayLabel(game, metricKey),
        })),
        exportedAt: new Date(),
      });
    } catch (error) {
      setChartExportError(
        error instanceof Error
          ? error.message
          : "Impossible d’exporter les graphiques.",
      );
    } finally {
      setExportingCharts(false);
    }
  };
  return (
    <section className={styles.performanceExplorer} aria-labelledby="performance-explorer-title">
      <header className={styles.performanceExplorerHeader}>
        <div className={styles.performanceExplorerActions}>
          <button type="button" onClick={onBack}>
            <span aria-hidden="true">←</span>
            Retour à la fiche Carrière
          </button>
          {allowExport ? (
            <button
              type="button"
              data-primary="true"
              disabled={exportingCharts}
              onClick={() => void exportCharts()}
            >
              {exportingCharts
                ? "Création des graphiques…"
                : "Exporter les graphiques en PNG"}
            </button>
          ) : null}
        </div>
        <div>
          <p>Player Passport · Analyse privée</p>
          <h2 id="performance-explorer-title">Explorer les performances</h2>
        </div>
        {chartExportError ? (
          <p className={styles.performanceExportError} role="alert">
            {chartExportError}
          </p>
        ) : null}
      </header>
      <div className={styles.performanceFilters} aria-label="Filtres des performances">
        <label>
          Compétition
          <select
            value={competitionKey}
            onChange={(event) => selectCompetition(event.target.value)}
          >
            {competitionOptions.map((option) => (
              <option value={option.key} key={option.key}>
                {option.shortLabel} · {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Saison
          <select
            value={selectedSummary.season}
            onChange={(event) => setSelectedSeason(event.target.value)}
          >
            {competitionStatistics.map((summary) => (
              <option value={summary.season} key={summary.season}>
                {basketballPassportSeasonLabel(summary.season)}
                {basketballPassportIsCurrentSeason(summary.season) ? " · En cours" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Statistique
          <select
            value={metricKey}
            onChange={(event) => setMetricKey(
              event.target.value as BasketballPassportPerformanceMetricKey,
            )}
          >
            {performanceMetricDefinitions.map((definition) => {
              const available = availableMetricKeys.includes(definition.key);
              return (
                <option
                  value={definition.key}
                  key={definition.key}
                  disabled={!available}
                >
                  {definition.label}{available ? "" : " · Indisponible"}
                </option>
              );
            })}
          </select>
        </label>
        {unavailableMetrics.length > 0 ? (
          <p className={styles.performanceUnavailable}>
            Indisponible pour {basketballPassportLeagueShortLabel(
              selectedSummary.officialLeagueId,
              selectedSummary.competition,
            )} : {unavailableMetrics.map(({ label }) => label).join(", ")}.
          </p>
        ) : null}
      </div>
      <div className={styles.performanceExplorerGrid}>
        <figure
          className={styles.performanceChart}
          aria-label={`Évolution · ${metricDefinition.chartLabel} · ${competition}`}
        >
          <figcaption>
            <div>
              <span>Évolution par saison</span>
              <strong>{metricDefinition.chartLabel}</strong>
            </div>
            <p>
              {competition}
              <br />
              {availableSeasonCount} saison
              {availableSeasonCount === 1 ? "" : "s"} renseignée
              {availableSeasonCount === 1 ? "" : "s"} sur {metricPoints.length}
            </p>
          </figcaption>
          <div className={styles.performanceChartScale}>
            <div className={styles.performanceChartAxis} aria-hidden="true">
              <span>{basketballPassportMetricAxisLabel(axisMaximum, metricKey)}</span>
              <span>{basketballPassportMetricAxisLabel(midpoint, metricKey)}</span>
              <span>0</span>
            </div>
            <div
              className={styles.performanceChartColumns}
              style={{ gridTemplateColumns: `repeat(${metricPoints.length}, minmax(0, 1fr))` }}
            >
              {metricPoints.map((point) => {
                const selected = point.season === selectedSummary.season;
                const height = point.average === null || maximum === 0
                  ? "0"
                  : `${point.average / maximum * 100}%`;
                const detailLabel = [
                  basketballPassportSeasonLabel(point.season),
                  point.averageLabel === null
                    ? `${isShootingMetric(metricKey) ? "réussite" : "moyenne"} indisponible`
                    : `${point.averageLabel} · ${metricDefinition.chartLabel}`,
                  point.totalLabel === null
                    ? "total indisponible"
                    : `total ${basketballPassportMetricTotalLabel(
                      point.totalLabel,
                      metricKey,
                    )}`,
                  `${point.games} ${point.games === 1 ? "match officiel" : "matchs officiels"}`,
                  point.current ? "En cours" : "",
                ].filter(Boolean).join(" · ");
                return (
                  <button
                    type="button"
                    className={styles.performanceChartColumn}
                    key={`${competitionKey}-${point.season}`}
                    data-selected={selected ? "true" : undefined}
                    aria-pressed={selected}
                    aria-label={detailLabel}
                    onClick={() => setSelectedSeason(point.season)}
                  >
                    <span className={styles.performanceChartTooltip}>
                      <strong>{point.averageLabel ?? "—"}</strong>
                      <small>{isShootingMetric(metricKey) ? "Réussite" : "Moyenne"}</small>
                      <span>
                        {basketballPassportMetricTotalLabel(point.totalLabel, metricKey) ?? "—"}
                        {" · "}{point.games} matchs
                      </span>
                    </span>
                    <span className={styles.performanceChartTrack}>
                      {point.average !== null ? (
                        <i
                          className={styles.performanceChartBar}
                          data-zero={point.average === 0 ? "true" : undefined}
                          style={{ height }}
                        />
                      ) : null}
                    </span>
                    <span className={styles.performanceChartSeason}>
                      <strong>{basketballPassportSeasonLabel(point.season)}</strong>
                      {point.current ? <em>En cours</em> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </figure>
        <section className={styles.performanceSelectedSeason}>
          <header>
            <div>
              <p>Saison sélectionnée</p>
              <h3>{basketballPassportSeasonLabel(selectedSummary.season)}</h3>
            </div>
            {basketballPassportIsCurrentSeason(selectedSummary.season) ? (
              <strong>En cours</strong>
            ) : null}
          </header>
          <div className={styles.performanceSeasonSummary}>
            <span>{selectedSummary.club}</span>
            <strong>{selectedSummary.competition}</strong>
            <small>
              {selectedSummary.coverageLabel}
              {" · "}{metricDefinition.label} :{" "}
              {basketballPassportCareerMetric(selectedSummary, metricKey).available
                ? "bilan disponible"
                : "indisponible"}
            </small>
          </div>
        </section>
        <SeasonMatchPerformance
          key={`${competitionKey}-${selectedSummary.season}-${metricKey}`}
          summary={selectedSummary}
          metricKey={metricKey}
        />
      </div>
    </section>
  );
}

function HonoursPage({
  items,
}: {
  items: HonourPageItem[];
}) {
  const periods = Array.from(new Set(items.map(({ honour }) => honour.period)));
  return (
    <div className={styles.honoursPage}>
      <p className={styles.pageEyebrow}>Sélections et distinctions</p>
      <h3>Palmarès</h3>
      <div className={styles.honourGroups}>
        {periods.map((period) => (
          <section key={period} className={styles.honourGroup}>
            <h4>{period}</h4>
            <div className={styles.honourTimeline}>
              {items.filter(({ honour }) => honour.period === period).map((item) => {
                const { honour } = item;
                return (
                  <article
                    key={`${honour.id}-${honour.fact}`}
                    className={styles.honourEntry}
                  >
                    <p className={styles.honourResult}>
                      <span>{honour.competition}</span>
                      <i aria-hidden="true">—</i>
                      <strong>{honour.fact}</strong>
                    </p>
                    <p>
                      {[
                        honour.teamSelection,
                        honour.category,
                        honour.kind === "team_title" ? "" : honourKindLabels[honour.kind],
                      ].filter(Boolean).join(" · ")}
                    </p>
                    {honour.kind === "selection" && honour.selectionParticipation ? (
                      <p className={styles.honourProof}>
                        {honour.selectionParticipation === "participated"
                          ? "Participation effective"
                          : "Convocation"}
                        {honour.confirmedSelectionCount !== null
                          ? ` · ${honour.confirmedSelectionCount} sélection${honour.confirmedSelectionCount === 1 ? "" : "s"} confirmée${honour.confirmedSelectionCount === 1 ? "" : "s"}`
                          : ""}
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function GalleryPage({
  data,
  images,
}: {
  data: AthletePassportData;
  images: AthletePassportData["gallery"];
}) {
  return (
    <div className={styles.galleryPage}>
      <p className={styles.pageEyebrow}>Sélection privée</p>
      <h3>En images</h3>
      <div className={styles.galleryPhotos} data-count={images.length}>
        {images.map((image, index) => (
          <figure key={image.visualId} className={index === 0 ? styles.galleryLead : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt={image.caption || `${data.athleteName} en images`} />
            {image.caption || image.credit ? (
              <figcaption>
                {image.caption ? <span>{image.caption}</span> : null}
                {image.credit ? <small>Crédit · {image.credit}</small> : null}
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
    </div>
  );
}

export function AthletePassportBasketballPreview({
  data,
  statistics,
  crmReference = emptyCrmReference,
  initialSection = "profile",
  initialPage = 0,
  onClose,
  allowExport = true,
}: {
  data: AthletePassportData;
  statistics: AthletePassportBasketballStats[];
  crmReference?: AthletePassportCrmProjectReference;
  initialSection?: BasketballPassportSection;
  initialPage?: number;
  onClose?: () => void;
  allowExport?: boolean;
}) {
  const [requestedSection, setRequestedSection] = useState(initialSection);
  const [pageIndex, setPageIndex] = useState(initialPage);
  const [exporting, setExporting] = useState<"pdf" | "png" | null>(null);
  const [exportError, setExportError] = useState("");
  const [performanceExplorer, setPerformanceExplorer] =
    useState<PerformanceExplorerRequest | null>(null);
  const validatedHonours = data.honours
    .filter((honour) => honour.status === "validated")
    .sort((left, right) => {
      const periodDifference = honourPeriodRank(right) - honourPeriodRank(left);
      if (periodDifference !== 0) return periodDifference;
      return right.period.localeCompare(left.period, "fr");
    });
  const latestStatistics = statistics[0];
  const careerSeasonPages = paginateCareer(statistics);
  const careerPathPages = paginateBasketballCareerPath(buildBasketballCareerPath(statistics));
  const declaredPages = buildDeclaredPassportPages(data);
  const hasPartialCareerCoverage = statistics.some((summary) => (
    summary.sourceCoverage === "partial" || summary.sourceCoverage === "unverified"
  ));
  const currentCompetitions = basketballPassportCurrentCompetitions(statistics)
    .map((competition) => {
      const detailPageIndex = careerSeasonPages.findIndex((page) => page.summaries.some((summary) => (
        summary.officialSeasonId === competition.officialSeasonId
        && summary.officialLeagueId === competition.officialLeagueId
      )));
      return {
        ...competition,
        pageIndex: detailPageIndex,
      };
    })
    .filter((competition) => competition.pageIndex >= 0);
  const selectPerformancePage = (performancePageIndex: number) => {
    setPerformanceExplorer(null);
    setRequestedSection("performance");
    setPageIndex(performancePageIndex);
  };
  const profilePages: ReactNode[] = [
    <ProfileMainPage
      key="profile-main"
      data={data}
      presentation={data.shortPresentation.trim()}
      crmReference={crmReference}
      confirmedTeam={latestStatistics?.club.trim() ?? ""}
      confirmedCompetition={latestStatistics?.competition.trim() ?? ""}
      currentCompetitions={currentCompetitions}
      mainStatistics={latestStatistics?.stats ?? []}
      onSelectCareer={selectPerformancePage}
    />,
    ...(hasVisibleProject(data)
      ? [<ProjectPage key="profile-project" data={data} />]
      : []),
    ...declaredPages.filter((page) => page.kind === "profile").map((page) => (
      <AthletePassportDeclaredPage key={page.id} data={data} page={page} />
    )),
  ];
  const careerPages: ReactNode[] = [
    ...careerPathPages.map((page, index) => (
      <CareerPathPage
        key={`career-path-${index}`}
        stages={page.stages}
        continuation={page.continuation}
        hasPartialCoverage={hasPartialCareerCoverage}
        onExplore={(summary) => setPerformanceExplorer({
          returnPageIndex: index,
          summary,
        })}
      />
    )),
    ...declaredPages.filter((page) => page.kind === "career").map((page) => (
      <AthletePassportDeclaredPage key={page.id} data={data} page={page} />
    )),
  ];
  const performancePages: ReactNode[] = [
    ...careerSeasonPages.map((page, index) => (
      <CareerSeasonPage
        key={`career-${page.season}-${index}`}
        season={page.season}
        summaries={page.summaries}
        continuation={page.continuation}
        onExplore={(summary) => setPerformanceExplorer({
          returnPageIndex: index,
          summary,
        })}
      />
    )),
    ...declaredPages.filter((page) => page.kind === "performance").map((page) => (
      <AthletePassportDeclaredPage key={page.id} data={data} page={page} />
    )),
  ];
  const pagesBySection: Record<BasketballPassportSection, ReactNode[]> = {
    profile: profilePages,
    career: careerPages,
    performance: performancePages,
    honours: paginateHonours(validatedHonours).map((items, index) => (
      <HonoursPage key={`honours-${index}`} items={items} />
    )),
    gallery: chunk(data.gallery, 3).map((images, index) => (
      <GalleryPage key={`gallery-${index}`} data={data} images={images} />
    )).concat(
      declaredPages.filter((page) => page.kind === "media").map((page) => (
        <AthletePassportDeclaredPage key={page.id} data={data} page={page} />
      )),
    ),
  };
  const availableSections = (Object.keys(pagesBySection) as BasketballPassportSection[])
    .filter((section) => pagesBySection[section].length > 0);
  const activeSection = availableSections.includes(requestedSection)
    ? requestedSection
    : "profile";
  const pages = pagesBySection[activeSection];
  const activePageIndex = Math.min(pageIndex, pages.length - 1);
  const careerDestinationAt = (index: number): string | undefined => {
    if (index < 0 || index >= careerPages.length) return undefined;
    return index === 0 ? "Parcours" : "Parcours · suite";
  };
  const previousDestination = activeSection === "career"
    ? careerDestinationAt(activePageIndex - 1)
    : undefined;
  const nextDestination = activeSection === "career"
    ? careerDestinationAt(activePageIndex + 1)
    : undefined;

  const selectSection = (section: BasketballPassportSection) => {
    setPerformanceExplorer(null);
    setRequestedSection(section);
    setPageIndex(0);
  };

  const exportPassport = async (format: "pdf" | "png") => {
    setExporting(format);
    setExportError("");
    try {
      const exporter = await import("@/lib/athlete-passports/basketball-passport-export");
      const input = {
        data,
        statistics,
        crmReference,
        exportedAt: new Date(),
      };
      if (format === "pdf") {
        await exporter.downloadBasketballPassportPdf(input);
      } else {
        await exporter.downloadBasketballPassportPng(input, {
          section: activeSection,
          pageIndex: performanceExplorer?.returnPageIndex ?? activePageIndex,
        });
      }
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : "Impossible de générer l’export du Player Passport.",
      );
    } finally {
      setExporting(null);
    }
  };

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (performanceExplorer) {
        setPageIndex(performanceExplorer.returnPageIndex);
        setPerformanceExplorer(null);
      } else {
        onClose?.();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose, performanceExplorer]);

  return (
    <section
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={`Passport basket de ${data.athleteName}`}
    >
      <div className={styles.viewerToolbar}>
        <div className={styles.viewerActions}>
          <button type="button" onClick={onClose} autoFocus>Fermer le Passport</button>
          {allowExport ? (
            <>
              <button
                type="button"
                onClick={() => void exportPassport("pdf")}
                disabled={exporting !== null}
              >
                {exporting === "pdf" ? "Création du PDF…" : "PDF complet"}
              </button>
              <button
                type="button"
                onClick={() => void exportPassport("png")}
                disabled={exporting !== null}
              >
                {exporting === "png"
                  ? "Création du PNG…"
                  : performanceExplorer
                    ? "PNG de la fiche Carrière"
                    : "PNG de cette fiche"}
              </button>
            </>
          ) : null}
        </div>
        <nav aria-label="Fiches du Player Passport">
          {availableSections.map((section) => (
            <button
              type="button"
              key={section}
              onClick={() => selectSection(section)}
              aria-current={section === activeSection ? "page" : undefined}
            >
              {sectionLabels[section]}
            </button>
          ))}
        </nav>
        {exportError ? <p className={styles.exportError} role="alert">{exportError}</p> : null}
      </div>
      <div className={styles.sheetStage}>
        {performanceExplorer ? (
          <PerformanceExplorer
            key={`${basketballPassportCompetitionKey(performanceExplorer.summary)}-${performanceExplorer.summary.season}`}
            athleteName={data.athleteName}
            statistics={statistics}
            initialSummary={performanceExplorer.summary}
            allowExport={allowExport}
            onBack={() => {
              setPageIndex(performanceExplorer.returnPageIndex);
              setPerformanceExplorer(null);
            }}
          />
        ) : (
          <Sheet
            key={`${activeSection}-${activePageIndex}`}
            section={activeSection}
            pageIndex={activePageIndex}
            pageCount={pages.length}
            onPrevious={() => setPageIndex((current) => Math.max(0, current - 1))}
            onNext={() => setPageIndex((current) => Math.min(pages.length - 1, current + 1))}
            previousDestination={previousDestination}
            nextDestination={nextDestination}
          >
            {pages[activePageIndex]}
          </Sheet>
        )}
      </div>
    </section>
  );
}
