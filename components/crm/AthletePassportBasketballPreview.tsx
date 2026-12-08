"use client";

import { useEffect, useState, type ReactNode } from "react";
import styles from "@/components/crm/AthletePassportBasketballPreview.module.css";
import type {
  AthletePassportBasketballCareerGame,
  AthletePassportBasketballCareerValue,
  AthletePassportBasketballStats,
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportHonour,
  AthletePassportHonourKind,
} from "@/types/athlete-passport";

export type BasketballPassportSection = "profile" | "career" | "honours" | "gallery";

const sectionLabels: Record<BasketballPassportSection, string> = {
  profile: "Profil",
  career: "Carrière",
  honours: "Palmarès",
  gallery: "En images",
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

export type BasketballPassportPointsChartDatum = {
  season: string;
  average: number | null;
  averageLabel: string | null;
  totalLabel: string | null;
  games: number;
  current: boolean;
};

type PerformanceExplorerRequest = {
  returnPageIndex: number;
  summary: AthletePassportBasketballStats;
};

const pointsAverageFormatter = new Intl.NumberFormat("fr-CH", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const gameDateFormatter = new Intl.DateTimeFormat("fr-CH", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  timeZone: "UTC",
});

const readCareerAverage = (value: string | null): number | null => {
  const match = value?.match(/^\d+(?:[.,]\d+)?/);
  if (!match) return null;
  const parsed = Number(match[0].replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};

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

export const basketballPassportPointsChartData = (
  statistics: AthletePassportBasketballStats[],
  competition: string,
  today = new Date(),
): BasketballPassportPointsChartDatum[] => {
  const seasons = new Map<string, BasketballPassportPointsChartDatum>();
  for (const summary of statistics) {
    const matchesCompetition = competition.startsWith("official:")
      ? basketballPassportCompetitionKey(summary) === competition
      : summary.competition === competition;
    if (!matchesCompetition || seasons.has(summary.season)) continue;
    const average = readCareerAverage(summary.career.points?.average ?? null);
    seasons.set(summary.season, {
      season: summary.season,
      average,
      averageLabel: average === null ? null : pointsAverageFormatter.format(average),
      totalLabel: summary.career.points?.total ?? null,
      games: summary.career.games,
      current: basketballPassportIsCurrentSeason(summary.season, today),
    });
  }
  return [...seasons.values()].sort((left, right) => (
    basketballPassportSeasonLabel(left.season)
      .localeCompare(basketballPassportSeasonLabel(right.season), "fr")
  ));
};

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
): CareerMetric | null => value
  ? { label, total: value.total, average: value.average }
  : null;

const careerMetrics = (summary: AthletePassportBasketballStats): CareerMetric[] => [
  { label: "Matchs", total: String(summary.career.games), average: null },
  careerMetric("Minutes", summary.career.minutes),
  careerMetric("Points", summary.career.points),
  careerMetric("Rebonds", summary.career.rebounds),
  careerMetric("Passes", summary.career.assists),
  careerMetric("Interceptions", summary.career.steals),
  careerMetric("Contres", summary.career.blocks),
  careerMetric("Tirs", summary.career.fieldGoals),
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
      const summaryWeight = 5 + Math.ceil(metricCount * 1.1);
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
  onSelectCareer,
}: {
  data: AthletePassportData;
  presentation: string;
  crmReference: AthletePassportCrmProjectReference;
  confirmedTeam: string;
  confirmedCompetition: string;
  currentCompetitions: Array<BasketballPassportCurrentCompetition & { pageIndex: number }>;
  onSelectCareer: (pageIndex: number) => void;
}) {
  const hasMeasurements = data.wingspanCm !== null || data.standingReachCm !== null;
  const availability = data.sportingProject.availability.trim();
  const identityFacts = [
    basketballPassportAgeLabel(crmReference.birthDate),
    basketballPassportHeightLabel(crmReference.heightWeight),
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
          <p>Profil basket</p>
          <h3>{data.athleteName}</h3>
          {identityFacts.length > 0 ? (
            <p className={styles.profileFacts}>{identityFacts.join(" · ")}</p>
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
        {hasMeasurements ? (
          <dl className={styles.profileMeasurements}>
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

const careerPageSummary = (page: CareerPage): AthletePassportBasketballStats =>
  page.summaries[0];

const careerDestinationLabel = (
  current: CareerPage,
  destination: CareerPage,
): string => {
  const currentSummary = careerPageSummary(current);
  const destinationSummary = careerPageSummary(destination);
  const shortLabel = basketballPassportLeagueShortLabel(
    destinationSummary.officialLeagueId,
    destinationSummary.competition,
  );
  if (current.season === destination.season) return shortLabel;
  if (currentSummary.officialLeagueId === destinationSummary.officialLeagueId) {
    return basketballPassportSeasonLabel(destination.season);
  }
  return `${shortLabel} · ${basketballPassportSeasonLabel(destination.season)}`;
};

function ProjectPage({
  data,
}: {
  data: AthletePassportData;
}) {
  const project = data.sportingProject;
  const projectTitle = project.soughtProjects.trim();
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
      <h3>{projectTitle || "Projet sportif"}</h3>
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
                    {metric.average ? <span>Moy. {metric.average}</span> : null}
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
  selectedGameId = null,
}: {
  summary: AthletePassportBasketballStats;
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
  const games = basketballPassportDocumentedScoring(summary).games;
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
          {games.map((game) => (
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
              <strong aria-label={game.points === null ? "Points indisponibles" : undefined}>
                {game.points === null ? "—" : game.points}
                {game.points !== null ? <small> pt{game.points === 1 ? "" : "s"}</small> : null}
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

function DocumentedScoringHigh({
  summary,
}: {
  summary: AthletePassportBasketballStats;
}) {
  const details = summary.gameDetails;
  if (!details) return null;
  const scoring = basketballPassportDocumentedScoring(summary);
  return (
    <aside className={styles.documentedScoringHigh}>
      <p>Meilleure marque documentée</p>
      {scoring.bestPoints === null ? (
        <strong>Aucune marque individuelle disponible</strong>
      ) : (
        <>
          <strong>
            {scoring.bestPoints} point{scoring.bestPoints === 1 ? "" : "s"}
          </strong>
          {scoring.bestGames.length > 1 ? (
            <span>{scoring.bestGames.length} performances ex æquo</span>
          ) : null}
          <ul>
            {scoring.bestGames.map((game) => (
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
        {scoring.documentedCount} marque
        {scoring.documentedCount === 1 ? "" : "s"} documentée
        {scoring.documentedCount === 1 ? "" : "s"} sur{" "}
        {details.establishedParticipationCount} participation
        {details.establishedParticipationCount === 1 ? "" : "s"} confirmée
        {details.establishedParticipationCount === 1 ? "" : "s"}.
        {" "}Repère documenté, pas un record de carrière complet.
      </small>
    </aside>
  );
}

function MatchPointsChart({
  summary,
  selectedGameId,
  onSelectGame,
}: {
  summary: AthletePassportBasketballStats;
  selectedGameId: string | null;
  onSelectGame: (gameId: string) => void;
}) {
  const details = summary.gameDetails;
  if (!details) return null;
  const scoring = basketballPassportDocumentedScoring(summary);
  const maximum = Math.max(0, ...scoring.games.flatMap((game) => (
    game.points === null ? [] : [game.points]
  )));
  const axisMaximum = maximum > 0 ? maximum : 1;
  return (
    <figure
      className={styles.matchPointsChart}
      aria-label={`Points match par match · ${summary.competition} · ${basketballPassportSeasonLabel(summary.season)}`}
    >
      <figcaption>
        <div>
          <span>Saison sélectionnée</span>
          <strong>Points match par match</strong>
        </div>
        <p>
          {scoring.documentedCount} marque
          {scoring.documentedCount === 1 ? "" : "s"} documentée
          {scoring.documentedCount === 1 ? "" : "s"} sur{" "}
          {details.establishedParticipationCount} participation
          {details.establishedParticipationCount === 1 ? "" : "s"} confirmée
          {details.establishedParticipationCount === 1 ? "" : "s"}
        </p>
      </figcaption>
      {scoring.games.length > 0 ? (
        <div className={styles.matchPointsViewport}>
          <div
            className={styles.matchPointsPlot}
            style={{ minWidth: `${Math.max(32, scoring.games.length * 3.2)}rem` }}
          >
            <div className={styles.matchPointsAxis} aria-hidden="true">
              <span>{axisMaximum}</span>
              <span>{pointsAverageFormatter.format(axisMaximum / 2)}</span>
              <span>0</span>
            </div>
            <div
              className={styles.matchPointsColumns}
              style={{ gridTemplateColumns: `repeat(${scoring.games.length}, minmax(2.4rem, 1fr))` }}
            >
              {scoring.games.map((game) => {
                const selected = game.gameId === selectedGameId;
                const height = game.points === null || maximum === 0
                  ? "0"
                  : `${game.points / maximum * 100}%`;
                const pointLabel = game.points === null
                  ? "points indisponibles"
                  : `${game.points} point${game.points === 1 ? "" : "s"}`;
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
                      pointLabel,
                    ].join(" · ")}
                    onClick={() => onSelectGame(game.gameId)}
                  >
                    <span className={styles.matchPointsDetail}>
                      <strong>{game.points === null ? "—" : game.points}</strong>
                      <small>{basketballPassportGameDateLabel(game.date)}</small>
                      <span>{game.opponent}</span>
                    </span>
                    <span className={styles.matchPointsValue}>
                      {game.points === null ? "—" : game.points}
                    </span>
                    <span className={styles.matchPointsTrack}>
                      {game.points !== null ? (
                        <i
                          className={styles.matchPointsBar}
                          data-zero={game.points === 0 ? "true" : undefined}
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
}: {
  summary: AthletePassportBasketballStats;
}) {
  const scoring = basketballPassportDocumentedScoring(summary);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(
    scoring.games[0]?.gameId ?? null,
  );
  if (summary.gameDetails === null || summary.gameDetails === undefined) {
    return (
      <section className={styles.matchPerformance}>
        <CareerSeasonGames summary={summary} />
      </section>
    );
  }
  return (
    <section className={styles.matchPerformance}>
      <MatchPointsChart
        summary={summary}
        selectedGameId={selectedGameId}
        onSelectGame={setSelectedGameId}
      />
      <DocumentedScoringHigh summary={summary} />
      <CareerSeasonGames summary={summary} selectedGameId={selectedGameId} />
    </section>
  );
}

function PerformanceExplorer({
  athleteName,
  statistics,
  initialSummary,
  onBack,
}: {
  athleteName: string;
  statistics: AthletePassportBasketballStats[];
  initialSummary: AthletePassportBasketballStats;
  onBack: () => void;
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
  const points = basketballPassportPointsChartData(competitionStatistics, competitionKey);
  const maximum = Math.max(0, ...points.flatMap((point) => (
    point.average === null ? [] : [point.average]
  )));
  const axisMaximum = maximum > 0 ? maximum : 1;
  const midpoint = axisMaximum / 2;

  const selectCompetition = (nextCompetitionKey: string) => {
    const nextStatistics = statistics.filter(
      (summary) => basketballPassportCompetitionKey(summary) === nextCompetitionKey,
    );
    setCompetitionKey(nextCompetitionKey);
    setSelectedSeason(
      nextStatistics.find((summary) => basketballPassportIsCurrentSeason(summary.season))?.season
      ?? nextStatistics[0]?.season
      ?? "",
    );
  };

  if (!selectedSummary || points.length === 0) return null;
  const exportCharts = async () => {
    setExportingCharts(true);
    setChartExportError("");
    try {
      const exporter = await import(
        "@/lib/athlete-passports/basketball-performance-export"
      );
      const scoring = basketballPassportDocumentedScoring(selectedSummary);
      await exporter.downloadBasketballPerformanceChartsPng({
        athleteName,
        competition: selectedSummary.competition,
        season: basketballPassportSeasonLabel(selectedSummary.season),
        currentSeason: basketballPassportIsCurrentSeason(selectedSummary.season),
        coverageLabel: selectedSummary.coverageLabel,
        establishedParticipationCount:
          selectedSummary.gameDetails?.establishedParticipationCount ?? null,
        documentedScoringCount: scoring.documentedCount,
        evolution: points.map((point) => ({
          ...point,
          season: basketballPassportSeasonLabel(point.season),
          selected: point.season === selectedSummary.season,
        })),
        matches: scoring.games.map((game) => ({
          gameId: game.gameId,
          dateLabel: basketballPassportGameDateLabel(game.date),
          shortDateLabel: basketballPassportGameShortDateLabel(game.date),
          opponent: game.opponent,
          points: game.points,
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
      </div>
      <div className={styles.performanceExplorerGrid}>
        <figure
          className={styles.performanceChart}
          aria-label={`Évolution des points par match · ${competition}`}
        >
          <figcaption>
            <div>
              <span>Évolution par saison</span>
              <strong>Points par match</strong>
            </div>
            <p>{competition}</p>
          </figcaption>
          <div className={styles.performanceChartScale}>
            <div className={styles.performanceChartAxis} aria-hidden="true">
              <span>{pointsAverageFormatter.format(axisMaximum)}</span>
              <span>{pointsAverageFormatter.format(midpoint)}</span>
              <span>0</span>
            </div>
            <div
              className={styles.performanceChartColumns}
              style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
            >
              {points.map((point) => {
                const selected = point.season === selectedSummary.season;
                const height = point.average === null || maximum === 0
                  ? "0"
                  : `${point.average / maximum * 100}%`;
                const detailLabel = [
                  basketballPassportSeasonLabel(point.season),
                  point.averageLabel === null
                    ? "moyenne indisponible"
                    : `${point.averageLabel} points par match`,
                  point.totalLabel === null ? "total indisponible" : `${point.totalLabel} points`,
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
                      <small>Moyenne</small>
                      <span>{point.totalLabel ?? "—"} pts · {point.games} matchs</span>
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
            <small>{selectedSummary.coverageLabel}</small>
          </div>
        </section>
        <SeasonMatchPerformance
          key={`${competitionKey}-${selectedSummary.season}`}
          summary={selectedSummary}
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
}: {
  data: AthletePassportData;
  statistics: AthletePassportBasketballStats[];
  crmReference?: AthletePassportCrmProjectReference;
  initialSection?: BasketballPassportSection;
  initialPage?: number;
  onClose?: () => void;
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
  const careerPages = paginateCareer(statistics);
  const currentCompetitions = basketballPassportCurrentCompetitions(statistics)
    .map((competition) => ({
      ...competition,
      pageIndex: careerPages.findIndex((page) => page.summaries.some((summary) => (
        summary.officialSeasonId === competition.officialSeasonId
        && summary.officialLeagueId === competition.officialLeagueId
      ))),
    }))
    .filter((competition) => competition.pageIndex >= 0);
  const selectCareerPage = (careerPageIndex: number) => {
    setPerformanceExplorer(null);
    setRequestedSection("career");
    setPageIndex(careerPageIndex);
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
      onSelectCareer={selectCareerPage}
    />,
    ...(hasVisibleProject(data)
      ? [<ProjectPage key="profile-project" data={data} />]
      : []),
  ];
  const pagesBySection: Record<BasketballPassportSection, ReactNode[]> = {
    profile: profilePages,
    career: careerPages.map((page, index) => (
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
    honours: paginateHonours(validatedHonours).map((items, index) => (
      <HonoursPage key={`honours-${index}`} items={items} />
    )),
    gallery: chunk(data.gallery, 3).map((images, index) => (
      <GalleryPage key={`gallery-${index}`} data={data} images={images} />
    )),
  };
  const availableSections = (Object.keys(pagesBySection) as BasketballPassportSection[])
    .filter((section) => pagesBySection[section].length > 0);
  const activeSection = availableSections.includes(requestedSection)
    ? requestedSection
    : "profile";
  const pages = pagesBySection[activeSection];
  const activePageIndex = Math.min(pageIndex, pages.length - 1);
  const activeCareerPage = activeSection === "career"
    ? careerPages[activePageIndex]
    : null;
  const previousDestination = activeCareerPage && activePageIndex > 0
    ? careerDestinationLabel(activeCareerPage, careerPages[activePageIndex - 1])
    : undefined;
  const nextDestination = activeCareerPage && activePageIndex < careerPages.length - 1
    ? careerDestinationLabel(activeCareerPage, careerPages[activePageIndex + 1])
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
