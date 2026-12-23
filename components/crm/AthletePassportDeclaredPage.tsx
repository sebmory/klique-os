"use client";

import { useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import { AthletePassportPerformanceEvolution } from "@/components/crm/AthletePassportPerformanceEvolution";
import {
  buildDeclaredMetricCatalog,
  buildDeclaredPerformanceSeries,
  findDeclaredMetric,
  sortDeclaredSeasons,
  type DeclaredMetricDefinition,
} from "@/lib/athlete-passports/declared-performance";
import type {
  AthletePassportData,
  AthletePassportDeclaredCareerEntry,
  AthletePassportDeclaredSeason,
  AthletePassportMediaLink,
} from "@/types/athlete-passport";
import styles from "./AthletePassportDeclaredPage.module.css";

type DeclaredPage =
  | {
      id: string;
      kind: "profile";
      career: [];
      seasons: [];
      media: [];
    }
  | {
      id: string;
      kind: "career";
      career: AthletePassportDeclaredCareerEntry[];
      seasons: [];
      media: [];
    }
  | {
      id: string;
      kind: "performance";
      career: [];
      seasons: AthletePassportDeclaredSeason[];
      media: [];
      metricOrder: DeclaredMetricDefinition[];
    }
  | {
      id: string;
      kind: "evolution";
      career: [];
      seasons: AthletePassportDeclaredSeason[];
      media: [];
    }
  | {
      id: string;
      kind: "media";
      career: [];
      seasons: [];
      media: AthletePassportMediaLink[];
    };

const chunks = <Item,>(items: Item[], size: number): Item[][] => {
  const result: Item[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
};

const youtubeId = (value: string): string | null => {
  try {
    const url = new URL(value);
    if (url.hostname === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] ?? null;
    if (!url.hostname.endsWith("youtube.com")) return null;
    if (url.pathname === "/watch") return url.searchParams.get("v");
    const [kind, id] = url.pathname.split("/").filter(Boolean);
    return kind === "embed" || kind === "shorts" ? id ?? null : null;
  } catch {
    return null;
  }
};

const swissDate = (value: string | null | undefined): string => {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value ?? "";
};

const mediaKind = (media: AthletePassportMediaLink): string =>
  media.kind === "highlight" ? "Highlight"
    : media.kind === "full_match" ? "Match complet"
      : "Vidéo";

export const buildDeclaredPassportPages = (data: AthletePassportData): DeclaredPage[] => {
  const pages: DeclaredPage[] = [];
  if ((data.biography ?? "").trim() || (data.strengths ?? []).length > 0) {
    pages.push({ id: "declared-profile", kind: "profile", career: [], seasons: [], media: [] });
  }
  const career = data.declaredCareer ?? [];
  const chronologicalSeasons = sortDeclaredSeasons(data.declaredSeasons ?? []);
  const seasons = [...chronologicalSeasons].reverse();
  for (let index = 0; index < Math.ceil(career.length / 4); index += 1) {
    pages.push({
      id: `declared-career-${index}`,
      kind: "career",
      career: career.slice(index * 4, index * 4 + 4),
      seasons: [],
      media: [],
    });
  }
  const metricOrder = buildDeclaredMetricCatalog(chronologicalSeasons, data.sport);
  chunks(seasons, 2).forEach((seasonChunk, index) => {
    pages.push({
      id: `declared-performance-${index}`,
      kind: "performance",
      career: [],
      seasons: seasonChunk,
      media: [],
      metricOrder,
    });
  });
  if (buildDeclaredPerformanceSeries(chronologicalSeasons, data.sport).length > 0) {
    pages.push({
      id: "declared-evolution",
      kind: "evolution",
      career: [],
      seasons: chronologicalSeasons,
      media: [],
    });
  }
  const mediaLinks = [...(data.mediaLinks ?? [])].sort(
    (left, right) => Number(Boolean(right.isPrimary)) - Number(Boolean(left.isPrimary)),
  );
  chunks(mediaLinks, 4).forEach((media, index) => {
    pages.push({
      id: `declared-media-${index}`,
      kind: "media",
      career: [],
      seasons: [],
      media,
    });
  });
  return pages;
};

export function AthletePassportDeclaredPage({
  data,
  page,
}: {
  data: AthletePassportData;
  page: DeclaredPage;
}) {
  const [playingMediaId, setPlayingMediaId] = useState<string | null>(null);
  if (page.kind === "profile") {
    return (
      <section className={styles.page}>
        <header><span>Données déclarées</span><h3>Profil & identité sportive</h3><p>Informations fournies par l’agence, distinctes des données officielles.</p></header>
        {(data.biography ?? "").trim() ? <div className={styles.copy}><strong>Biographie</strong><p>{data.biography}</p></div> : null}
        {(data.strengths ?? []).length > 0 ? (
          <div className={styles.copy}><strong>Points forts</strong><ul>{data.strengths?.map((strength) => <li key={strength}>{strength}</li>)}</ul></div>
        ) : null}
      </section>
    );
  }
  if (page.kind === "career") {
    return (
      <section className={styles.page}>
        <header><span>Données déclarées</span><h3>Parcours & statistiques</h3><p>Ces éléments ne remplacent aucune statistique officielle.</p></header>
        {page.career.length > 0 ? (
          <ol className={styles.timeline}>
            {page.career.map((entry) => (
              <li key={entry.id}>
                <span>{entry.season || "Saison non précisée"}</span>
                <strong>{[entry.club, entry.team].filter(Boolean).join(" · ") || "Structure non précisée"}</strong>
                <p>{[entry.competition, entry.role].filter(Boolean).join(" · ")}</p>
                {entry.summary ? <small>{entry.summary}</small> : null}
              </li>
            ))}
          </ol>
        ) : null}
      </section>
    );
  }
  if (page.kind === "performance") {
    return (
      <section className={styles.page}>
        <header><span>Données déclarées</span><h3>Performances</h3><p>Indicateurs fournis par l’agence, distincts des statistiques officielles.</p></header>
        <div className={styles.seasons}>
          {page.seasons.map((season) => (
              <article key={season.id}>
                <div><span>{season.season}</span><strong>{[season.club, season.team].filter(Boolean).join(" · ")}</strong><small>{season.competition}</small></div>
                <dl>{page.metricOrder.map((metric) => {
                  const source = findDeclaredMetric(season.metrics, metric.key, data.sport);
                  return (
                    <div key={metric.key} data-missing={!source?.value.trim()}>
                      <dt>{metric.label}<small>{metric.measureLabel}</small></dt>
                      <dd>{source?.value.trim() || "—"}</dd>
                    </div>
                  );
                })}</dl>
                <p>{[season.source ? `Source : ${season.source}` : "", season.confirmedAt ? `Confirmé le ${season.confirmedAt}` : ""].filter(Boolean).join(" · ")}</p>
              </article>
          ))}
        </div>
      </section>
    );
  }
  if (page.kind === "evolution") {
    return (
      <section className={styles.page}>
        <header>
          <span>Données déclarées</span>
          <h3>Évolution</h3>
          <p>Évolution saison après saison, pour une même compétition.</p>
        </header>
        <AthletePassportPerformanceEvolution seasons={page.seasons} sport={data.sport} />
      </section>
    );
  }
  const primary = page.media.find((media) => media.isPrimary) ?? page.media[0];
  const secondary = page.media.filter((media) => media.id !== primary?.id);
  const primaryYoutubeId = primary ? youtubeId(primary.url) : null;
  const primaryThumbnail = primary?.thumbnailUrl
    || (primaryYoutubeId ? `https://i.ytimg.com/vi/${primaryYoutubeId}/hqdefault.jpg` : null);
  return (
    <section className={styles.page}>
      <header><span>Médias déclarés</span><h3>Vidéos & highlights</h3><p>Liens sélectionnés par l’agence.</p></header>
      {primary ? (
        <article className={styles.primaryMedia}>
          <div className={styles.player}>
            {primaryYoutubeId && playingMediaId === primary.id ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${primaryYoutubeId}?autoplay=1`}
                title={primary.label || "Vidéo principale"}
                allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : primaryYoutubeId ? (
              <button type="button" onClick={() => setPlayingMediaId(primary.id)} aria-label={`Lire ${primary.label || "la vidéo principale"}`}>
                {primaryThumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={primaryThumbnail} alt="" />
                ) : null}
                <span><Play aria-hidden />Lire</span>
              </button>
            ) : (
              <a href={primary.url} target="_blank" rel="noreferrer">
                <Play aria-hidden /><span>Voir la vidéo</span>
              </a>
            )}
          </div>
          <div className={styles.primaryCopy}>
            <small>{mediaKind(primary)} · Vidéo principale</small>
            <strong>{primary.label}</strong>
            {[swissDate(primary.eventDate), primary.opponent, primary.competition].filter(Boolean).length
              ? <i>{[swissDate(primary.eventDate), primary.opponent, primary.competition].filter(Boolean).join(" · ")}</i>
              : null}
            {primary.description ? <em>{primary.description}</em> : null}
            <a href={primary.url} target="_blank" rel="noreferrer">Ouvrir sur le site source <ExternalLink aria-hidden /></a>
          </div>
        </article>
      ) : null}
      {secondary.length > 0 ? <div className={styles.media}>
        {secondary.map((media) => {
          const id = youtubeId(media.url);
          const thumbnail = media.thumbnailUrl || (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null);
          return (
          <a href={media.url} target="_blank" rel="noreferrer" key={media.id}>
            {thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbnail} alt="" />
            ) : <Play aria-hidden />}
            <span>
              <small>{mediaKind(media)}</small>
              <strong>{media.label}</strong>
              {[swissDate(media.eventDate), media.opponent, media.competition].filter(Boolean).length
                ? <i>{[swissDate(media.eventDate), media.opponent, media.competition].filter(Boolean).join(" · ")}</i>
                : null}
              {media.description ? <em>{media.description}</em> : null}
            </span>
            <ExternalLink aria-hidden />
          </a>
          );
        })}
      </div> : null}
    </section>
  );
}
