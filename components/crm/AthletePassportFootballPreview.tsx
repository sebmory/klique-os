"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import base from "@/components/crm/AthletePassportBasketballPreview.module.css";
import {
  AthletePassportDeclaredPage,
  buildDeclaredPassportPages,
} from "@/components/crm/AthletePassportDeclaredPage";
import styles from "@/components/crm/AthletePassportFootballPreview.module.css";
import { nationalityFlagSvg } from "@/lib/athlete-passports/nationalities";
import {
  availableFootballMetrics,
  buildFootballMatchSeries,
  buildFootballSeasonSeries,
  type FootballMetric,
} from "@/lib/athlete-passports/football-performance";
import {
  buildFootballExportPages,
  downloadFootballChartPng,
  downloadFootballPassportPdf,
  downloadFootballPassportPng,
  type FootballExportPage,
} from "@/lib/athlete-passports/football-passport-export";
import type {
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportFootballData,
  AthletePassportFootballMatch,
  AthletePassportFootballPosition,
  AthletePassportFootballSeason,
} from "@/types/athlete-passport";

type Section = "profile" | "career" | "explorer" | "honours" | "media";
type PassportPage = {
  id: string;
  section: Exclude<Section, "explorer">;
  body: ReactNode;
  exportPage: FootballExportPage;
};

const sectionLabels: Record<Section, string> = {
  profile: "Profil",
  career: "Carrière",
  explorer: "Performances",
  honours: "Palmarès",
  media: "Médias",
};

const positionLabels: Record<AthletePassportFootballPosition, string> = {
  goalkeeper: "Gardien",
  right_back: "Latéral droit",
  centre_back: "Défenseur central",
  left_back: "Latéral gauche",
  defensive_midfielder: "Milieu défensif",
  central_midfielder: "Milieu central",
  attacking_midfielder: "Milieu offensif",
  right_winger: "Ailier droit",
  left_winger: "Ailier gauche",
  second_striker: "Second attaquant",
  striker: "Avant-centre",
};

const positionCoordinates: Record<AthletePassportFootballPosition, [number, number]> = {
  goalkeeper: [50, 90],
  right_back: [83, 73],
  centre_back: [50, 73],
  left_back: [17, 73],
  defensive_midfielder: [50, 58],
  central_midfielder: [38, 45],
  attacking_midfielder: [55, 34],
  right_winger: [83, 22],
  left_winger: [17, 22],
  second_striker: [40, 14],
  striker: [58, 8],
};

const metricLabels: Record<FootballMetric, string> = {
  appearances: "Apparitions",
  starts: "Titularisations",
  minutes: "Minutes",
  goals: "Buts",
  assists: "Passes décisives",
  yellowCards: "Cartons jaunes",
  redCards: "Cartons rouges",
  goalsPer90: "Buts / 90 min",
  goalsConceded: "Buts encaissés",
  cleanSheets: "Clean sheets",
  saves: "Arrêts",
  penaltiesSaved: "Penaltys arrêtés",
};

const presenceLabels: Record<AthletePassportFootballMatch["presenceStatus"], string> = {
  roster_only: "Effectif seulement",
  match_sheet: "Feuille de match",
  unused_substitute: "Remplaçant non utilisé",
  starter: "Titulaire",
  substitute_entered: "Entré en jeu",
  participation_unknown: "Participation inconnue",
};

const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 2)
  .map((part) => part[0]?.toUpperCase() ?? "").join("");

const ageFrom = (birthDate: string | null): number | null => {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  if (
    now.getUTCMonth() < birth.getUTCMonth()
    || now.getUTCMonth() === birth.getUTCMonth()
      && now.getUTCDate() < birth.getUTCDate()
  ) age -= 1;
  return age;
};

function Pitch({
  primary,
  secondary,
}: {
  primary: AthletePassportFootballPosition | null;
  secondary: AthletePassportFootballPosition[];
}) {
  if (!primary && secondary.length === 0) return null;
  return (
    <svg className={styles.pitch} viewBox="0 0 100 100" role="img" aria-label="Positions documentées">
      <rect x="2" y="2" width="96" height="96" rx="2" className={styles.pitchLine} />
      <line x1="2" y1="50" x2="98" y2="50" className={styles.pitchLine} />
      <circle cx="50" cy="50" r="13" className={styles.pitchLine} />
      <rect x="25" y="2" width="50" height="18" className={styles.pitchLine} />
      <rect x="25" y="80" width="50" height="18" className={styles.pitchLine} />
      {secondary.map((position) => {
        const [x, y] = positionCoordinates[position];
        return (
          <g key={position}>
            <circle cx={x} cy={y} r="6.5" className={styles.secondaryMarker} />
            <text x={x} y={y} className={styles.markerText}>2</text>
          </g>
        );
      })}
      {primary ? (() => {
        const [x, y] = positionCoordinates[primary];
        return (
          <g>
            <circle cx={x} cy={y} r="7" className={styles.primaryMarker} />
            <text x={x} y={y} className={styles.markerText}>1</text>
          </g>
        );
      })() : null}
    </svg>
  );
}

