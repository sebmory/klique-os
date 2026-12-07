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
        <div className={styles.content}>
          <div>
            <p className={styles.eyebrow}>Profil basket</p>
            <h3 className={styles.name}>{data.athleteName}</h3>
            <div className={styles.identity}>
              <p className={styles.club}>{data.clubTeam}</p>
              <p className={styles.position}>{data.positionDiscipline}</p>
            </div>
          </div>
          <p className={styles.presentation}>{data.shortPresentation}</p>
        </div>
      </div>

      {statistics.map((summary) => (
        <div
          className={styles.statistics}
          key={`${summary.season}-${summary.competition}`}
          data-passport-statistics
        >
          <div className={styles.statisticsHeader}>
            <h4 className={styles.statisticsTitle}>Stats clés</h4>
            <p className={styles.context}>{summary.competition} · {summary.season}</p>
          </div>
          <div className={styles.statGrid}>
            {summary.stats.map((stat) => (
              <div className={styles.stat} key={stat.key}>
                <strong className={styles.statValue}>{stat.value}</strong>
                <span className={styles.statLabel}>{stat.label}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
