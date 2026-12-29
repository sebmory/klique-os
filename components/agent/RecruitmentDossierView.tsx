"use client";

import { useEffect, useState } from "react";
import { ExternalLink, FileDown, Mail, Play } from "lucide-react";
import { AthletePassportBadmintonPreview } from "@/components/crm/AthletePassportBadmintonPreview";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportFootballPreview } from "@/components/crm/AthletePassportFootballPreview";
import { AthletePassportPerformanceEvolution } from "@/components/crm/AthletePassportPerformanceEvolution";
import {
  buildDeclaredPerformanceSeries,
  declaredSeasonMetricRows,
  sortDeclaredSeasons,
} from "@/lib/athlete-passports/declared-performance";
import { formatStatisticValue } from "@/lib/athlete-passports/statistic-format";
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

const statisticProvenanceLabels = {
  official: "Donnée officielle",
  verified: "Donnée vérifiée",
  declared: "Donnée déclarée",
  unknown: "Source non précisée",
} as const;

export function RecruitmentDossierView({ projection, pdfUrl, preview = false }: Props) {
  const [viewerAthleteId, setViewerAthleteId] = useState<string | null>(null);
  const [playingMedia, setPlayingMedia] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const athleteId = new URLSearchParams(window.location.hash.slice(1)).get("passport");
    if (!athleteId || !projection.athletes.some((athlete) =>
      athlete.portfolio.athleteIdentityId === athleteId && athlete.passport.passport)) return;
    const timer = window.setTimeout(() => setViewerAthleteId(athleteId), 0);
    return () => window.clearTimeout(timer);
  }, [projection.athletes]);
  const viewerAthlete = projection.athletes.find((athlete) =>
    athlete.portfolio.athleteIdentityId === viewerAthleteId);
  const viewerPassport = viewerAthlete?.passport.passport;
  const contactHref = `mailto:${encodeURIComponent(projection.agency.contactEmail)}?subject=${encodeURIComponent(`Dossier ${projection.title}`)}`;
  const singleAthlete = projection.athletes.length === 1 ? projection.athletes[0] : null;
  const singlePortrait = singleAthlete?.summary.portraitUrl;
  const coverImageUrl = projection.coverImageUrl || singlePortrait;

  return (
    <main
      className={styles.document}
      data-layout={projection.athletes.length === 1 ? "single" : "selection"}
    >
      {preview ? <div className={styles.previewBanner}>Aperçu privé du dossier</div> : null}
      <header
        className={styles.cover}
        style={coverImageUrl ? { backgroundImage: `linear-gradient(90deg, rgb(0 0 0 / 92%), rgb(0 0 0 / 50%)), url("${coverImageUrl}")` } : undefined}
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
          {singleAthlete ? (
            <div className={styles.coverAthlete}>
              {singleAthlete.portfolio.displayName}
              {singleAthlete.summary.position ? ` · ${singleAthlete.summary.position}` : ""}
            </div>
          ) : null}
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
            const summary = athlete.summary;
            const portraitUrl = summary.portraitUrl;
            const facts = [
              summary.age === null ? null : { label: "Âge", value: `${summary.age} ans` },
              summary.nationalities.length
                ? { label: "Nationalité", value: summary.nationalities.join(" · ") }
                : null,
              summary.heightCm ? { label: "Taille", value: `${summary.heightCm} cm` } : null,
              summary.weightKg ? { label: "Poids", value: `${summary.weightKg} kg` } : null,
              summary.wingspanCm ? { label: "Envergure", value: `${summary.wingspanCm} cm` } : null,
            ].filter((fact): fact is { label: string; value: string } => fact !== null);
            const mainMedia = summary.primaryMedia;
            const playing = Boolean(playingMedia[athlete.portfolio.athleteIdentityId]);
            const declaredSeasons = sortDeclaredSeasons(passport?.data.declaredSeasons ?? []);
            const progression = buildDeclaredPerformanceSeries(
              declaredSeasons,
              passport?.data.sport,
            );
            return (
              <article className={styles.athlete} key={athlete.portfolio.athleteIdentityId}>
                <div className={styles.athleteHeader}>
                  <div
                    className={styles.portrait}
                    style={portraitUrl ? { backgroundImage: `url("${portraitUrl}")` } : undefined}
                    aria-label={portraitUrl ? `Portrait de ${athlete.portfolio.displayName}` : "Portrait non disponible"}
                  />
                  <div className={styles.athleteIdentity}>
                    <span>{String(index + 1).padStart(2, "0")} · {athlete.portfolio.sport}</span>
                    <h2>{athlete.portfolio.displayName}</h2>
                    <p>{[
                      summary.position,
                      [summary.club, summary.team].filter(Boolean).join(" · "),
                      summary.competition,
                    ].filter(Boolean).join(" · ")}</p>
                    {facts.length ? (
                      <dl className={styles.identityFacts}>
                        {facts.map((fact) => (
                          <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
                        ))}
                      </dl>
                    ) : null}
                  </div>
                </div>
                <div className={styles.athleteBody} data-statistics={summary.statistics.length > 0}>
                  <div className={styles.pitch}>
                    <p className={styles.eyebrow}>Pourquoi ce profil</p>
                    <p>{athlete.argument}</p>
                    {summary.availability ? (
                      <div className={styles.availability}>
                        <span>Disponibilité</span>
                        <strong>{summary.availability}</strong>
                      </div>
                    ) : null}
                    {summary.strengths.length ? (
                      <div className={styles.strengths}>
                        <span>Points forts</span>
                        <ul>{summary.strengths.map((strength) => (
                          <li key={strength}>{strength}</li>
                        ))}</ul>
                      </div>
                    ) : null}
                  </div>
                  {summary.statistics.length ? <div className={styles.statistics}>
                    {summary.statistics.map((statistic) => (
                      <div key={statistic.key}>
                        <strong>{formatStatisticValue(statistic.value, statistic.measure)}</strong>
                        <span>{statistic.label}</span>
                        <small>
                          {statisticProvenanceLabels[statistic.provenance]}
                        </small>
                      </div>
                    ))}
                  </div> : null}
                </div>
                {declaredSeasons.length ? (
                  <section className={styles.history}>
                    <p className={styles.eyebrow}>Données déclarées</p>
                    <h3>Historique des saisons</h3>
                    {progression.length ? (
                      <div className={styles.evolutionPanel}>
                        <AthletePassportPerformanceEvolution seasons={declaredSeasons} sport={passport?.data.sport} />
                      </div>
                    ) : null}
                    <details className={styles.seasonDetails}>
                      <summary>Détails des saisons ({declaredSeasons.length})</summary>
                      <div className={styles.seasons}>
                        {declaredSeasons.map((season) => (
                          <article key={season.id}>
                            <h4>{season.season || "Saison non précisée"}</h4>
                            <p>{[season.club, season.team, season.competition].filter(Boolean).join(" · ")}</p>
                            <dl>
                              {declaredSeasonMetricRows(season, passport?.data.sport).map((metric) => (
                                <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>
                              ))}
                            </dl>
                          </article>
                        ))}
                      </div>
                    </details>
                  </section>
                ) : null}
                {mainMedia ? (
                  <section className={styles.featuredMedia}>
                    <div className={styles.mediaHeading}>
                      <div><p className={styles.eyebrow}>Vidéo principale</p><h3>{mainMedia.label}</h3></div>
                      <p>{[
                        mainMedia.eventDate
                          ? new Intl.DateTimeFormat("fr-CH").format(new Date(mainMedia.eventDate))
                          : "",
                        mainMedia.opponent,
                        mainMedia.competition,
                      ].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className={styles.videoFrame}>
                      {playing && mainMedia.youtubeId ? (
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(mainMedia.youtubeId)}?autoplay=1&rel=0`}
                          title={mainMedia.label}
                          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      ) : (
                        <button
                          type="button"
                          className={styles.videoPoster}
                          style={mainMedia.thumbnailUrl
                            ? { backgroundImage: `url("${mainMedia.thumbnailUrl}")` }
                            : undefined}
                          onClick={() => {
                            if (mainMedia.youtubeId) {
                              setPlayingMedia((current) => ({
                                ...current,
                                [athlete.portfolio.athleteIdentityId]: true,
                              }));
                            } else {
                              window.open(mainMedia.url, "_blank", "noopener,noreferrer");
                            }
                          }}
                        >
                          <span><Play aria-hidden />Lire</span>
                        </button>
                      )}
                    </div>
                    <a href={mainMedia.url} target="_blank" rel="noreferrer">
                      Ouvrir la vidéo dans un nouvel onglet <ExternalLink aria-hidden />
                    </a>
                  </section>
                ) : null}
                <div className={styles.athleteActions}>
                  {passport ? (
                    <button
                      type="button"
                      onClick={() => setViewerAthleteId(athlete.portfolio.athleteIdentityId)}
                    >
                      Consulter le Player Passport
                    </button>
                  ) : null}
                  {summary.secondaryMedia.map((item) => (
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
                  <th>Indicateur</th>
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
