import { ExternalLink, Play } from "lucide-react";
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

export const buildDeclaredPassportPages = (data: AthletePassportData): DeclaredPage[] => {
  const pages: DeclaredPage[] = [];
  if ((data.biography ?? "").trim() || (data.strengths ?? []).length > 0) {
    pages.push({ id: "declared-profile", kind: "profile", career: [], seasons: [], media: [] });
  }
  const career = data.declaredCareer ?? [];
  const seasons = data.declaredSeasons ?? [];
  for (let index = 0; index < Math.ceil(career.length / 4); index += 1) {
    pages.push({
      id: `declared-career-${index}`,
      kind: "career",
      career: career.slice(index * 4, index * 4 + 4),
      seasons: [],
      media: [],
    });
  }
  chunks(seasons, 2).forEach((seasonChunk, index) => {
    pages.push({
      id: `declared-performance-${index}`,
      kind: "performance",
      career: [],
      seasons: seasonChunk,
      media: [],
    });
  });
  chunks(data.mediaLinks ?? [], 4).forEach((media, index) => {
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
    const comparableMetrics = page.seasons
      .flatMap((season) => season.metrics.map((metric) => metric.label))
      .filter((label, index, labels) => labels.indexOf(label) === index)
      .filter((label) => page.seasons.every((season) =>
        season.metrics.some((metric) => metric.label === label)));
    return (
      <section className={styles.page}>
        <header><span>Données déclarées</span><h3>Performances</h3><p>Indicateurs fournis par l’agence, distincts des statistiques officielles.</p></header>
        <div className={styles.seasons}>
          {page.seasons.map((season) => (
              <article key={season.id}>
                <div><span>{season.season}</span><strong>{[season.club, season.team].filter(Boolean).join(" · ")}</strong><small>{season.competition}</small></div>
                <dl>{season.metrics.map((metric) => <div key={metric.id}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}</dl>
                <p>{[season.source ? `Source : ${season.source}` : "", season.confirmedAt ? `Confirmé le ${season.confirmedAt}` : ""].filter(Boolean).join(" · ")}</p>
              </article>
          ))}
        </div>
        {page.seasons.length > 1 && comparableMetrics.length > 0 ? (
          <div className={styles.evolution}>
            <strong>Évolution comparable</strong>
            {comparableMetrics.slice(0, 4).map((label) => (
              <div key={label}>
                <span>{label}</span>
                <ol>{page.seasons.map((season) => {
                  const value = season.metrics.find((metric) => metric.label === label)?.value ?? "—";
                  return <li key={season.id}><small>{season.season}</small><b>{value}</b></li>;
                })}</ol>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    );
  }
  return (
    <section className={styles.page}>
      <header><span>Médias déclarés</span><h3>Vidéos & highlights</h3><p>Liens sélectionnés par l’agence.</p></header>
      <div className={styles.media}>
        {page.media.map((media) => (
          <a href={media.url} target="_blank" rel="noreferrer" key={media.id}>
            {media.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={media.thumbnailUrl} alt="" />
            ) : <Play aria-hidden />}
            <span>
              <small>{media.kind === "highlight" ? "Highlight" : media.kind === "full_match" ? "Match complet" : "Vidéo"}</small>
              <strong>{media.label}</strong>
              {[media.eventDate, media.opponent, media.competition].filter(Boolean).length
                ? <i>{[media.eventDate, media.opponent, media.competition].filter(Boolean).join(" · ")}</i>
                : null}
              {media.description ? <em>{media.description}</em> : null}
            </span>
            <ExternalLink aria-hidden />
          </a>
        ))}
      </div>
    </section>
  );
}