function ProfilePage({
  data,
  football,
  crmReference,
}: {
  data: AthletePassportData;
  football: AthletePassportFootballData;
  crmReference: AthletePassportCrmProjectReference;
}) {
  const profile = football.profile;
  const age = ageFrom(profile?.birthDate ?? data.birthDate ?? (crmReference.birthDate || null));
  const nationalities = profile?.nationalities.length
    ? profile.nationalities
    : (data.nationalities ?? []).length
      ? data.nationalities ?? []
      : crmReference.nationalities ?? [];
  return (
    <div className={styles.profileBody}>
      <div className={styles.hero}>
        {data.portraitUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.portrait} src={data.portraitUrl} alt="" />
        ) : (
          <div className={styles.portrait} aria-label="Portrait non renseigné" style={{ display: "grid", placeItems: "center", fontSize: "2rem", fontWeight: 900 }}>
            {initials(data.athleteName)}
          </div>
        )}
        <div className={styles.identity}>
          <p className={styles.eyebrow}>Football · Profil</p>
          <h1>{data.athleteName}</h1>
          <div className={styles.yellowRule} />
          <p>{[profile?.club || data.clubTeam, profile?.team, profile?.division].filter(Boolean).join(" · ")}</p>
          {nationalities.length > 0 ? (
            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
              {nationalities.map((nationality) => {
                const svg = nationalityFlagSvg(nationality.countryCode);
                return (
                  <span key={`${nationality.countryCode}-${nationality.countryName}`} style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", fontSize: "0.68rem", fontWeight: 800 }}>
                    {svg ? <span aria-hidden dangerouslySetInnerHTML={{ __html: svg }} style={{ display: "inline-flex", width: "1.25rem" }} /> : null}
                    {nationality.countryName}
                  </span>
                );
              })}
            </div>
          ) : null}
          <div className={styles.factGrid}>
            <div className={styles.fact}><strong>Âge</strong><span>{age ?? "—"}</span></div>
            <div className={styles.fact}><strong>Taille</strong><span>{profile?.heightCm || data.heightCm ? `${profile?.heightCm ?? data.heightCm} cm` : "—"}</span></div>
            <div className={styles.fact}><strong>Poids</strong><span>{profile?.weightKg || data.weightKg ? `${profile?.weightKg ?? data.weightKg} kg` : "—"}</span></div>
            <div className={styles.fact}><strong>Numéro</strong><span>{profile?.shirtNumber ?? "—"}</span></div>
            <div className={styles.fact}><strong>Pied</strong><span>{profile?.strongFoot ?? "—"}</span></div>
            <div className={styles.fact}><strong>Poste</strong><span>{profile?.primaryPosition ? positionLabels[profile.primaryPosition] : data.positionDiscipline || "—"}</span></div>
          </div>
        </div>
      </div>
      <Pitch primary={profile?.primaryPosition ?? null} secondary={profile?.secondaryPositions ?? []} />
      {profile?.secondaryPositions.length ? (
        <p className={styles.sourceNote}>
          <strong>1</strong> poste principal · <strong>2</strong> postes secondaires :{" "}
          {profile.secondaryPositions.map((position) => positionLabels[position]).join(" · ")}
        </p>
      ) : null}
      {(profile?.sportingPresentation || data.shortPresentation) ? (
        <div className={styles.panel}>
          <strong>Présentation sportive</strong>
          <span>{profile?.sportingPresentation || data.shortPresentation}</span>
        </div>
      ) : null}
      {(profile?.qualities.length || (data.strengths ?? []).length) ? (
        <div className={styles.panel}><strong>Qualités</strong><span>{(profile?.qualities.length ? profile.qualities : data.strengths ?? []).join(" · ")}</span></div>
      ) : null}
      {(data.biography ?? "").trim() ? (
        <div className={styles.panel}><strong>Biographie déclarée</strong><span>{data.biography}</span></div>
      ) : null}
      {profile?.project ? <div className={styles.panel}><strong>Projet</strong><span>{profile.project}</span></div> : null}
      {(profile?.languages.length || profile?.education) ? (
        <div className={styles.factGrid}>
          {profile.languages.length ? <div className={styles.panel}><strong>Langues</strong><span>{profile.languages.join(" · ")}</span></div> : null}
          {profile.education ? <div className={styles.panel}><strong>Formation</strong><span>{profile.education}</span></div> : null}
        </div>
      ) : null}
    </div>
  );
}

