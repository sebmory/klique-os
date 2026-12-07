import styles from "@/components/crm/AthletePassportBasketballPreview.module.css";
import type {
  AthletePassportBasketballCareerValue,
  AthletePassportBasketballStats,
  AthletePassportData,
  AthletePassportHonour,
  AthletePassportHonourKind,
} from "@/types/athlete-passport";

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

const femininePositionLabels: Record<string, string> = {
  "1": "Meneuse",
  "2": "Arrière",
  "3": "Ailière",
  "4": "Ailière forte",
  "5": "Pivot",
};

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

const displaySeason = (season: string): string =>
  season.replace(/(\d{4})-(\d{4})/, "$1–$2");

const displayDate = (date: string): string => {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
};

const honourKindLabels: Record<AthletePassportHonourKind, string> = {
  selection: "Sélection",
  team_title: "Titre collectif",
  individual_distinction: "Distinction individuelle",
};

const honourPeriodRank = (honour: AthletePassportHonour): number => {
  const years = honour.period.match(/\d{4}/g)?.map(Number) ?? [];
  return years.length > 0 ? Math.max(...years) : 0;
};

function CareerMetric({
  value,
  totalLabel = "Total",
}: {
  value: AthletePassportBasketballCareerValue | null;
  totalLabel?: string;
}) {
  if (!value) return <span className={styles.unavailable}>—</span>;
  return (
    <span className={styles.careerMetric}>
      <span>
        <strong>{value.total}</strong>
        <small>{totalLabel}</small>
      </span>
      {value.average ? (
        <span>
          <strong>{value.average}</strong>
          <small>Moy. / match</small>
        </span>
      ) : null}
    </span>
  );
}

