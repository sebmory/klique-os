import styles from "@/components/crm/AthletePassportBasketballPreview.module.css";
import type {
  AthletePassportBasketballStats,
  AthletePassportData,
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

export function AthletePassportBasketballPreview({
  data,
  statistics,
}: {
  data: AthletePassportData;
  statistics: AthletePassportBasketballStats[];
}) {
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

      {statistics.map((summary) => {
        const games = summary.stats.find((stat) => stat.key === "gamesPlayed");
        const points = summary.stats.find((stat) => stat.key === "pointsPerGame");
        const isSingleDocumentedMatch = games?.value === "1";
        const detailStats = isSingleDocumentedMatch
          ? summary.stats.filter(
              (stat) => stat.key !== "gamesPlayed" && stat.key !== "pointsPerGame",
            )
          : summary.stats;

        return (
          <div
            className={styles.statistics}
            key={`${summary.season}-${summary.competition}`}
            data-passport-statistics
          >
            {isSingleDocumentedMatch && points ? (
              <div className={styles.singleMatch}>
                <h4 className={styles.statisticsTitle}>Stats clés</h4>
                <p className={styles.featuredPoints}>
                  <strong>{points.value}</strong>
                  <span>{points.value === "1" ? "point" : "points"}</span>
                </p>
                <p className={styles.singleMatchContext}>
                  Sur 1 match documenté · {summary.competition} · {displaySeason(summary.season)}
                </p>
              </div>
            ) : (
              <div className={styles.statisticsHeader}>
                <div>
                  <h4 className={styles.statisticsTitle}>Stats clés</h4>
                  <p className={styles.statisticsSummary}>{summary.summary}</p>
                </div>
                <p className={styles.context}>
                  {summary.competition} · {displaySeason(summary.season)}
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
        );
      })}
    </section>
  );
}
