"use client";

/* eslint-disable @next/next/no-img-element */

import { useMemo, useState } from "react";
import {
  AthletePassportDeclaredPage,
  buildDeclaredPassportPages,
} from "@/components/crm/AthletePassportDeclaredPage";
import { AthletePassportPhotoGallery } from "@/components/crm/AthletePassportPhotoGallery";
import { nationalityFlagSvg } from "@/lib/athlete-passports/nationalities";
import {
  badmintonPassportProjectItems,
  buildBadmintonPassportPages,
  downloadBadmintonPassportPdf,
  downloadBadmintonPassportPng,
  type BadmintonPassportExportInput,
  type BadmintonPassportPage,
} from "@/lib/athlete-passports/badminton-passport-export";
import type {
  AthletePassportBadmintonData,
  AthletePassportData,
  AthletePassportBadmintonDiscipline,
  AthletePassportBadmintonMatch,
  AthletePassportBadmintonTournament,
  AthletePassportCrmProjectReference,
} from "@/types/athlete-passport";
import {
  badmintonPerformanceMatches,
  bestDocumentedBadmintonRank,
  filterBadmintonPerformanceMatches,
  filterBadmintonRankings,
  latestBadmintonRankings,
  summarizeBadmintonPerformance,
  type BadmintonPerformanceFilters,
} from "@/lib/athlete-passports/badminton-performance";
import styles from "./AthletePassportBadmintonPreview.module.css";

const disciplineLabels: Record<AthletePassportBadmintonDiscipline, string> = {
  simple: "Simple",
  double: "Double",
  mixte: "Mixte",
};

const initials = (name: string): string => name
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0]?.toUpperCase() ?? "")
  .join("");

const tournamentPeriod = (tournament: AthletePassportBadmintonTournament): string => {
  const from = tournament.eventDateFrom ?? "Date non renseignée";
  if (!tournament.eventDateTo || tournament.eventDateTo === tournament.eventDateFrom) return from;
  return `${from} – ${tournament.eventDateTo}`;
};

const statusLabel = (match: AthletePassportBadmintonMatch): string => {
  if (match.verificationStatus === "verified") return "Vérifié";
  if (match.verificationStatus === "disputed") return "Contesté";
  return "À vérifier";
};

function PageHeading({
  eyebrow,
  title,
  continuation = false,
}: {
  eyebrow: string;
  title: string;
  continuation?: boolean;
}) {
  return (
    <>
      <p className={styles.pageEyebrow}>{eyebrow}</p>
      <h3>{title}{continuation ? " · suite" : ""}</h3>
    </>
  );
}

