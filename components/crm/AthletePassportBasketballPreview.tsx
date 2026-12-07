"use client";

import { useState, type ReactNode } from "react";
import styles from "@/components/crm/AthletePassportBasketballPreview.module.css";
import type {
  AthletePassportBasketballCareerValue,
  AthletePassportBasketballStats,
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

const displayDate = (date: string): string => {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
};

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

type ProjectEntry = { label: string; value: string };
type HonourPageItem = {
  honour: AthletePassportHonour;
};
type CareerMetric = [label: string, value: string];

const projectEntries = (data: AthletePassportData): ProjectEntry[] => {
  const project = data.sportingProject;
  const entries: ProjectEntry[] = [];
  for (const [index, value] of splitText(project.soughtProjects, 220).entries()) {
    entries.push({
      label: index === 0 ? "Projets recherchés" : "Projets recherchés · suite",
      value,
    });
  }
  if (project.education) entries.push({ label: "Formation", value: project.education });
  if (project.diploma) entries.push({ label: "Diplôme obtenu ou prévu", value: project.diploma });
  if (project.languages) entries.push({ label: "Langues", value: project.languages });
  if (project.source) entries.push({ label: "Source", value: project.source });
  if (project.confirmedAt) {
    entries.push({ label: "Confirmation", value: displayDate(project.confirmedAt) });
  }
  return entries;
};

const paginateProjectEntries = (entries: ProjectEntry[]): ProjectEntry[][] => {
  const pages: ProjectEntry[][] = [];
  for (const entry of entries) {
    const current = pages.at(-1);
    const currentLength = current?.reduce((total, item) => total + item.value.length, 0) ?? 0;
    if (!current || current.length >= 2 || currentLength + entry.value.length > 260) {
      pages.push([entry]);
    } else {
      current.push(entry);
    }
  }
  return pages;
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
}: {
  data: AthletePassportData;
  presentation: string;
}) {
  const hasMeasurements = data.wingspanCm !== null || data.standingReachCm !== null;
  const availability = data.sportingProject.availability.trim();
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
          <strong>{data.clubTeam}</strong>
          <span>{basketballPositionLabel(data.positionDiscipline)}</span>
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

function TextContinuationPage({
  title,
  text,
}: {
  title: string;
  text: string;
}) {
  return (
    <div className={styles.textPage}>
      <p className={styles.pageEyebrow}>Profil basket</p>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function ProjectPage({
  entries,
}: {
  entries: ProjectEntry[];
}) {
  return (
    <div className={styles.projectPage}>
      <p className={styles.pageEyebrow}>Profil basket</p>
      <h3>Projet sportif</h3>
      <dl>
        {entries.map((entry) => (
          <div key={`${entry.label}-${entry.value}`}>
            <dt>{entry.label}</dt>
            <dd>{entry.value}</dd>
          </div>
        ))}
      </dl>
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
  initialSection = "profile",
  initialPage = 0,
  onClose,
}: {
  data: AthletePassportData;
  statistics: AthletePassportBasketballStats[];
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
  const presentationParts = splitText(data.shortPresentation, 180);
  const profilePages: ReactNode[] = [
    <ProfileMainPage
      key="profile-main"
      data={data}
      presentation={presentationParts[0] ?? ""}
    />,
    ...presentationParts.slice(1).map((text, index) => (
      <TextContinuationPage
        key={`profile-presentation-${index}`}
        title={`Présentation${index === 0 ? " · suite" : ` · suite ${index + 2}`}`}
        text={text}
      />
    )),
    ...paginateProjectEntries(projectEntries(data)).map((entries, index) => (
      <ProjectPage key={`profile-project-${index}`} entries={entries} />
    )),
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
