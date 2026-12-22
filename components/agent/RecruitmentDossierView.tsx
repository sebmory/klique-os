"use client";

import { useState } from "react";
import { ExternalLink, FileDown, Mail, Play } from "lucide-react";
import { AthletePassportBadmintonPreview } from "@/components/crm/AthletePassportBadmintonPreview";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportFootballPreview } from "@/components/crm/AthletePassportFootballPreview";
import type { RecruitmentDossierPublicProjection } from "@/lib/agents/recruitment-domain";
import type { AthletePassportFootballData } from "@/types/athlete-passport";
import styles from "./RecruitmentDossier.module.css";

type Props = {
  projection: RecruitmentDossierPublicProjection;
  pdfUrl?: string;
  preview?: boolean;
};

const emptyFootball: AthletePassportFootballData = {
  source: null,
  profile: null,
  availability: null,
  career: [],
  seasons: [],
  matches: [],
  documentedHonours: [],
  highlights: [],
  version: null,
};

const initials = (value: string): string => value
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0]?.toUpperCase() ?? "")
  .join("");

const isAssociationFootball = (sport: string): boolean =>
  /\bfootball\b/i.test(sport)
  && !/\b(?:football\s+am[eé]ricain|foot\s+us|futsal)\b/i.test(sport);

export function RecruitmentDossierView({ projection, pdfUrl, preview = false }: Props) {
  const [viewerAthleteId, setViewerAthleteId] = useState<string | null>(null);
  const viewerAthlete = projection.athletes.find((athlete) =>
    athlete.portfolio.athleteIdentityId === viewerAthleteId);
  const viewerPassport = viewerAthlete?.passport.passport;
  const contactHref = `mailto:${encodeURIComponent(projection.agency.contactEmail)}?subject=${encodeURIComponent(`Dossier ${projection.title}`)}`;

  return (
    <main
      className={styles.document}
      data-layout={projection.athletes.length === 1 ? "single" : "selection"}
    >
      {preview ? <div className={styles.previewBanner}>Prévisualisation exacte · droits recalculés maintenant</div> : null}
      <header
        className={styles.cover}
        style={projection.coverImageUrl ? { backgroundImage: `linear-gradient(90deg, rgb(0 0 0 / 90%), rgb(0 0 0 / 55%)), url("${projection.coverImageUrl}")` } : undefined}
      >
        <div className={styles.brand}>
          <div
            className={styles.logo}
            style={projection.agency.logoUrl ? { backgroundImage: `url("${projection.agency.logoUrl}")` } : undefined}
          >
            {!projection.agency.logoUrl ? initials(projection.agency.displayName) : null}
          </div>
          <div><strong>{projection.agency.displayName}</strong><span>Dossier privé de recrutement</span></div>
        </div>
        <div className={styles.coverCopy}>
          <p>Pour {projection.recipientClub}</p>
          <h1>{projection.title}</h1>
          <div>{projection.targetSeason || "Saison à définir"}</div>
        </div>
        <div className={styles.coverMeta}>
          {projection.recipientContact ? <span>À l’attention de {projection.recipientContact}</span> : null}
          <span>{projection.athletes.length} profil{projection.athletes.length === 1 ? "" : "s"} actuellement autorisé{projection.athletes.length === 1 ? "" : "s"}</span>
        </div>
      </header>

      {projection.introduction ? (
        <section className={styles.introduction}>
          <div>
            <p className={styles.eyebrow}>Introduction</p>
            <h2>{projection.athletes.length === 1 ? "Un profil ciblé pour votre projet" : "Une sélection construite pour votre projet"}</h2>
          </div>
          <p>{projection.introduction}</p>
        </section>
      ) : null}

      {projection.athletes.length ? (
        <section className={styles.roster}>
          {projection.athletes.map((athlete, index) => {
            const passport = athlete.passport.passport;
            const media = [
              ...(athlete.passport.footballData?.highlights ?? []).map((highlight) => ({
                label: highlight.label,
                url: highlight.url,
              })),
              ...(passport?.data.mediaLinks ?? []).map((item) => ({
                label: item.label,
                url: item.url,
              })),
            ].filter((item) => /^https?:\/\/\S+$/i.test(item.url));
            const portraitUrl = passport?.data.portraitUrl || athlete.portfolio.portraitUrl;
            return (
              <article className={styles.athlete} key={athlete.portfolio.athleteIdentityId}>
                <div className={styles.athleteHeader}>
                  <div
                    className={styles.portrait}
                    style={portraitUrl ? { backgroundImage: `url("${portraitUrl}")` } : undefined}
                  >
                    {!athlete.portfolio.portraitUrl ? initials(athlete.portfolio.displayName) : null}
                  </div>
                  <div className={styles.athleteIdentity}>
                    <span>{String(index + 1).padStart(2, "0")} · {athlete.portfolio.sport}</span>
                    <h2>{athlete.portfolio.displayName}</h2>
                    <p>{[
                      passport?.data.positionDiscipline || athlete.portfolio.positionDiscipline,
                      [
                        passport?.data.clubTeam || athlete.portfolio.clubTeam,
                        passport?.data.team,
                      ].filter(Boolean).join(" · "),
                      passport?.data.competition,
                      athlete.portfolio.country,
                    ].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
                <div className={styles.athleteBody}>
                  <div className={styles.pitch}>
                    <p className={styles.eyebrow}>Pourquoi ce profil</p>
                    <p>{athlete.argument}</p>
                    {athlete.portfolio.availability ? (
                      <div className={styles.availability}>
                        <span>Disponibilité</span>
                        <strong>{athlete.portfolio.availability}</strong>
                      </div>
                    ) : null}
                  </div>
                  <div className={styles.statistics}>
                    {(athlete.portfolio.keyStatistics ?? []).map((statistic) => (
                      <div key={statistic.label}><strong>{statistic.value}</strong><span>{statistic.label}</span></div>
                    ))}
                  </div>
                </div>
                <div className={styles.athleteActions}>
                  {passport ? (
                    <button
                      type="button"
                      onClick={() => setViewerAthleteId(athlete.portfolio.athleteIdentityId)}
                    >
                      Consulter le Player Passport
                    </button>
                  ) : null}
                  {media.map((item) => (
                    <a href={item.url} target="_blank" rel="noreferrer" key={`${item.label}-${item.url}`}>
                      <Play aria-hidden />{item.label}<ExternalLink aria-hidden />
                    </a>
                  ))}
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section className={styles.empty}>
          Aucun profil ne dispose actuellement de tous les consentements nécessaires.
        </section>
      )}

      {projection.comparison.length ? (
        <section className={styles.comparison}>
          <p className={styles.eyebrow}>Comparateur</p>
          <h2>Lecture transversale des profils</h2>
          <div className={styles.comparisonTable}>
            <table>
              <thead>
                <tr>
                  <th>Métrique compatible</th>
                  {projection.athletes.map((athlete) => (
                    <th key={athlete.portfolio.athleteIdentityId}>{athlete.portfolio.displayName}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {projection.comparison.map((row) => (
                  <tr key={row.label}>
                    <th>{row.label}</th>
                    {projection.athletes.map((athlete) => (
                      <td key={athlete.portfolio.athleteIdentityId}>
                        {row.values.find((value) =>
                          value.athleteIdentityId === athlete.portfolio.athleteIdentityId)?.value ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className={styles.agency}>
        <div className={styles.agencyCopy}>
          <p className={styles.eyebrow}>Votre interlocuteur</p>
          <h2>{projection.agency.displayName}</h2>
          <p>{projection.agency.presentation}</p>
          <p>{[projection.agency.phone, projection.agency.website].filter(Boolean).join(" · ")}</p>
        </div>
        <div className={styles.contactActions}>
          <a href={contactHref}><Mail aria-hidden />Contacter l’agent</a>
          {pdfUrl && projection.canDownload ? (
            <a href={pdfUrl}><FileDown aria-hidden />Télécharger le PDF</a>
          ) : null}
        </div>
      </section>

      <footer className={styles.footer}>
        <span>Dossier privé · ne pas redistribuer sans autorisation</span>
        <a href="https://klique.ch" target="_blank" rel="noreferrer">Powered by KLIQUE</a>
      </footer>

      {viewerAthlete && viewerPassport && /\bbasket(?:ball)?\b/i.test(viewerPassport.data.sport) ? (
        <AthletePassportBasketballPreview
          data={viewerPassport.data}
          statistics={viewerAthlete.passport.basketballStats}
          crmReference={viewerAthlete.passport.projectReference}
          allowExport={false}
          onClose={() => setViewerAthleteId(null)}
        />
      ) : null}
      {viewerAthlete && viewerPassport && /\bbadminton\b/i.test(viewerPassport.data.sport) ? (
        <AthletePassportBadmintonPreview
          data={viewerPassport.data}
          tournaments={viewerAthlete.passport.badmintonTournaments}
          badmintonData={viewerAthlete.passport.badmintonData}
          crmReference={viewerAthlete.passport.projectReference}
          allowExport={false}
          onClose={() => setViewerAthleteId(null)}
        />
      ) : null}
      {viewerAthlete && viewerPassport && isAssociationFootball(viewerPassport.data.sport) ? (
        <AthletePassportFootballPreview
          data={viewerPassport.data}
          footballData={viewerAthlete.passport.footballData ?? emptyFootball}
          crmReference={viewerAthlete.passport.projectReference}
          allowExport={false}
          onClose={() => setViewerAthleteId(null)}
        />
      ) : null}
    </main>
  );
}
