"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildBadmintonPassportPages,
  downloadBadmintonPassportPdf,
  downloadBadmintonPassportPng,
  type BadmintonPassportExportInput,
  type BadmintonPassportPage,
} from "@/lib/athlete-passports/badminton-passport-export";
import { nationalityFlagSvg } from "@/lib/athlete-passports/nationalities";
import type {
  AthletePassportBadmintonTournament,
  AthletePassportCrmProjectReference,
  AthletePassportData,
} from "@/types/athlete-passport";
import styles from "./AthletePassportBadmintonPreview.module.css";

const disciplineLabels = {
  simple: "Simple",
  double: "Double",
  mixte: "Mixte",
} as const;

const formatDate = (value: string | null): string => {
  if (!value) return "Date non renseignée";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("fr-CH", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
};

const period = (tournament: AthletePassportBadmintonTournament): string => {
  const from = formatDate(tournament.eventDateFrom);
  if (!tournament.eventDateTo || tournament.eventDateTo === tournament.eventDateFrom) return from;
  return `${from} au ${formatDate(tournament.eventDateTo)}`;
};

const nonEmpty = (value: string): string => value.trim() || "Non renseigné";

const Profile = ({
  data,
  reference,
}: {
  data: AthletePassportData;
  reference: AthletePassportCrmProjectReference;
}) => (
  <div className={styles.profileGrid}>
    {data.portraitUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={styles.portrait} src={data.portraitUrl} alt="" />
    ) : <div className={styles.portrait} aria-hidden />}
    <div>
      <span className={styles.profileBadge}>Profil badminton</span>
      <h3 className={styles.profileName}>{data.athleteName}</h3>
      <p className={styles.profileMeta}>{nonEmpty(data.clubTeam)}</p>
      {data.positionDiscipline.trim() && data.positionDiscipline.trim() !== "-" ? (
        <p className={styles.profileMeta}>{data.positionDiscipline}</p>
      ) : null}
      <div className={styles.nationalities}>
        {(reference.nationalities ?? []).map((nationality) => {
          const svg = nationalityFlagSvg(nationality.countryCode);
          return (
            <span className={styles.nationality} key={`${nationality.countryCode}-${nationality.countryName}`}>
              {svg ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                  alt=""
                />
              ) : null}
              {nationality.countryName}
            </span>
          );
        })}
      </div>
    </div>
    <p className={styles.presentation}>
      {data.shortPresentation.trim() || "Présentation en préparation."}
    </p>
  </div>
);

const Project = ({
  data,
  reference,
}: {
  data: AthletePassportData;
  reference: AthletePassportCrmProjectReference;
}) => {
  const items = [
    ["Objectif CRM", reference.objective],
    ["Projection long terme", reference.longTerm],
    ["Domaines recherchés", reference.desiredAreas],
    ["Disponibilité confirmée", data.sportingProject.availability],
    ["Projets recherchés", data.sportingProject.soughtProjects],
    ["Formation", data.sportingProject.education],
    ["Diplôme", data.sportingProject.diploma],
    ["Langues", data.sportingProject.languages],
  ];
  return (
    <div className={styles.cardList}>
      {items.map(([label, value]) => (
        <article className={styles.card} key={label}>
          <h3>{label}</h3>
          <p>{nonEmpty(value)}</p>
        </article>
      ))}
    </div>
  );
};

const Path = ({
  data,
  tournaments,
}: {
  data: AthletePassportData;
  tournaments: AthletePassportBadmintonTournament[];
}) => (
  <div className={styles.timeline}>
    <article className={styles.timelineItem}>
      <strong>Club / équipe CRM</strong>
      <h3>{nonEmpty(data.clubTeam)}</h3>
    </article>
    {tournaments.map((tournament) => (
      <article className={styles.timelineItem} key={tournament.id}>
        <strong>{period(tournament)}</strong>
        <h3>{tournament.title}</h3>
        <p>
          {tournament.disciplines.map((group) => disciplineLabels[group.discipline]).join(" · ")}
        </p>
      </article>
    ))}
    <p className={styles.coverageNote}>
      Parcours construit à partir des seuls matchs collectés ; aucune exhaustivité n’est déduite.
    </p>
  </div>
);

const Honours = ({ data }: { data: AthletePassportData }) => (
  data.honours.length === 0 ? <p className={styles.empty}>Aucun palmarès vérifié enregistré.</p> : (
    <div className={styles.cardList}>
      {data.honours.map((honour) => (
        <article className={styles.card} key={honour.id}>
          <h3>{honour.fact}</h3>
          <p>
            {honour.period} · {honour.status === "validated" ? "Vérifié" : "Brouillon"}
          </p>
          {honour.source ? <p>Source : {honour.source}</p> : null}
        </article>
      ))}
    </div>
  )
);

const Gallery = ({ data }: { data: AthletePassportData }) => (
  data.gallery.length === 0 ? <p className={styles.empty}>Galerie en préparation.</p> : (
    <div className={styles.gallery}>
      {data.gallery.map((item) => (
        <figure key={item.visualId}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.url} alt="" />
          <figcaption>{item.caption || "Visuel"}</figcaption>
        </figure>
      ))}
    </div>
  )
);

