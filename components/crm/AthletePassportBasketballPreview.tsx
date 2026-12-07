"use client";

import { useState, type ReactNode } from "react";
import styles from "@/components/crm/AthletePassportBasketballPreview.module.css";
import type {
  AthletePassportBasketballCareerValue,
  AthletePassportBasketballStats,
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportHonour,
  AthletePassportHonourKind,
} from "@/types/athlete-passport";

export type BasketballPassportSection = "profile" | "career" | "honours" | "gallery";

const sectionLabels: Record<BasketballPassportSection, string> = {
  profile: "Profil",
  career: "Carrière",
  honours: "Palmarès",
  gallery: "En images",
};

const femininePositionLabels: Record<string, string> = {
  "1": "Meneuse",
  "2": "Arrière",
  "3": "Ailière",
  "4": "Ailière forte",
  "5": "Pivot",
};

const honourKindLabels: Record<AthletePassportHonourKind, string> = {
  selection: "Sélection",
  team_title: "Titre collectif",
  individual_distinction: "Distinction individuelle",
};

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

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

const honourPeriodRank = (honour: AthletePassportHonour): number => {
  const years = honour.period.match(/\d{4}/g)?.map(Number) ?? [];
  return years.length > 0 ? Math.max(...years) : 0;
};

const chunk = <Item,>(items: Item[], size: number): Item[][] => {
  const chunks: Item[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};

const splitText = (value: string, maxLength: number): string[] => {
  const text = value.trim();
  if (!text) return [];
  const parts: string[] = [];
  let remaining = text;
  while (remaining.length > maxLength) {
    const candidate = remaining.slice(0, maxLength + 1);
    const boundary = Math.max(candidate.lastIndexOf("\n"), candidate.lastIndexOf(" "));
    const splitAt = boundary > maxLength * 0.6 ? boundary : maxLength;
    parts.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) parts.push(remaining);
  return parts;
};

const careerMetricText = (
  value: AthletePassportBasketballCareerValue | null,
): string | null => {
  if (!value) return null;
  return value.average ? `${value.total} · moy. ${value.average}` : value.total;
};

type HonourPageItem = {
  honour: AthletePassportHonour;
};
type CareerMetric = [label: string, value: string];

const emptyCrmReference: AthletePassportCrmProjectReference = {
  objective: "",
  longTerm: "",
  desiredAreas: "",
  heightWeight: "",
  birthDate: "",
};

type BirthDateParts = { year: number; month: number; day: number };

const readFullBirthDate = (value: string): BirthDateParts | null => {
  const cleaned = value.trim();
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(cleaned);
  const europeanMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+.*)?$/.exec(cleaned);
  const parts = isoMatch
    ? { year: Number(isoMatch[1]), month: Number(isoMatch[2]), day: Number(isoMatch[3]) }
    : europeanMatch
      ? {
          year: Number(europeanMatch[3]),
          month: Number(europeanMatch[2]),
          day: Number(europeanMatch[1]),
        }
      : null;
  if (!parts) return null;
  const parsed = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return parsed.getUTCFullYear() === parts.year
    && parsed.getUTCMonth() === parts.month - 1
    && parsed.getUTCDate() === parts.day
    ? parts
    : null;
};

export const basketballPassportAgeLabel = (
  birthDate: string,
  today = new Date(),
): string | null => {
  const cleaned = birthDate.trim();
  const yearOnly = /^(\d{4})$/.exec(cleaned);
  if (yearOnly) return `Génération ${yearOnly[1]}`;
  const parts = readFullBirthDate(cleaned);
  if (!parts) return null;
  let age = today.getUTCFullYear() - parts.year;
  const currentMonth = today.getUTCMonth() + 1;
  const currentDay = today.getUTCDate();
  if (
    currentMonth < parts.month
    || (currentMonth === parts.month && currentDay < parts.day)
  ) {
    age -= 1;
  }
  return age >= 0 ? `${age} ans` : null;
};