function AvailabilityPage({ football }: { football: AthletePassportFootballData }) {
  const availability = football.availability!;
  const contract = availability.contractStatus === "free_agent"
    ? "Agent libre"
    : availability.contractStatus === "under_contract"
      ? "Sous contrat"
      : availability.contractStatus === "amateur" ? "Amateur" : "Non précisé";
  return (
    <div className={styles.contentPage}>
      <div className={styles.sectionHeader}>
        <p className={styles.eyebrow}>Disponibilité sportive</p>
        <h1>{contract}</h1>
        <p>Uniquement les informations explicitement renseignées.</p>
      </div>
      <div className={styles.factGrid}>
        {availability.availableFrom ? <div className={styles.fact}><strong>Disponible dès</strong><span>{availability.availableFrom}</span></div> : null}
        {availability.openToTrials !== null ? <div className={styles.fact}><strong>Essais</strong><span>{availability.openToTrials ? "Ouvert" : "Non"}</span></div> : null}
        {availability.contactAuthorized !== null ? <div className={styles.fact}><strong>Contact</strong><span>{availability.contactAuthorized ? "Autorisé" : "Non autorisé"}</span></div> : null}
      </div>
      {availability.soughtLevel ? <div className={styles.panel}><strong>Niveau recherché</strong><span>{availability.soughtLevel}</span></div> : null}
      {availability.mobility ? <div className={styles.panel}><strong>Mobilité</strong><span>{availability.mobility}</span></div> : null}
      {availability.soughtRegions.length ? <div className={styles.panel}><strong>Régions</strong><span>{availability.soughtRegions.join(" · ")}</span></div> : null}
      {availability.soughtCountries.length ? <div className={styles.panel}><strong>Pays</strong><span>{availability.soughtCountries.join(" · ")}</span></div> : null}
      {availability.representation ? <div className={styles.panel}><strong>Représentation</strong><span>{availability.representation}</span></div> : null}
    </div>
  );
}

