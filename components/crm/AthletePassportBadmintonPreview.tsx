"use client";

/* eslint-disable @next/next/no-img-element */

import { useMemo, useState } from "react";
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
  AthletePassportData,
  AthletePassportBadmintonDiscipline,
  AthletePassportBadmintonMatch,
  AthletePassportBadmintonTournament,
  AthletePassportCrmProjectReference,
} from "@/types/athlete-passport";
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
  const nationalities = crmReference.nationalities ?? [];
  const hasSummary = Boolean(data.shortPresentation.trim());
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
      </div>
      {hasSummary && (
        <div className={styles.profileSummary}>
          <p>{data.shortPresentation}</p>
        </div>
      )}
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
}: {
  page: Extract<BadmintonPassportPage, { kind: "gallery" }>;
}) {
  return (
    <section className={styles.contentPage}>
      <PageHeading eyebrow="Images" title="Galerie" continuation={page.continuation > 0} />
      <div className={styles.galleryGrid}>
        {page.gallery.map((item, index) => (
          <figure key={`${item.url}-${index}`}>
            <img src={item.url} alt={item.caption || `Visuel ${index + 1}`} />
            {item.caption.trim() && <figcaption>{item.caption}</figcaption>}
          </figure>
        ))}
      </div>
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
  if (page.kind === "honours") return <HonoursPage page={page} />;
  if (page.kind === "gallery") return <GalleryPage page={page} />;
  return <CareerPage page={page} />;
}

export function AthletePassportBadmintonPreview({
  data,
  tournaments,
  crmReference,
  onClose = () => undefined,
}: {
  data: AthletePassportData;
  tournaments: AthletePassportBadmintonTournament[];
  crmReference: AthletePassportCrmProjectReference;
  onClose?: () => void;
}) {
  const input = useMemo<BadmintonPassportExportInput>(
    () => ({ data, tournaments, crmReference }),
    [crmReference, data, tournaments],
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
          <button type="button" disabled={exporting !== null} onClick={() => void runExport("pdf")}>
            {exporting === "pdf" ? "Préparation…" : "PDF"}
          </button>
          <button type="button" disabled={exporting !== null} onClick={() => void runExport("png")}>
            {exporting === "png" ? "Préparation…" : "PNG"}
          </button>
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