export const basketballPassportHeightLabel = (
  heightWeight: string,
): string | null => {
  const cleaned = heightWeight.replace(/~/g, "").trim();
  const centimetres = /(?:^|[^\d])(\d{2,3}(?:[.,]\d+)?)\s*cm\b/i.exec(cleaned);
  if (centimetres) {
    const height = Number(centimetres[1].replace(",", "."));
    return height >= 100 && height <= 250 ? `${height} cm` : null;
  }
  const metres = /(?:^|[^\d])([12])[.,](\d{1,2})\s*m\b/i.exec(cleaned);
  if (!metres) return null;
  const height = Number(metres[1]) * 100
    + Number(metres[2].padEnd(2, "0").slice(0, 2));
  return height >= 100 && height <= 250 ? `${height} cm` : null;
};

const hasVisibleProject = (data: AthletePassportData): boolean => {
  const project = data.sportingProject;
  return Boolean(
    project.availability.trim()
    || project.soughtProjects.trim()
    || project.education.trim()
    || project.diploma.trim()
    || project.languages.trim(),
  );
};

const paginateHonours = (honours: AthletePassportHonour[]): HonourPageItem[][] => {
  const pages: HonourPageItem[][] = [];
  let pageWeight = 0;
  for (const honour of honours) {
    const itemWeight =
      1
      + Math.ceil(honour.fact.length / 140)
      + Math.ceil(honour.competition.length / 90);
    const currentPage = pages.at(-1);
    if (!currentPage || currentPage.length >= 6 || pageWeight + itemWeight > 18) {
      pages.push([{ honour }]);
      pageWeight = itemWeight;
    } else {
      currentPage.push({ honour });
      pageWeight += itemWeight;
    }
  }
  return pages;
};

const careerMetrics = (summary: AthletePassportBasketballStats): CareerMetric[] => [
  ["Matchs", String(summary.career.games)],
  ["Minutes", careerMetricText(summary.career.minutes)],
  ["Points", careerMetricText(summary.career.points)],
  ["Rebonds", careerMetricText(summary.career.rebounds)],
  ["Passes", careerMetricText(summary.career.assists)],
  ["Interceptions", careerMetricText(summary.career.steals)],
  ["Contres", careerMetricText(summary.career.blocks)],
  ["Tirs", careerMetricText(summary.career.fieldGoals)],
].filter((metric): metric is CareerMetric => Boolean(metric[1]));

const careerKeyMetric = (
  summary: AthletePassportBasketballStats,
): CareerMetric => {
  const preferred = [
    ["Points", summary.career.points],
    ["Minutes", summary.career.minutes],
    ["Rebonds", summary.career.rebounds],
    ["Passes", summary.career.assists],
  ] as const;
  for (const [label, value] of preferred) {
    if (!value) continue;
    if (label === "Points" && summary.career.games === 1) {
      return [label, `${value.total} point${value.total === "1" ? "" : "s"}`];
    }
    return [label, careerMetricText(value) ?? value.total];
  }
  return ["Matchs", String(summary.career.games)];
};

function Sheet({
  section,
  pageIndex,
  pageCount,
  onPrevious,
  onNext,
  children,
}: {
  section: BasketballPassportSection;
  pageIndex: number;
  pageCount: number;
  onPrevious: () => void;
  onNext: () => void;
  children: ReactNode;
}) {
  return (
    <article
      className={styles.sheet}
      data-passport-sheet={section}
      aria-label={`${sectionLabels[section]} · page ${pageIndex + 1} sur ${pageCount}`}
    >
      <header className={styles.sheetHeader}>
        <span>KLIQUE · Player Passport</span>
        <span>Privé</span>
      </header>
      <div className={styles.sheetBody}>{children}</div>
      <footer className={styles.sheetFooter}>
        <span>{sectionLabels[section]} · {pageIndex + 1}/{pageCount}</span>
        <div>
          <button
            type="button"
            onClick={onPrevious}
            disabled={pageIndex === 0}
            aria-label="Page précédente"
          >
            ←
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={pageIndex === pageCount - 1}
            aria-label="Page suivante"
          >
            →
          </button>
        </div>
      </footer>
    </article>
  );
}