const Career = ({
  page,
}: {
  page: Extract<BadmintonPassportPage, { kind: "career" }>;
}) => (
  <>
    <header className={styles.careerHeader}>
      <h3>{page.tournament.title}</h3>
      <p>{period(page.tournament)}</p>
      <span className={styles.discipline}>
        {disciplineLabels[page.discipline]}
        {page.continuation > 0 ? ` · suite ${page.continuation + 1}` : ""}
      </span>
    </header>
    <div className={styles.matchList}>
      {page.matches.map((match) => (
        <article className={styles.match} key={match.id}>
          <div className={styles.matchTop}>
            <span className={`${styles.matchOutcome} ${
              match.outcome === "victory"
                ? styles.victory
                : match.outcome === "defeat"
                  ? styles.defeat
                  : ""
            }`}>
              {match.outcomeLabel}
            </span>
            <span>{match.tableau}{match.round ? ` · ${match.round}` : ""}</span>
          </div>
          <p className={styles.matchOpponent}>
            Adversaire{match.opponents.includes(" et ") ? "s" : ""} : {match.opponents}
          </p>
          <div className={styles.matchDetails}>
            {match.partner ? <span>Partenaire : {match.partner}</span> : null}
            <span>Score : {match.athleteScore}</span>
            <span>{formatDate(match.eventDate)}</span>
            <span>
              {match.verificationStatus === "verified"
                ? "Résultat vérifié"
                : match.verificationStatus === "disputed"
                  ? "Résultat contesté"
                  : "Résultat à vérifier"}
            </span>
          </div>
          {match.explicitRanking !== null ? (
            <p className={styles.ranking}>
              Classement final explicitement publié : {match.explicitRanking}
            </p>
          ) : null}
        </article>
      ))}
    </div>
    <p className={styles.coverageNote}>{page.tournament.coverageNote}</p>
  </>
);

export function AthletePassportBadmintonPreview({
  data,
  tournaments,
  crmReference,
  onClose,
}: {
  data: AthletePassportData;
  tournaments: AthletePassportBadmintonTournament[];
  crmReference: AthletePassportCrmProjectReference;
  onClose?: () => void;
}) {
  const exportInput = useMemo<BadmintonPassportExportInput>(
    () => ({ data, tournaments, crmReference }),
    [crmReference, data, tournaments],
  );
  const pages = useMemo(() => buildBadmintonPassportPages(exportInput), [exportInput]);
  const [pageIndex, setPageIndex] = useState(0);
  const [exporting, setExporting] = useState<"pdf" | "png" | null>(null);
  const [error, setError] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);
  const page = pages[pageIndex] ?? pages[0];

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
      if (event.key === "ArrowLeft") setPageIndex((current) => Math.max(0, current - 1));
      if (event.key === "ArrowRight") setPageIndex((current) => Math.min(pages.length - 1, current + 1));
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, pages.length]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [pageIndex]);

  const runExport = async (kind: "pdf" | "png") => {
    setExporting(kind);
    setError("");
    try {
      if (kind === "pdf") await downloadBadmintonPassportPdf(exportInput);
      else await downloadBadmintonPassportPng(exportInput, pageIndex);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Impossible de préparer l’export.");
    } finally {
      setExporting(null);
    }
  };

  const firstPageByKind = (kind: BadmintonPassportPage["kind"]): number =>
    pages.findIndex((candidate) => candidate.kind === kind);

  return (
    <div
      aria-label={`Passport badminton de ${data.athleteName}`}
      aria-modal="true"
      className={styles.overlay}
      role="dialog"
    >
      <div className={styles.toolbar}>
        <button type="button" onClick={onClose}>Fermer le Passport</button>
        {(["profile", "project", "path", "honours", "gallery", "career"] as const).map((kind) => {
          const target = firstPageByKind(kind);
          if (target < 0) return null;
          const label = {
            profile: "Profil",
            project: "Projet",
            path: "Parcours",
            honours: "Palmarès",
            gallery: "Galerie",
            career: "Carrière",
          }[kind];
          return (
            <button
              className={page.kind === kind ? styles.active : undefined}
              key={kind}
              type="button"
              onClick={() => setPageIndex(target)}
            >
              {label}
            </button>
          );
        })}
        <button disabled={Boolean(exporting)} type="button" onClick={() => void runExport("pdf")}>
          {exporting === "pdf" ? "PDF…" : "PDF complet"}
        </button>
        <button disabled={Boolean(exporting)} type="button" onClick={() => void runExport("png")}>
          {exporting === "png" ? "PNG…" : "PNG de cette fiche"}
        </button>
        <button
          disabled={pageIndex === 0}
          type="button"
          onClick={() => setPageIndex((current) => Math.max(0, current - 1))}
        >
          Précédent
        </button>
        <span className={styles.pageCounter}>{pageIndex + 1} / {pages.length}</span>
        <button
          disabled={pageIndex === pages.length - 1}
          type="button"
          onClick={() => setPageIndex((current) => Math.min(pages.length - 1, current + 1))}
        >
          Suivant
        </button>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </div>
      <div className={styles.stage}>
        <article className={styles.sheet}>
          <header className={styles.sheetHeader}>
            <p className={styles.eyebrow}>KLIQUE · Player Passport</p>
            <p className={styles.privateLabel}>Privé</p>
            <h2>{page.title}</h2>
          </header>
          <div className={styles.sheetBody} ref={bodyRef}>
            {page.kind === "profile" ? <Profile data={data} reference={crmReference} /> : null}
            {page.kind === "project" ? <Project data={data} reference={crmReference} /> : null}
            {page.kind === "path" ? <Path data={data} tournaments={tournaments} /> : null}
            {page.kind === "honours" ? <Honours data={data} /> : null}
            {page.kind === "gallery" ? <Gallery data={data} /> : null}
            {page.kind === "career" ? <Career page={page} /> : null}
          </div>
          <footer className={styles.sheetFooter}>
            <span>app.klique.ch</span>
            <span>{pageIndex + 1} / {pages.length}</span>
          </footer>
        </article>
      </div>
    </div>
  );
}