export function AthletePassportBasketballPreview({
  data,
  statistics,
}: {
  data: AthletePassportData;
  statistics: AthletePassportBasketballStats[];
}) {
  const latestStatistics = statistics[0] ?? null;
  const games = latestStatistics?.stats.find((stat) => stat.key === "gamesPlayed");
  const points = latestStatistics?.stats.find((stat) => stat.key === "pointsPerGame");
  const isSingleDocumentedMatch = games?.value === "1";
  const detailStats = latestStatistics
    ? isSingleDocumentedMatch
      ? latestStatistics.stats.filter(
          (stat) => stat.key !== "gamesPlayed" && stat.key !== "pointsPerGame",
        )
      : latestStatistics.stats
    : [];
  const validatedHonours = data.honours
    .filter((honour) => honour.status === "validated")
    .sort((left, right) => {
      const periodDifference = honourPeriodRank(right) - honourPeriodRank(left);
      if (periodDifference !== 0) return periodDifference;
      return right.period.localeCompare(left.period, "fr");
    });
  const project = data.sportingProject;
  const hasSportingProject = Boolean(
    project.availability
    || project.soughtProjects
    || project.education
    || project.diploma
    || project.languages
    || project.source
    || project.confirmedAt,
  );
  const hasMeasurements = data.wingspanCm !== null || data.standingReachCm !== null;

  return (
    <section className={styles.preview} aria-label={`Profil basket de ${data.athleteName}`}>
      <div className={styles.hero}>
        <div className={styles.portrait}>
          {data.portraitUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.portraitUrl} alt={`Portrait de ${data.athleteName}`} />
          ) : (
            <div className={styles.portraitFallback} aria-label="Portrait CRM indisponible">
              {initials(data.athleteName)}
            </div>
          )}
        </div>
        <div className={styles.identityContent}>
          <p className={styles.eyebrow}>Profil basket</p>
          <h3 className={styles.name}>{data.athleteName}</h3>
          <div className={styles.identity}>
            <p className={styles.club}>{data.clubTeam}</p>
            <p className={styles.position}>{basketballPositionLabel(data.positionDiscipline)}</p>
          </div>
        </div>
        <p className={styles.presentation}>{data.shortPresentation}</p>
      </div>

      {hasSportingProject || hasMeasurements ? (
        <section className={styles.profileDetails} aria-label="Compléments du profil basket">
          {hasMeasurements ? (
            <div className={styles.measurements}>
              <h4>Mesures</h4>
              <dl>
                {data.wingspanCm !== null ? (
                  <div>
                    <dt>Envergure</dt>
                    <dd>{data.wingspanCm} cm</dd>
                  </div>
                ) : null}
                {data.standingReachCm !== null ? (
                  <div>
                    <dt>Portée debout</dt>
                    <dd>{data.standingReachCm} cm</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          ) : null}
          {hasSportingProject ? (
            <div className={styles.sportingProject}>
              <h4>Projet sportif</h4>
              <dl>
                {project.availability ? (
                  <div><dt>Disponibilité</dt><dd>{project.availability}</dd></div>
                ) : null}
                {project.soughtProjects ? (
                  <div><dt>Projets recherchés</dt><dd>{project.soughtProjects}</dd></div>
                ) : null}
                {project.education ? (
                  <div><dt>Formation</dt><dd>{project.education}</dd></div>
                ) : null}
                {project.diploma ? (
                  <div><dt>Diplôme obtenu ou prévu</dt><dd>{project.diploma}</dd></div>
                ) : null}
                {project.languages ? (
                  <div><dt>Langues</dt><dd>{project.languages}</dd></div>
                ) : null}
              </dl>
              {project.source || project.confirmedAt ? (
                <p className={styles.projectProvenance}>
                  {project.source ? <span>Source · {project.source}</span> : null}
                  {project.confirmedAt ? (
                    <span>Confirmé le {displayDate(project.confirmedAt)}</span>
                  ) : null}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {latestStatistics ? (
        <div className={styles.statistics} data-passport-statistics>
            {isSingleDocumentedMatch && points ? (
              <div className={styles.singleMatch}>
                <h4 className={styles.statisticsTitle}>Stats clés</h4>
                <p className={styles.featuredPoints}>
                  <strong>{points.value}</strong>
                  <span>{points.value === "1" ? "point" : "points"}</span>
                </p>
                <p className={styles.singleMatchContext}>
                  Sur 1 match documenté · {latestStatistics.competition} ·{" "}
                  {displaySeason(latestStatistics.season)}
                </p>
              </div>
            ) : (
              <div className={styles.statisticsHeader}>
                <div>
                  <h4 className={styles.statisticsTitle}>Stats clés</h4>
                  <p className={styles.statisticsSummary}>{latestStatistics.summary}</p>
                </div>
                <p className={styles.context}>
                  {latestStatistics.competition} · {displaySeason(latestStatistics.season)}
                </p>
              </div>
            )}
            {detailStats.length > 0 ? (
              <div className={styles.statGrid}>
                {detailStats.map((stat) => (
                  <div className={styles.stat} key={stat.key}>
                    <strong className={styles.statValue}>{stat.value}</strong>
                    <span className={styles.statLabel}>
                      {isSingleDocumentedMatch
                        ? stat.label.replace(" / match", "")
                        : stat.label}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
        </div>
      ) : null}

      {statistics.length > 0 ? (
        <section className={styles.career} aria-labelledby="basketball-career-title">
          <div className={styles.careerHeading}>
            <p className={styles.careerNumber}>Fiche 02</p>
            <div>
              <h4 id="basketball-career-title">Parcours et statistiques de carrière</h4>
              <p>
                Saisons, clubs et compétitions documentés par des sources vérifiées.
              </p>
            </div>
          </div>
          <div className={styles.careerTableWrap}>
            <table className={styles.careerTable}>
              <thead>
                <tr>
                  <th>Saison</th>
                  <th>Club</th>
                  <th>Compétition</th>
                  <th>Couverture</th>
                  <th>Matchs</th>
                  <th>Minutes</th>
                  <th>Points</th>
                  <th>Rebonds</th>
                  <th>Passes</th>
                  <th>Interceptions</th>
                  <th>Contres</th>
                  <th>Réussite aux tirs</th>
                </tr>
              </thead>
              <tbody>
                {statistics.map((summary) => (
                  <tr key={`${summary.season}-${summary.club}-${summary.competition}`}>
                    <td data-label="Saison">
                      <strong>{displaySeason(summary.season)}</strong>
                    </td>
                    <td data-label="Club">{summary.club}</td>
                    <td data-label="Compétition">{summary.competition}</td>
                    <td data-label="Couverture">{summary.coverageLabel}</td>
                    <td data-label="Matchs">
                      <strong>{summary.career.games}</strong>
                    </td>
                    <td data-label="Minutes" data-empty={!summary.career.minutes}>
                      <CareerMetric value={summary.career.minutes} />
                    </td>
                    <td data-label="Points" data-empty={!summary.career.points}>
                      <CareerMetric value={summary.career.points} />
                    </td>
                    <td data-label="Rebonds" data-empty={!summary.career.rebounds}>
                      <CareerMetric value={summary.career.rebounds} />
                    </td>
                    <td data-label="Passes" data-empty={!summary.career.assists}>
                      <CareerMetric value={summary.career.assists} />
                    </td>
                    <td data-label="Interceptions" data-empty={!summary.career.steals}>
                      <CareerMetric value={summary.career.steals} />
                    </td>
                    <td data-label="Contres" data-empty={!summary.career.blocks}>
                      <CareerMetric value={summary.career.blocks} />
                    </td>
                    <td data-label="Réussite aux tirs" data-empty={!summary.career.fieldGoals}>
                      <CareerMetric value={summary.career.fieldGoals} totalLabel="Cumul vérifié" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {validatedHonours.length > 0 ? (
        <section className={styles.honours} aria-labelledby="basketball-honours-title">
          <div className={styles.careerHeading}>
            <p className={styles.careerNumber}>Fiche 03</p>
            <div>
              <h4 id="basketball-honours-title">Sélections et palmarès</h4>
              <p>Faits validés et sourcés, du plus récent au plus ancien.</p>
            </div>
          </div>
          <div className={styles.honoursList}>
            {validatedHonours.map((honour) => (
              <article className={styles.honour} key={honour.id}>
                <div className={styles.honourTopline}>
                  <strong>{honour.period}</strong>
                  <span>{honourKindLabels[honour.kind]}</span>
                </div>
                <h5>{honour.fact}</h5>
                <dl className={styles.honourDetails}>
                  <div>
                    <dt>Équipe / sélection</dt>
                    <dd>{honour.teamSelection}</dd>
                  </div>
                  <div>
                    <dt>Catégorie</dt>
                    <dd>{honour.category}</dd>
                  </div>
                  <div>
                    <dt>Compétition</dt>
                    <dd>{honour.competition}</dd>
                  </div>
                </dl>
                {honour.kind === "selection" && honour.selectionParticipation ? (
                  <div className={styles.selectionProof}>
                    <span>
                      {honour.selectionParticipation === "participated"
                        ? "Participation effective"
                        : "Convocation"}
                    </span>
                    {honour.selectionParticipation === "participated"
                    && honour.confirmedSelectionCount !== null ? (
                        <strong>
                          {honour.confirmedSelectionCount}{" "}
                          {honour.confirmedSelectionCount === 1
                            ? "sélection confirmée"
                            : "sélections confirmées"}
                        </strong>
                      ) : null}
                  </div>
                ) : null}
                <p className={styles.honourSource}>
                  <strong>Source</strong> · {honour.source}
                </p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {data.gallery.length > 0 ? (
        <section className={styles.gallery} aria-labelledby="basketball-gallery-title">
          <div className={styles.careerHeading}>
            <p className={styles.careerNumber}>Fiche 04</p>
            <div>
              <h4 id="basketball-gallery-title">En images</h4>
              <p>Une sélection de moments du parcours.</p>
            </div>
          </div>
          <figure className={styles.galleryLead}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={data.gallery[0].url}
              alt={data.gallery[0].caption || `${data.athleteName} en images`}
            />
            {data.gallery[0].caption || data.gallery[0].credit ? (
              <figcaption>
                {data.gallery[0].caption ? <span>{data.gallery[0].caption}</span> : null}
                {data.gallery[0].credit ? <small>Crédit · {data.gallery[0].credit}</small> : null}
              </figcaption>
            ) : null}
          </figure>
          {data.gallery.length > 1 ? (
            <div className={styles.galleryGrid}>
              {data.gallery.slice(1).map((image) => (
                <figure key={image.visualId} className={styles.galleryItem}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.url}
                    alt={image.caption || `${data.athleteName} en images`}
                  />
                  {image.caption || image.credit ? (
                    <figcaption>
                      {image.caption ? <span>{image.caption}</span> : null}
                      {image.credit ? <small>Crédit · {image.credit}</small> : null}
                    </figcaption>
                  ) : null}
                </figure>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}