function ProfileMainPage({
  data,
  presentation,
  crmReference,
  confirmedTeam,
  confirmedCompetition,
}: {
  data: AthletePassportData;
  presentation: string;
  crmReference: AthletePassportCrmProjectReference;
  confirmedTeam: string;
  confirmedCompetition: string;
}) {
  const hasMeasurements = data.wingspanCm !== null || data.standingReachCm !== null;
  const availability = data.sportingProject.availability.trim();
  const identityFacts = [
    basketballPassportAgeLabel(crmReference.birthDate),
    basketballPassportHeightLabel(crmReference.heightWeight),
    basketballPositionLabel(data.positionDiscipline),
  ].filter((value): value is string => Boolean(value));
  const team = confirmedTeam && confirmedTeam !== data.clubTeam ? confirmedTeam : "";
  return (
    <div className={styles.profilePage}>
      <div className={styles.profilePortrait}>
        {data.portraitUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.portraitUrl} alt={`Portrait de ${data.athleteName}`} />
        ) : (
          <div className={styles.portraitFallback}>{initials(data.athleteName)}</div>
        )}
        <div className={styles.profileIdentity}>
          <p>Profil basket</p>
          <h3>{data.athleteName}</h3>
          {identityFacts.length > 0 ? (
            <p className={styles.profileFacts}>{identityFacts.join(" · ")}</p>
          ) : null}
          {data.clubTeam ? <strong>{data.clubTeam}</strong> : null}
          {team ? <span>Équipe · {team}</span> : null}
          {confirmedCompetition ? <span>Compétition · {confirmedCompetition}</span> : null}
        </div>
      </div>
      <div className={styles.profileSummary}>
        <div className={styles.profileSummaryCopy}>
          {availability ? (
            <p className={styles.profileAvailability}>
              <span>Disponibilité</span>
              <strong>{availability}</strong>
            </p>
          ) : null}
          {presentation ? <p>{presentation}</p> : null}
        </div>
        {hasMeasurements ? (
          <dl className={styles.profileMeasurements}>
            {data.wingspanCm !== null ? (
              <div><dt>Envergure</dt><dd>{data.wingspanCm} cm</dd></div>
            ) : null}
            {data.standingReachCm !== null ? (
              <div><dt>Portée debout</dt><dd>{data.standingReachCm} cm</dd></div>
            ) : null}
          </dl>
        ) : null}
      </div>
    </div>
  );
}