function ProfilePage({ input }: { input: BadmintonPassportExportInput }) {
  const { data, crmReference } = input;
  const nationalities = (data.nationalities ?? []).length
    ? data.nationalities ?? []
    : crmReference.nationalities ?? [];
  const hasSummary = Boolean(data.shortPresentation.trim());
  const rankingFamilies = [
    {
      family: "national" as const,
      label: "National",
      rankings: latestBadmintonRankings(input.badmintonData.rankings, "national"),
    },
    {
      family: "junior" as const,
      label: "Junior Series",
      rankings: latestBadmintonRankings(input.badmintonData.rankings, "junior"),
    },
  ].filter((entry) => entry.rankings.length > 0);
  return (
    <section className={styles.profilePage} data-summary={hasSummary ? "true" : "false"}>
      <div className={styles.profilePortrait}>
        {data.portraitUrl ? (
          <img src={data.portraitUrl} alt={`Portrait de ${data.athleteName}`} />
        ) : (
          <div className={styles.portraitFallback}>{initials(data.athleteName)}</div>
        )}
        <div className={styles.profileIdentity}>
          <p>Profil badminton</p>
          <h3>{data.athleteName}</h3>
          {nationalities.length > 0 && (
            <ul className={styles.profileNationalities} aria-label="Nationalités confirmées">
              {nationalities.map((nationality) => {
                const svg = nationalityFlagSvg(nationality.countryCode);
                return (
                  <li key={`${nationality.countryCode ?? "country"}-${nationality.countryName}`}>
                    {svg && (
                      <span
                        className={styles.nationalityFlag}
                        aria-hidden="true"
                        dangerouslySetInnerHTML={{ __html: svg }}
                      />
                    )}
                    <span>{nationality.countryName}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <ul className={styles.profileFacts}>
            {data.positionDiscipline.trim() && data.positionDiscipline !== "-" && (
              <li>{data.positionDiscipline}</li>
            )}
            {data.clubTeam.trim() && <li>{data.clubTeam}</li>}
          </ul>
        </div>
        {rankingFamilies.length > 0 && (
          <div className={styles.profileRankings}>
            {rankingFamilies.map((entry) => (
              <section key={entry.family}>
                <p>{entry.label}</p>
                <ul>
                  {entry.rankings.map((ranking) => (
                    <li key={ranking.id}>
                      <span>{disciplineLabels[ranking.discipline]}</span>
                      <strong>{ranking.rank === null ? "—" : `#${ranking.rank}`}</strong>
                      <small>S{ranking.week}/{ranking.year}</small>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      {hasSummary && (
        <div className={styles.profileSummary}>
          <p>{data.shortPresentation}</p>
        </div>
      )}
    </section>
  );
}

function InterclubsPage({
  page,
}: {
  page: Extract<BadmintonPassportPage, { kind: "interclubs" }>;
}) {
  return (
    <section className={styles.contentPage}>
      <PageHeading eyebrow="Carrière" title="Clubs & interclubs" continuation={page.continuation > 0} />
      <ol className={styles.timeline}>
        {page.seasons.map((season) => {
          const completed = season.matches.filter((match) =>
            match.outcome === "victory" || match.outcome === "defeat");
          const victories = completed.filter((match) => match.outcome === "victory").length;
          return (
            <li key={season.id}>
              <span className={styles.timelineMarker} aria-hidden="true" />
              <article>
                <span>{season.season} · {season.division}</span>
                <h4>{season.club}</h4>
                <p>{season.team}</p>
                <p>
                  {season.matches.length} match(s) documenté(s)
                  {completed.length > 0 ? ` · ${victories} V · ${completed.length - victories} D` : ""}
                </p>
                <small>
                  Couverture {season.provenance.coverage === "complete" ? "complète" : "partielle"}
                </small>
              </article>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function DocumentedHonoursPage({
  page,
}: {
  page: Extract<BadmintonPassportPage, { kind: "documented-honours" }>;
}) {
  return (
    <section className={styles.contentPage}>
      <PageHeading
        eyebrow="Preuves officielles"
        title="Palmarès documenté"
        continuation={page.continuation > 0}
      />
      <ul className={styles.honoursList}>
        {page.honours.map((honour) => (
          <li key={honour.id}>
            <span>{honour.year}</span>
            <strong>
              {honour.kind === "winner" ? "Victoire" : "Finale"} · {honour.tournament}
              <small>{honour.event}</small>
            </strong>
            <small>Documenté</small>
          </li>
        ))}
      </ul>
      <p className={styles.coverageNote}>
        Seuls les statuts explicitement documentés par la source sont affichés.
      </p>
    </section>
  );
}

type ExplorerMetric =
  | "rank"
  | "points"
  | "matches"
  | "victories"
  | "defeats"
  | "winRate"
  | "setsWon"
  | "setsLost";

const explorerMetricLabels: Record<ExplorerMetric, string> = {
  rank: "Rang",
  points: "Points",
  matches: "Matchs",
  victories: "Victoires",
  defeats: "Défaites",
  winRate: "Taux de victoire",
  setsWon: "Sets gagnés",
  setsLost: "Sets perdus",
};

const rankingOrdinal = (year: number, week: number): number => year * 53 + week;

function RankingChart({
  rankings,
  metric,
}: {
  rankings: ReturnType<typeof filterBadmintonRankings>;
  metric: "rank" | "points";
}) {
  const ordered = [...rankings]
    .filter((ranking) => ranking[metric] !== null)
    .sort((left, right) =>
      rankingOrdinal(left.year, left.week) - rankingOrdinal(right.year, right.week));
  if (ordered.length === 0) {
    return <p className={styles.performanceEmpty}>Aucune valeur documentée pour ce filtre.</p>;
  }
  const values = ordered.map((ranking) => Number(ranking[metric]));
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const range = Math.max(1, maximum - minimum);
  const points = ordered.map((ranking, index) => {
    const value = Number(ranking[metric]);
    return {
      ranking,
      value,
      x: ordered.length === 1 ? 50 : 6 + index * (88 / (ordered.length - 1)),
      y: metric === "rank"
        ? 8 + ((value - minimum) / range) * 70
        : 78 - ((value - minimum) / range) * 70,
    };
  });
  return (
    <div className={styles.rankingChart}>
      <svg viewBox="0 0 100 90" role="img" aria-label={`Évolution du ${explorerMetricLabels[metric].toLowerCase()}`}>
        {[20, 40, 60, 80].map((line) => (
          <line key={line} x1="4" x2="96" y1={line} y2={line} className={styles.chartGridLine} />
        ))}
        {points.slice(1).map((point, index) => {
          const previous = points[index];
          const gap = rankingOrdinal(point.ranking.year, point.ranking.week)
            - rankingOrdinal(previous.ranking.year, previous.ranking.week);
          if (gap > 12) return null;
          return (
            <line
              key={`${previous.ranking.id}-${point.ranking.id}`}
              x1={previous.x}
              y1={previous.y}
              x2={point.x}
              y2={point.y}
              className={styles.chartSeriesLine}
            />
          );
        })}
        {points.map((point) => (
          <circle key={point.ranking.id} cx={point.x} cy={point.y} r="2.2">
            <title>
              {disciplineLabels[point.ranking.discipline]} · S{point.ranking.week}/{point.ranking.year}
              {" · "}{point.value}
            </title>
          </circle>
        ))}
      </svg>
      <ol>
        {points.map((point) => (
          <li key={point.ranking.id}>
            <span>S{point.ranking.week}/{point.ranking.year}</span>
            <strong>{metric === "rank" ? `#${point.value}` : point.value.toLocaleString("fr-CH")}</strong>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ExplorerPage({ input }: { input: BadmintonPassportExportInput }) {
  const allMatches = useMemo(
    () => badmintonPerformanceMatches(input.tournaments, input.badmintonData),
    [input.badmintonData, input.tournaments],
  );
  const seasons = useMemo(
    () => [...new Set([
      ...allMatches.map((match) => match.season),
      ...input.badmintonData.rankings.map((ranking) => String(ranking.year)),
    ])].sort((left, right) => right.localeCompare(left, "fr")),
    [allMatches, input.badmintonData.rankings],
  );
  const [filters, setFilters] = useState<BadmintonPerformanceFilters>({
    season: "all",
    period: "all",
    discipline: "all",
    context: "all",
    rankingFamily: "national",
  });
  const [metric, setMetric] = useState<ExplorerMetric>("rank");
  const matches = filterBadmintonPerformanceMatches(allMatches, filters);
  const rankings = filterBadmintonRankings(input.badmintonData.rankings, filters);
  const summary = summarizeBadmintonPerformance(matches);
  const best = bestDocumentedBadmintonRank(rankings);
  const matchMetricValue: Record<Exclude<ExplorerMetric, "rank" | "points">, string> = {
    matches: String(summary.matches),
    victories: String(summary.victories),
    defeats: String(summary.defeats),
    winRate: summary.winRate === null ? "—" : `${Math.round(summary.winRate * 100)} %`,
    setsWon: summary.setsWon === null ? "—" : String(summary.setsWon),
    setsLost: summary.setsLost === null ? "—" : String(summary.setsLost),
  };
  const updateFilter = <K extends keyof BadmintonPerformanceFilters>(
    key: K,
    value: BadmintonPerformanceFilters[K],
  ) => setFilters((current) => ({ ...current, [key]: value }));

  return (
    <section className={`${styles.contentPage} ${styles.performanceExplorer}`}>
      <PageHeading eyebrow="Performance" title="Explorateur badminton" />
      <div className={styles.performanceFilters}>
        <label>
          Saison
          <select value={filters.season} onChange={(event) => updateFilter("season", event.target.value)}>
            <option value="all">Toutes</option>
            {seasons.map((season) => <option key={season} value={season}>{season}</option>)}
          </select>
        </label>
        <label>
          Période
          <select
            value={filters.period}
            onChange={(event) => updateFilter("period", event.target.value as BadmintonPerformanceFilters["period"])}
          >
            <option value="all">Tout l’historique</option>
            <option value="12m">12 mois</option>
            <option value="24m">24 mois</option>
          </select>
        </label>
        <label>
          Discipline
          <select
            value={filters.discipline}
            onChange={(event) => updateFilter("discipline", event.target.value as BadmintonPerformanceFilters["discipline"])}
          >
            <option value="all">Toutes</option>
            <option value="simple">Simple</option>
            <option value="double">Double</option>
            <option value="mixte">Mixte</option>
          </select>
        </label>
        <label>
          Contexte
          <select
            value={filters.context}
            onChange={(event) => updateFilter("context", event.target.value as BadmintonPerformanceFilters["context"])}
          >
            <option value="all">Tournois + interclubs</option>
            <option value="tournament">Tournois</option>
            <option value="interclub">Interclubs</option>
          </select>
        </label>
        <label>
          Classement
          <select
            value={filters.rankingFamily}
            onChange={(event) => updateFilter("rankingFamily", event.target.value as BadmintonPerformanceFilters["rankingFamily"])}
          >
            <option value="national">National</option>
            <option value="junior">Junior Series</option>
          </select>
        </label>
      </div>
      <div className={styles.metricTabs} role="group" aria-label="Métrique affichée">
        {(Object.keys(explorerMetricLabels) as ExplorerMetric[]).map((key) => (
          <button key={key} type="button" data-active={metric === key} onClick={() => setMetric(key)}>
            {explorerMetricLabels[key]}
          </button>
        ))}
      </div>
      <div className={styles.performanceGrid}>
        <figure className={styles.performanceChart}>
          <figcaption>
            <div>
              <span>{explorerMetricLabels[metric]}</span>
              <strong>
                {metric === "rank" || metric === "points"
                  ? `${rankings.length} observation(s)`
                  : matchMetricValue[metric]}
              </strong>
            </div>
            {best ? <p>Meilleur rang documenté : #{best.rank}</p> : null}
          </figcaption>
          {metric === "rank" || metric === "points" ? (
            <RankingChart rankings={rankings} metric={metric} />
          ) : (
            <div className={styles.metricValue}>
              <strong>{matchMetricValue[metric]}</strong>
              <span>{matches.length} rencontre(s) dans le périmètre</span>
            </div>
          )}
        </figure>
        <aside className={styles.performanceSummary}>
          <header>
            <p>Bilan documenté</p>
            <h4>{summary.matches} matchs</h4>
          </header>
          <dl>
            <div><dt>Victoires</dt><dd>{summary.victories}</dd></div>
            <div><dt>Défaites</dt><dd>{summary.defeats}</dd></div>
            <div><dt>Taux</dt><dd>{summary.winRate === null ? "—" : `${Math.round(summary.winRate * 100)} %`}</dd></div>
            <div><dt>Sets</dt><dd>{summary.setsWon === null ? "—" : `${summary.setsWon}–${summary.setsLost}`}</dd></div>
          </dl>
        </aside>
      </div>
      <div className={styles.performanceRelations}>
        {[
          { title: "Partenaires", values: summary.partnerPerformance },
          { title: "Adversaires", values: summary.opponentPerformance },
        ].map((group) => (
          <section key={group.title}>
            <h4>{group.title}</h4>
            {group.values.length === 0 ? <p>Donnée non disponible.</p> : (
              <ol>
                {group.values.map((value) => (
                  <li key={value.label}>
                    <span>{value.label}</span>
                    <strong>{Math.round(value.winRate * 100)} %</strong>
                    <small>{value.victories}/{value.matches} victoire(s)</small>
                  </li>
                ))}
              </ol>
            )}
          </section>
        ))}
      </div>
      <p className={styles.coverageNote}>
        Les ruptures historiques ne sont pas interpolées. Les valeurs manquantes et couvertures partielles restent visibles.
      </p>
    </section>
  );
}

function ProjectPage({ input }: { input: BadmintonPassportExportInput }) {
  const items = badmintonPassportProjectItems(input);
  return (
    <section className={styles.contentPage}>
      <PageHeading eyebrow="Projet" title="Projet sportif" />
      <dl className={styles.projectGrid}>
        {items.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function PathPage({
  input,
  page,
}: {
  input: BadmintonPassportExportInput;
  page: Extract<BadmintonPassportPage, { kind: "path" }>;
}) {
  return (
    <section className={styles.contentPage}>
      <PageHeading eyebrow="Carrière" title="Parcours" continuation={page.continuation > 0} />
      <ol className={styles.timeline}>
        {page.continuation === 0 && input.data.clubTeam.trim() && (
          <li>
            <span className={styles.timelineMarker} aria-hidden="true" />
            <article>
              <span>Club / équipe</span>
              <h4>{input.data.clubTeam}</h4>
            </article>
          </li>
        )}
        {page.tournaments.map((tournament) => (
          <li key={tournament.id}>
            <span className={styles.timelineMarker} aria-hidden="true" />
            <article>
              <span>{tournamentPeriod(tournament)}</span>
              <h4>{tournament.title}</h4>
              <p>{tournament.disciplines.map((group) => disciplineLabels[group.discipline]).join(" · ")}</p>
            </article>
          </li>
        ))}
      </ol>
      {page.tournaments.length > 0 && (
        <p className={styles.coverageNote}>
          Parcours documenté par les matchs collectés ; le parcours complet des tournois n’est pas attesté.
        </p>
      )}
    </section>
  );
}

function HonoursPage({
  page,
}: {
  page: Extract<BadmintonPassportPage, { kind: "honours" }>;
}) {
  return (
    <section className={styles.contentPage}>
      <PageHeading eyebrow="Repères" title="Palmarès" continuation={page.continuation > 0} />
      <ul className={styles.honoursList}>
        {page.honours.map((honour, index) => (
          <li key={`${honour.period}-${honour.fact}-${index}`}>
            <span>{honour.period}</span>
            <strong>{honour.fact}</strong>
            <small>{honour.status === "validated" ? "Vérifié" : "Brouillon"}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GalleryPage({
  page,
  athleteName,
}: {
  page: Extract<BadmintonPassportPage, { kind: "gallery" }>;
  athleteName: string;
}) {
  return (
    <section className={styles.contentPage}>
      <PageHeading eyebrow="Images" title="Galerie" continuation={page.continuation > 0} />
      <AthletePassportPhotoGallery
        athleteName={athleteName}
        photos={page.gallery.map((item, index) => ({
          id: `${item.url}-${index}`,
          url: item.url,
          caption: item.caption,
        }))}
      />
    </section>
  );
}

function CareerPage({
  page,
}: {
  page: Extract<BadmintonPassportPage, { kind: "career" }>;
}) {
  return (
    <section className={styles.contentPage}>
      <PageHeading eyebrow="Carrière" title={page.tournament.title} continuation={page.continuation > 0} />
      <div className={styles.careerMeta}>
        <span>{disciplineLabels[page.discipline]}</span>
        <strong>{tournamentPeriod(page.tournament)}</strong>
      </div>
      <div className={styles.matchTableWrap}>
        <table className={styles.matchTable}>
          <thead>
            <tr>
              <th>Résultat</th>
              <th>Rencontre</th>
              <th>Tour</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            {page.matches.map((match) => (
              <tr key={match.id}>
                <td>
                  <strong data-outcome={match.outcome}>{match.outcomeLabel}</strong>
                  <small>{statusLabel(match)}</small>
                </td>
                <td>
                  <strong>{match.opponents}</strong>
                  {match.partner && <small>avec {match.partner}</small>}
                </td>
                <td>
                  <strong>{match.round || match.tableau}</strong>
                  {match.eventDate && <small>{match.eventDate}</small>}
                </td>
                <td>
                  <strong>{match.athleteScore}</strong>
                  {match.explicitRanking !== null && <small>Classement publié : {match.explicitRanking}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.coverageNote}>{page.tournament.coverageNote}</p>
    </section>
  );
}

function SheetContent({
  input,
  page,
}: {
  input: BadmintonPassportExportInput;
  page: BadmintonPassportPage;
}) {
  if (page.kind === "profile") return <ProfilePage input={input} />;
  if (page.kind === "project") return <ProjectPage input={input} />;
  if (page.kind === "path") return <PathPage input={input} page={page} />;
  if (page.kind === "interclubs") return <InterclubsPage page={page} />;
  if (page.kind === "honours") return <HonoursPage page={page} />;
  if (page.kind === "documented-honours") return <DocumentedHonoursPage page={page} />;
  if (page.kind === "explorer") return <ExplorerPage input={input} />;
  if (page.kind === "gallery") return <GalleryPage page={page} athleteName={input.data.athleteName} />;
  if (page.kind === "declared") {
    const declaredPage = buildDeclaredPassportPages(input.data)
      .find((candidate) => candidate.id === page.id);
    return declaredPage
      ? <AthletePassportDeclaredPage data={input.data} page={declaredPage} />
      : null;
  }
  return <CareerPage page={page} />;
}

export function AthletePassportBadmintonPreview({
  data,
  tournaments,
  badmintonData,
  crmReference,
  onClose = () => undefined,
  allowExport = true,
}: {
  data: AthletePassportData;
  tournaments: AthletePassportBadmintonTournament[];
  badmintonData: AthletePassportBadmintonData;
  crmReference: AthletePassportCrmProjectReference;
  onClose?: () => void;
  allowExport?: boolean;
}) {
  const input = useMemo<BadmintonPassportExportInput>(
    () => ({ data, tournaments, badmintonData, crmReference }),
    [badmintonData, crmReference, data, tournaments],
  );
  const pages = useMemo(() => buildBadmintonPassportPages(input), [input]);
  const [pageIndex, setPageIndex] = useState(0);
  const [exporting, setExporting] = useState<"pdf" | "png" | null>(null);

  const activePageIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const page = pages[activePageIndex];
  const sectionEntries = pages.reduce<Array<{ kind: BadmintonPassportPage["kind"]; index: number; title: string }>>(
    (entries, candidate, index) => {
      if (!entries.some((entry) => entry.kind === candidate.kind)) {
        entries.push({ kind: candidate.kind, index, title: candidate.title });
      }
      return entries;
    },
    [],
  );

  const runExport = async (kind: "pdf" | "png") => {
    setExporting(kind);
    try {
      if (kind === "pdf") await downloadBadmintonPassportPdf(input);
      else await downloadBadmintonPassportPng(input, activePageIndex);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={`Passport badminton de ${data.athleteName}`}
    >
      <div className={styles.toolbar}>
        <div className={styles.toolbarActions}>
          <button type="button" onClick={onClose}>Fermer</button>
          {allowExport ? (
            <>
              <button type="button" disabled={exporting !== null} onClick={() => void runExport("pdf")}>
                {exporting === "pdf" ? "Préparation…" : "PDF"}
              </button>
              <button type="button" disabled={exporting !== null} onClick={() => void runExport("png")}>
                {exporting === "png" ? "Préparation…" : "PNG"}
              </button>
            </>
          ) : null}
        </div>
        <nav className={styles.sectionNav} aria-label="Sections du Passport">
          {sectionEntries.map((entry) => (
            <button
              key={entry.kind}
              type="button"
              data-active={page.kind === entry.kind ? "true" : "false"}
              onClick={() => setPageIndex(entry.index)}
            >
              {entry.title}
            </button>
          ))}
        </nav>
      </div>
      <div className={styles.sheet}>
        <header className={styles.sheetHeader}>
          <span>KLIQUE · Player Passport</span>
          <span>Privé</span>
        </header>
        <main className={styles.sheetBody} key={page.id}>
          <SheetContent input={input} page={page} />
        </main>
        <footer className={styles.sheetFooter}>
          <button
            type="button"
            disabled={activePageIndex === 0}
            onClick={() => setPageIndex(Math.max(0, activePageIndex - 1))}
            aria-label="Fiche précédente"
          >
            ←
          </button>
          <span>{activePageIndex + 1} / {pages.length}</span>
          <button
            type="button"
            disabled={activePageIndex === pages.length - 1}
            onClick={() => setPageIndex(Math.min(pages.length - 1, activePageIndex + 1))}
            aria-label="Fiche suivante"
          >
            →
          </button>
        </footer>
      </div>
    </div>
  );
}

export default AthletePassportBadmintonPreview;