function CareerPage({ football }: { football: AthletePassportFootballData }) {
  return (
    <div className={styles.contentPage}>
      <div className={styles.sectionHeader}>
        <p className={styles.eyebrow}>Carrière</p><h1>Parcours</h1>
        <p>Clubs, équipes, saisons et divisions documentés.</p>
      </div>
      <div className={styles.timeline}>
        {football.career.map((period) => (
          <div className={styles.timelineItem} key={period.id}>
            <strong>{period.club}{period.team ? ` · ${period.team}` : ""}</strong>
            <span>{[period.from, period.to].filter(Boolean).join(" → ") || "Période non précisée"}</span>
            {period.division ? <span>{period.division}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function SeasonPage({
  season,
  matches,
}: {
  season: AthletePassportFootballSeason;
  matches: AthletePassportFootballMatch[];
}) {
  return (
    <div className={styles.contentPage}>
      <div className={styles.sectionHeader}>
        <p className={styles.eyebrow}>{season.season} · {season.competitionKind}</p>
        <h1>{season.competition}</h1>
        <p>{[season.club, season.team, season.division].filter(Boolean).join(" · ")}</p>
      </div>
      <div className={styles.factGrid}>
        <div className={styles.fact}><strong>Apparitions</strong><span>{season.totals.appearances ?? "—"}</span></div>
        <div className={styles.fact}><strong>Titularisations</strong><span>{season.totals.starts ?? "—"}</span></div>
        <div className={styles.fact}><strong>Minutes</strong><span>{season.totals.minutes ?? "—"}</span></div>
        <div className={styles.fact}><strong>Buts</strong><span>{season.totals.goals ?? "—"}</span></div>
        <div className={styles.fact}><strong>Passes</strong><span>{season.totals.assists ?? "—"}</span></div>
        <div className={styles.fact}><strong>Cartons</strong><span>{season.totals.yellowCards ?? "—"} J · {season.totals.redCards ?? "—"} R</span></div>
      </div>
      <p className={styles.sourceNote}>Couverture des totaux : {season.totalsCoverage} · minutes : {season.minutesCoverage}.</p>
      {matches.length > 0 ? (
        <div className={styles.journal}>
          {matches.map((match) => (
            <div className={styles.journalItem} key={match.id}>
              <strong>{match.eventDate ?? "Date inconnue"} · {match.opponent}</strong>
              <span>{match.score || "Score non documenté"} · {presenceLabels[match.presenceStatus]}</span>
              <span className={styles.status}>
                {match.presenceStatus === "starter" || match.presenceStatus === "substitute_entered"
                  ? [match.minutes !== null ? `${match.minutes} min` : "", match.goals !== null ? `${match.goals} but(s)` : "", match.assists !== null ? `${match.assists} passe(s)` : ""].filter(Boolean).join(" · ") || "Participation documentée"
                  : "Non compté comme participation"}
              </span>
            </div>
          ))}
        </div>
      ) : <p>Aucun journal de rencontres détaillé. Les totaux ne génèrent pas de matchs.</p>}
    </div>
  );
}

function Explorer({
  data,
  football,
  onExport,
  allowExport,
}: {
  data: AthletePassportData;
  football: AthletePassportFootballData;
  onExport: (
    title: string,
    points: Array<{ label: string; value: number }>,
  ) => Promise<void>;
  allowExport: boolean;
}) {
  const metrics = useMemo(() => availableFootballMetrics(football), [football]);
  const [metric, setMetric] = useState<FootballMetric>(metrics[0] ?? "appearances");
  const [granularity, setGranularity] = useState<"season" | "match">("season");
  const [season, setSeason] = useState("");
  const [competition, setCompetition] = useState("");
  const [team, setTeam] = useState("");
  const selectedMetric = metrics.includes(metric) ? metric : metrics[0] ?? "appearances";
  const filters = { season, competition, team };
  const points = granularity === "season"
    ? buildFootballSeasonSeries(football, selectedMetric, filters)
    : buildFootballMatchSeries(football, selectedMetric, filters);
  const maximum = Math.max(...points.map((point) => point.value), 1);
  const seasons = [...new Set(football.seasons.map((item) => item.season))];
  const competitions = [...new Set(football.seasons.map((item) => item.competition))];
  const teams = [...new Set(football.seasons.map((item) => item.team).filter(Boolean))];
  return (
    <div className={styles.explorerPage}>
      <div className={styles.sectionHeader}>
        <p className={styles.eyebrow}>Performance Explorer</p>
        <h1>{metricLabels[selectedMetric]}</h1>
        <p>Les valeurs absentes restent absentes. Le ratio par 90 minutes exige une couverture complète et au moins 450 minutes.</p>
      </div>
      <div className={styles.controls}>
        <select aria-label="Métrique" value={selectedMetric} onChange={(event) => setMetric(event.target.value as FootballMetric)}>
          {metrics.map((item) => <option key={item} value={item}>{metricLabels[item]}</option>)}
        </select>
        <select aria-label="Granularité" value={granularity} onChange={(event) => setGranularity(event.target.value as "season" | "match")}>
          <option value="season">Par saison</option><option value="match">Match par match</option>
        </select>
        <select aria-label="Saison" value={season} onChange={(event) => setSeason(event.target.value)}>
          <option value="">Toutes saisons</option>{seasons.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="Compétition" value={competition} onChange={(event) => setCompetition(event.target.value)}>
          <option value="">Toutes compétitions</option>{competitions.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="Équipe" value={team} onChange={(event) => setTeam(event.target.value)}>
          <option value="">Toutes équipes</option>{teams.map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      {points.length > 0 ? (
        <>
          <div className={styles.chart} aria-label={`Graphique ${metricLabels[selectedMetric]}`}>
            {points.map((point) => (
              <div className={styles.bar} key={point.id} title={`${point.label} · ${point.value.toFixed(2)}`}>
                <strong>{Number.isInteger(point.value) ? point.value : point.value.toFixed(2)}</strong>
                <i style={{ height: `${Math.max(3, point.value / maximum * 100)}%` }} />
                <span>{point.label}</span>
              </div>
            ))}
          </div>
          {allowExport ? (
            <button type="button" onClick={() => void onExport(metricLabels[selectedMetric], points)}>
              Exporter ce graphique en PNG
            </button>
          ) : null}
        </>
      ) : <p>Aucune valeur documentée pour cette sélection.</p>}
      {data.athleteName ? <p className={styles.sourceNote}>{data.athleteName} · données {football.source?.evidenceLevel ?? "non qualifiées"} · couverture {football.source?.coverage ?? "inconnue"}</p> : null}
    </div>
  );
}

function HonoursPage({
  data,
  football,
}: {
  data: AthletePassportData;
  football: AthletePassportFootballData;
}) {
  return (
    <div className={styles.contentPage}>
      <div className={styles.sectionHeader}>
        <p className={styles.eyebrow}>Palmarès</p><h1>Repères documentés</h1>
        <p>Aucun titre, podium ou promotion n’est attribué automatiquement.</p>
      </div>
      <div className={styles.honours}>
        {football.documentedHonours.map((honour) => (
          <div className={styles.honour} key={honour.id}>
            <strong>{honour.period} · {honour.fact}</strong>
            <span>{honour.competition}{honour.team ? ` · ${honour.team}` : ""}</span>
          </div>
        ))}
        {data.honours.filter((honour) => honour.status === "validated").map((honour) => (
          <div className={styles.honour} key={honour.id}>
            <strong>{honour.period} · {honour.fact}</strong>
            <span>{honour.competition}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MediaPage({
  data,
  football,
}: {
  data: AthletePassportData;
  football: AthletePassportFootballData;
}) {
  return (
    <div className={styles.contentPage}>
      <div className={styles.sectionHeader}>
        <p className={styles.eyebrow}>Médias</p><h1>Galerie & highlights</h1>
      </div>
      {data.gallery.map((image) => (
        <figure key={image.visualId} style={{ margin: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.url} alt={image.caption} className={styles.portrait} />
          {image.caption ? <figcaption className={styles.sourceNote}>{image.caption}{image.credit ? ` · ${image.credit}` : ""}</figcaption> : null}
        </figure>
      ))}
      {football.highlights.map((highlight) => (
        <a key={highlight.id} href={highlight.url} target="_blank" rel="noreferrer" className={styles.panel}>
          <strong>Highlight</strong><span>{highlight.label}</span>
        </a>
      ))}
      {(data.mediaLinks ?? []).map((media) => (
        <a key={media.id} href={media.url} target="_blank" rel="noreferrer" className={styles.panel}>
          <strong>{media.kind === "highlight" ? "Highlight déclaré" : "Vidéo déclarée"}</strong>
          <span>{media.label}</span>
        </a>
      ))}
    </div>
  );
}

function Sheet({
  athleteName,
  pageLabel,
  body,
  pageNumber,
  pageCount,
  onPrevious,
  onNext,
}: {
  athleteName: string;
  pageLabel: string;
  body: ReactNode;
  pageNumber: number;
  pageCount: number;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => bodyRef.current?.scrollTo({ top: 0 }), [pageLabel]);
  return (
    <article className={base.sheet}>
      <header className={base.sheetHeader}><span>KLIQUE · {athleteName}</span><span>{pageLabel}</span></header>
      <div ref={bodyRef} className={base.sheetBody}>{body}</div>
      <footer className={base.sheetFooter}>
        <span>Player Passport · Privé</span>
        <div>
          <button type="button" aria-label="Page précédente" disabled={pageNumber <= 1} onClick={onPrevious}>←</button>
          <span>{pageNumber} / {pageCount}</span>
          <button type="button" aria-label="Page suivante" disabled={pageNumber >= pageCount} onClick={onNext}>→</button>
        </div>
      </footer>
    </article>
  );
}

export function AthletePassportFootballPreview({
  data,
  footballData,
  crmReference,
  onClose,
  allowExport = true,
}: {
  data: AthletePassportData;
  footballData: AthletePassportFootballData;
  crmReference: AthletePassportCrmProjectReference;
  onClose: () => void;
  allowExport?: boolean;
}) {
  const exportPages = useMemo(
    () => buildFootballExportPages(data, footballData),
    [data, footballData],
  );
  const declaredPages = useMemo(() => buildDeclaredPassportPages(data), [data]);
  const pages = useMemo((): PassportPage[] => exportPages.map((exportPage) => {
    const declaredPage = declaredPages.find((item) => item.id === exportPage.id);
    if (declaredPage) {
      return {
        id: exportPage.id,
        section: "career",
        exportPage,
        body: <AthletePassportDeclaredPage data={data} page={declaredPage} />,
      };
    }
    if (exportPage.id === "profile") {
      return { id: exportPage.id, section: "profile", exportPage, body: <ProfilePage data={data} football={footballData} crmReference={crmReference} /> };
    }
    if (exportPage.id === "availability") {
      return { id: exportPage.id, section: "profile", exportPage, body: <AvailabilityPage football={footballData} /> };
    }
    if (exportPage.id === "career") {
      return { id: exportPage.id, section: "career", exportPage, body: <CareerPage football={footballData} /> };
    }
    if (exportPage.id.startsWith("season-")) {
      const season = footballData.seasons.find((item) => `season-${item.id}` === exportPage.id)!;
      return { id: exportPage.id, section: "career", exportPage, body: <SeasonPage season={season} matches={footballData.matches.filter((match) => match.seasonId === season.id)} /> };
    }
    if (exportPage.id === "honours") {
      return { id: exportPage.id, section: "honours", exportPage, body: <HonoursPage data={data} football={footballData} /> };
    }
    return { id: exportPage.id, section: "media", exportPage, body: <MediaPage data={data} football={footballData} /> };
  }), [crmReference, data, declaredPages, exportPages, footballData]);
  const sections = useMemo(() => {
    const available = new Set<Section>(pages.map((page) => page.section));
    if (footballData.seasons.length > 0) available.add("explorer");
    return (["profile", "career", "explorer", "honours", "media"] as Section[])
      .filter((section) => available.has(section));
  }, [footballData.seasons.length, pages]);
  const [section, setSection] = useState<Section>(sections[0] ?? "profile");
  const [pageIndex, setPageIndex] = useState(0);
  const [busy, setBusy] = useState<"pdf" | "png" | "chart" | null>(null);
  const [error, setError] = useState("");
  const sectionPages = pages.filter((page) => page.section === section);
  const page = sectionPages[Math.min(pageIndex, Math.max(0, sectionPages.length - 1))];
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") setPageIndex((current) => Math.max(0, current - 1));
      if (event.key === "ArrowRight") setPageIndex((current) => Math.min(sectionPages.length - 1, current + 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, sectionPages.length]);
  const runExport = async (kind: "pdf" | "png", action: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    try {
      await action();
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "L’export a échoué.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className={base.viewer} role="dialog" aria-modal="true" aria-label={`Player Passport football de ${data.athleteName}`}>
      <div className={base.viewerToolbar}>
        <div className={base.viewerActions}>
          <button type="button" onClick={onClose}>Fermer</button>
          {allowExport ? (
            <>
              <button type="button" disabled={busy !== null} onClick={() => void runExport("pdf", () => downloadFootballPassportPdf(exportPages, data.athleteName))}>
                {busy === "pdf" ? "PDF…" : "PDF complet"}
              </button>
              {page ? (
                <button type="button" disabled={busy !== null} onClick={() => void runExport("png", () => downloadFootballPassportPng(page.exportPage, data.athleteName))}>
                  {busy === "png" ? "PNG…" : "PNG de la fiche"}
                </button>
              ) : null}
            </>
          ) : null}
        </div>
        <nav aria-label="Sections du Player Passport">
          {sections.map((item) => (
            <button key={item} type="button" aria-current={section === item ? "page" : undefined} onClick={() => { setSection(item); setPageIndex(0); }}>
              {sectionLabels[item]}
            </button>
          ))}
        </nav>
        {error ? <p className={base.exportError} role="alert">{error}</p> : null}
      </div>
      <div className={base.sheetStage}>
        {section === "explorer" ? (
          <Sheet
            athleteName={data.athleteName}
            pageLabel="Explorateur"
            pageNumber={1}
            pageCount={1}
            onPrevious={() => undefined}
            onNext={() => undefined}
            body={<Explorer data={data} football={footballData} allowExport={allowExport} onExport={async (title, points) => {
              setBusy("chart");
              setError("");
              try {
                await downloadFootballChartPng(data.athleteName, title, points);
              } catch (chartError) {
                setError(chartError instanceof Error ? chartError.message : "L’export du graphique a échoué.");
              } finally {
                setBusy(null);
              }
            }} />}
          />
        ) : page ? (
          <Sheet
            athleteName={data.athleteName}
            pageLabel={sectionLabels[section]}
            body={page.body}
            pageNumber={pageIndex + 1}
            pageCount={sectionPages.length}
            onPrevious={() => setPageIndex((current) => Math.max(0, current - 1))}
            onNext={() => setPageIndex((current) => Math.min(sectionPages.length - 1, current + 1))}
          />
        ) : null}
      </div>
    </div>
  );
}