function ProjectPage({
  data,
}: {
  data: AthletePassportData;
}) {
  const project = data.sportingProject;
  const details = [
    { label: "Formation", value: project.education.trim() },
    { label: "Diplôme obtenu ou prévu", value: project.diploma.trim() },
    { label: "Langues", value: project.languages.trim() },
  ].filter((entry) => entry.value);
  return (
    <div className={styles.projectPage}>
      <p className={styles.pageEyebrow}>Profil basket</p>
      <h3>Projet sportif</h3>
      <div className={styles.projectLead}>
        {project.soughtProjects.trim() ? (
          <div>
            <span>Projet recherché</span>
            <strong>{project.soughtProjects.trim()}</strong>
          </div>
        ) : null}
        {project.availability.trim() ? (
          <p>
            <span>Échéance / disponibilité</span>
            <strong>{project.availability.trim()}</strong>
          </p>
        ) : null}
      </div>
      {details.length > 0 ? (
        <dl>
          {details.map((entry) => (
          <div key={`${entry.label}-${entry.value}`}>
            <dt>{entry.label}</dt>
            <dd>{entry.value}</dd>
          </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

function CareerSinglePage({
  summary,
}: {
  summary: AthletePassportBasketballStats;
}) {
  const [keyLabel, keyValue] = careerKeyMetric(summary);
  const secondaryMetrics = careerMetrics(summary)
    .filter(([label]) => label !== keyLabel && label !== "Matchs");
  return (
    <div className={styles.careerPage}>
      <p className={styles.pageEyebrow}>Parcours documenté</p>
      <h3>Carrière</h3>
      <section className={styles.careerFeature}>
        <h4>{summary.club}</h4>
        <p>{summary.competition}</p>
        <div className={styles.careerKeyMetric}>
          <strong>{keyValue}</strong>
          <span>{keyLabel}</span>
        </div>
        <p className={styles.careerCoverage}>
          Sur {summary.coverageLabel} · {summary.competition} · {displaySeason(summary.season)}
        </p>
        {secondaryMetrics.length > 0 ? (
          <dl className={styles.careerFeatureMetrics}>
            {secondaryMetrics.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        ) : null}
      </section>
    </div>
  );
}

function CareerTablePage({
  summaries,
}: {
  summaries: AthletePassportBasketballStats[];
}) {
  return (
    <div className={styles.careerPage}>
      <p className={styles.pageEyebrow}>Parcours documenté</p>
      <h3>Carrière</h3>
      <div className={styles.careerTable}>
        <div className={styles.careerTableHeader} aria-hidden="true">
          <span>Saison</span>
          <span>Club et compétition</span>
          <span>Couverture</span>
          <span>Chiffres</span>
        </div>
        {summaries.map((summary) => (
          <section
            className={styles.careerTableRow}
            key={`${summary.season}-${summary.club}-${summary.competition}`}
          >
            <strong>{displaySeason(summary.season)}</strong>
            <div className={styles.careerTableIdentity}>
              <h4>{summary.club}</h4>
              <p>{summary.competition}</p>
            </div>
            <p className={styles.careerTableCoverage}>{summary.coverageLabel}</p>
            <dl className={styles.careerTableMetrics}>
              {careerMetrics(summary).map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}

function HonoursPage({
  items,
}: {
  items: HonourPageItem[];
}) {
  const periods = Array.from(new Set(items.map(({ honour }) => honour.period)));
  return (
    <div className={styles.honoursPage}>
      <p className={styles.pageEyebrow}>Sélections et distinctions</p>
      <h3>Palmarès</h3>
      <div className={styles.honourGroups}>
        {periods.map((period) => (
          <section key={period} className={styles.honourGroup}>
            <h4>{period}</h4>
            <div className={styles.honourTimeline}>
              {items.filter(({ honour }) => honour.period === period).map((item) => {
                const { honour } = item;
                return (
                  <article
                    key={`${honour.id}-${honour.fact}`}
                    className={styles.honourEntry}
                  >
                    <p className={styles.honourResult}>
                      <span>{honour.competition}</span>
                      <i aria-hidden="true">—</i>
                      <strong>{honour.fact}</strong>
                    </p>
                    <p>
                      {honour.teamSelection} · {honour.category} · {honourKindLabels[honour.kind]}
                    </p>
                    {honour.kind === "selection" && honour.selectionParticipation ? (
                      <p className={styles.honourProof}>
                        {honour.selectionParticipation === "participated"
                          ? "Participation effective"
                          : "Convocation"}
                        {honour.confirmedSelectionCount !== null
                          ? ` · ${honour.confirmedSelectionCount} sélection${honour.confirmedSelectionCount === 1 ? "" : "s"} confirmée${honour.confirmedSelectionCount === 1 ? "" : "s"}`
                          : ""}
                      </p>
                    ) : null}
                    <small>Source · {honour.source}</small>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function GalleryPage({
  data,
  images,
}: {
  data: AthletePassportData;
  images: AthletePassportData["gallery"];
}) {
  return (
    <div className={styles.galleryPage}>
      <p className={styles.pageEyebrow}>Sélection privée</p>
      <h3>En images</h3>
      <div className={styles.galleryPhotos} data-count={images.length}>
        {images.map((image, index) => (
          <figure key={image.visualId} className={index === 0 ? styles.galleryLead : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt={image.caption || `${data.athleteName} en images`} />
            {image.caption || image.credit ? (
              <figcaption>
                {image.caption ? <span>{image.caption}</span> : null}
                {image.credit ? <small>Crédit · {image.credit}</small> : null}
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
    </div>
  );
}

export function AthletePassportBasketballPreview({
  data,
  statistics,
  crmReference = emptyCrmReference,
  initialSection = "profile",
  initialPage = 0,
  onClose,
}: {
  data: AthletePassportData;
  statistics: AthletePassportBasketballStats[];
  crmReference?: AthletePassportCrmProjectReference;
  initialSection?: BasketballPassportSection;
  initialPage?: number;
  onClose?: () => void;
}) {
  const validatedHonours = data.honours
    .filter((honour) => honour.status === "validated")
    .sort((left, right) => {
      const periodDifference = honourPeriodRank(right) - honourPeriodRank(left);
      if (periodDifference !== 0) return periodDifference;
      return right.period.localeCompare(left.period, "fr");
    });
  const latestStatistics = statistics[0];
  const profilePages: ReactNode[] = [
    <ProfileMainPage
      key="profile-main"
      data={data}
      presentation={data.shortPresentation.trim()}
      crmReference={crmReference}
      confirmedTeam={latestStatistics?.club.trim() ?? ""}
      confirmedCompetition={latestStatistics?.competition.trim() ?? ""}
    />,
    ...(hasVisibleProject(data)
      ? [<ProjectPage key="profile-project" data={data} />]
      : []),
  ];
  const pagesBySection: Record<BasketballPassportSection, ReactNode[]> = {
    profile: profilePages,
    career: statistics.length === 1
      ? [<CareerSinglePage key="career-single" summary={statistics[0]} />]
      : chunk(statistics, 3).map((summaries, index) => (
          <CareerTablePage key={`career-${index}`} summaries={summaries} />
        )),
    honours: paginateHonours(validatedHonours).map((items, index) => (
      <HonoursPage key={`honours-${index}`} items={items} />
    )),
    gallery: chunk(data.gallery, 3).map((images, index) => (
      <GalleryPage key={`gallery-${index}`} data={data} images={images} />
    )),
  };
  const availableSections = (Object.keys(pagesBySection) as BasketballPassportSection[])
    .filter((section) => pagesBySection[section].length > 0);
  const [requestedSection, setRequestedSection] = useState(initialSection);
  const [pageIndex, setPageIndex] = useState(initialPage);
  const activeSection = availableSections.includes(requestedSection)
    ? requestedSection
    : "profile";
  const pages = pagesBySection[activeSection];
  const activePageIndex = Math.min(pageIndex, pages.length - 1);

  const selectSection = (section: BasketballPassportSection) => {
    setRequestedSection(section);
    setPageIndex(0);
  };

  return (
    <section className={styles.viewer} aria-label={`Passport basket de ${data.athleteName}`}>
      <div className={styles.viewerToolbar}>
        <button type="button" onClick={onClose}>← Retour à l’éditeur</button>
        <nav aria-label="Fiches du Player Passport">
          {availableSections.map((section) => (
            <button
              type="button"
              key={section}
              onClick={() => selectSection(section)}
              aria-current={section === activeSection ? "page" : undefined}
            >
              {sectionLabels[section]}
            </button>
          ))}
        </nav>
      </div>
      <Sheet
        section={activeSection}
        pageIndex={activePageIndex}
        pageCount={pages.length}
        onPrevious={() => setPageIndex((current) => Math.max(0, current - 1))}
        onNext={() => setPageIndex((current) => Math.min(pages.length - 1, current + 1))}
      >
        {pages[activePageIndex]}
      </Sheet>
    </section>
  );
}
