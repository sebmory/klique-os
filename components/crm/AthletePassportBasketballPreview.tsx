"use client";

import { useEffect, useState, type ReactNode } from "react";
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

type HonourPageItem = {
  honour: AthletePassportHonour;
};
type CareerMetric = {
  label: string;
  total: string;
  average: string | null;
};

type CareerPage = {
  season: string;
  summaries: AthletePassportBasketballStats[];
  continuation: boolean;
};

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

const careerMetric = (
  label: string,
  value: AthletePassportBasketballCareerValue | null,
): CareerMetric | null => value
  ? { label, total: value.total, average: value.average }
  : null;

const careerMetrics = (summary: AthletePassportBasketballStats): CareerMetric[] => [
  { label: "Matchs", total: String(summary.career.games), average: null },
  careerMetric("Minutes", summary.career.minutes),
  careerMetric("Points", summary.career.points),
  careerMetric("Rebonds", summary.career.rebounds),
  careerMetric("Passes", summary.career.assists),
  careerMetric("Interceptions", summary.career.steals),
  careerMetric("Contres", summary.career.blocks),
  careerMetric("Tirs", summary.career.fieldGoals),
].filter((metric): metric is CareerMetric => metric !== null);

const paginateCareer = (
  statistics: AthletePassportBasketballStats[],
): CareerPage[] => {
  const seasons = new Map<string, AthletePassportBasketballStats[]>();
  for (const summary of statistics) {
    seasons.set(summary.season, [...(seasons.get(summary.season) ?? []), summary]);
  }
  const pages: CareerPage[] = [];
  for (const [season, summaries] of seasons) {
    let pageSummaries: AthletePassportBasketballStats[] = [];
    let pageWeight = 0;
    for (const summary of summaries) {
      const metricCount = careerMetrics(summary).length;
      const summaryWeight = 5 + Math.ceil(metricCount * 1.1);
      if (pageSummaries.length > 0 && pageWeight + summaryWeight > 20) {
        pages.push({
          season,
          summaries: pageSummaries,
          continuation: pages.some((page) => page.season === season),
        });
        pageSummaries = [];
        pageWeight = 0;
      }
      pageSummaries.push(summary);
      pageWeight += summaryWeight;
    }
    if (pageSummaries.length > 0) {
      pages.push({
        season,
        summaries: pageSummaries,
        continuation: pages.some((page) => page.season === season),
      });
    }
  }
  return pages;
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
      <div className={styles.sheetBody} data-passport-scroll>{children}</div>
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
  const projectTitle = project.soughtProjects.trim();
  const education = [
    project.education.trim(),
    project.diploma.trim(),
  ].filter(Boolean).join("\n");
  const details = [
    { label: "Formation et diplôme", value: education },
    { label: "Langues", value: project.languages.trim() },
  ].filter((entry) => entry.value);
  return (
    <div className={styles.projectPage}>
      <p className={styles.pageEyebrow}>Profil basket · Projet sportif</p>
      <h3>{projectTitle || "Projet sportif"}</h3>
      {project.availability.trim() ? (
        <p className={styles.projectAvailability}>
          <span>Disponibilité</span>
          <strong>{project.availability.trim()}</strong>
        </p>
      ) : null}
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

function CareerSeasonPage({
  season,
  summaries,
  continuation,
}: {
  season: string;
  summaries: AthletePassportBasketballStats[];
  continuation: boolean;
}) {
  return (
    <div className={styles.careerPage}>
      <p className={styles.pageEyebrow}>
        {continuation ? "Parcours documenté · suite" : "Parcours documenté"}
      </p>
      <div className={styles.careerHeading}>
        <h3>Carrière</h3>
        <strong>{displaySeason(season)}</strong>
      </div>
      <div className={styles.careerSeason}>
        {summaries.map((summary) => (
          <section
            className={styles.careerSeasonEntry}
            key={`${summary.season}-${summary.club}-${summary.competition}`}
          >
            <header>
              <h4>{summary.club}</h4>
              <p>{summary.competition}</p>
              <span>{summary.coverageLabel}</span>
            </header>
            <dl className={styles.careerMetrics}>
              {careerMetrics(summary).map((metric) => (
                <div key={metric.label}>
                  <dt>{metric.label}</dt>
                  <dd>
                    <strong>{metric.total}</strong>
                    {metric.average ? <span>Moy. {metric.average}</span> : null}
                  </dd>
                </div>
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
                      {[
                        honour.teamSelection,
                        honour.category,
                        honour.kind === "team_title" ? "" : honourKindLabels[honour.kind],
                      ].filter(Boolean).join(" · ")}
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
    career: paginateCareer(statistics).map((page, index) => (
      <CareerSeasonPage
        key={`career-${page.season}-${index}`}
        season={page.season}
        summaries={page.summaries}
        continuation={page.continuation}
      />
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
  const [exporting, setExporting] = useState<"pdf" | "png" | null>(null);
  const [exportError, setExportError] = useState("");
  const activeSection = availableSections.includes(requestedSection)
    ? requestedSection
    : "profile";
  const pages = pagesBySection[activeSection];
  const activePageIndex = Math.min(pageIndex, pages.length - 1);

  const selectSection = (section: BasketballPassportSection) => {
    setRequestedSection(section);
    setPageIndex(0);
  };

  const exportPassport = async (format: "pdf" | "png") => {
    setExporting(format);
    setExportError("");
    try {
      const exporter = await import("@/lib/athlete-passports/basketball-passport-export");
      const input = {
        data,
        statistics,
        crmReference,
        exportedAt: new Date(),
      };
      if (format === "pdf") {
        await exporter.downloadBasketballPassportPdf(input);
      } else {
        await exporter.downloadBasketballPassportPng(input, {
          section: activeSection,
          pageIndex: activePageIndex,
        });
      }
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : "Impossible de générer l’export du Player Passport.",
      );
    } finally {
      setExporting(null);
    }
  };

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  return (
    <section
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={`Passport basket de ${data.athleteName}`}
    >
      <div className={styles.viewerToolbar}>
        <div className={styles.viewerActions}>
          <button type="button" onClick={onClose} autoFocus>Fermer le Passport</button>
          <button
            type="button"
            onClick={() => void exportPassport("pdf")}
            disabled={exporting !== null}
          >
            {exporting === "pdf" ? "Création du PDF…" : "PDF complet"}
          </button>
          <button
            type="button"
            onClick={() => void exportPassport("png")}
            disabled={exporting !== null}
          >
            {exporting === "png" ? "Création du PNG…" : "PNG de cette fiche"}
          </button>
        </div>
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
        {exportError ? <p className={styles.exportError} role="alert">{exportError}</p> : null}
      </div>
      <div className={styles.sheetStage}>
        <Sheet
          key={`${activeSection}-${activePageIndex}`}
          section={activeSection}
          pageIndex={activePageIndex}
          pageCount={pages.length}
          onPrevious={() => setPageIndex((current) => Math.max(0, current - 1))}
          onNext={() => setPageIndex((current) => Math.min(pages.length - 1, current + 1))}
        >
          {pages[activePageIndex]}
        </Sheet>
      </div>
    </section>
  );
}
