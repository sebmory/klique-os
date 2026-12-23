import type {
  AthletePassportBasketballStats,
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportGalleryItem,
  AthletePassportHonour,
  AthletePassportNationality,
} from "@/types/athlete-passport";
import {
  buildBasketballCareerPath,
  paginateBasketballCareerPath,
  type BasketballCareerPathStage,
} from "@/lib/athlete-passports/basketball-career-path";
import { nationalityFlagSvg } from "@/lib/athlete-passports/nationalities";

export type BasketballPassportExportSection =
  | "profile"
  | "career"
  | "performance"
  | "honours"
  | "gallery";

export type BasketballPassportExportInput = {
  data: AthletePassportData;
  statistics: AthletePassportBasketballStats[];
  crmReference: AthletePassportCrmProjectReference;
  exportedAt?: Date;
};

type ExportDetail = {
  label: string;
  lines: string[];
};

type ExportHonour = Pick<
  AthletePassportHonour,
  | "kind"
  | "period"
  | "teamSelection"
  | "category"
  | "competition"
  | "fact"
  | "selectionParticipation"
  | "confirmedSelectionCount"
>;

type ExportGalleryImage = Pick<AthletePassportGalleryItem, "url" | "caption" | "credit">;

type ExportPageBase = {
  section: BasketballPassportExportSection;
  sourcePageIndex: number;
  sectionPageNumber: number;
  sectionPageCount: number;
  exportedAtLabel: string;
};

export type BasketballPassportExportPage = ExportPageBase & (
  | {
      kind: "profile-main";
      athleteName: string;
      clubTeam: string;
      facts: string;
      confirmedTeam: string;
      confirmedCompetition: string;
      portraitUrl: string | null;
      nationalities: AthletePassportNationality[];
      presentationLines: string[];
      measurements: ExportDetail[];
    }
  | {
      kind: "profile-continuation";
      athleteName: string;
      presentationLines: string[];
    }
  | {
      kind: "project";
      titleLines: string[];
      details: ExportDetail[];
    }
  | {
      kind: "career-path";
      continuation: boolean;
      stages: BasketballCareerPathStage[];
      hasPartialCoverage: boolean;
    }
  | {
      kind: "career";
      season: string;
      continuation: boolean;
      summaries: AthletePassportBasketballStats[];
    }
  | {
      kind: "honours";
      continuation: boolean;
      honours: ExportHonour[];
    }
  | {
      kind: "gallery";
      images: ExportGalleryImage[];
    }
);

type BasketballPassportExportPageDraft =
  BasketballPassportExportPage extends infer Page
    ? Page extends BasketballPassportExportPage
      ? Omit<Page, "sectionPageNumber" | "sectionPageCount">
      : never
    : never;

type TextRun = {
  text: string;
  x: number;
  baselineY: number;
  size: number;
  bold: boolean;
  href?: string;
};

type LinkRun = {
  href: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type RenderedPage = {
  canvas: HTMLCanvasElement;
  textRuns: TextRun[];
  linkRuns: LinkRun[];
};

const pageWidth = 1200;
const pageHeight = 1500;
const pageBottom = 1390;
const sectionLabels: Record<BasketballPassportExportSection, string> = {
  profile: "Profil",
  career: "Carrière",
  performance: "Performances",
  honours: "Palmarès",
  gallery: "Médias",
};

const honourKindLabels: Record<ExportHonour["kind"], string> = {
  selection: "Sélection",
  team_title: "Titre collectif",
  individual_distinction: "Distinction individuelle",
};

const emptyCrmReference: AthletePassportCrmProjectReference = {
  objective: "",
  longTerm: "",
  desiredAreas: "",
  heightWeight: "",
  birthDate: "",
};

const initials = (name: string): string => name
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0]?.toUpperCase() ?? "")
  .join("");

const slugify = (value: string): string => value
  .normalize("NFKD")
  .replace(/\p{Diacritic}/gu, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "")
  || "athlete";

const formatDate = (date: Date): string => new Intl.DateTimeFormat("fr-CH", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
}).format(date);

const displaySeason = (season: string): string =>
  season.replace(/(\d{4})-(\d{4})/, "$1–$2");

const positionLabel = (value: string): string => {
  const positions = value
    .split(/\s*[,;/]\s*/)
    .map((part) => part.trim())
    .filter((part) => /^[1-5]$/.test(part));
  return positions.length > 0
    ? `${positions.length === 1 ? "Poste" : "Postes"} ${positions.join(" · ")}`
    : value.trim();
};

const ageLabel = (birthDate: string, today: Date): string => {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(birthDate.trim());
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  let age = today.getUTCFullYear() - year;
  if (
    today.getUTCMonth() + 1 < month
    || (today.getUTCMonth() + 1 === month && today.getUTCDate() < day)
  ) {
    age -= 1;
  }
  return age >= 0 ? `${age} ans` : "";
};

const heightLabel = (value: string): string => {
  const centimetres = /(?:^|[^\d])(\d{2,3}(?:[.,]\d+)?)\s*cm\b/i.exec(value);
  if (centimetres) return `${centimetres[1].replace(",", ".")} cm`;
  const metres = /(?:^|[^\d])([12])[.,](\d{1,2})\s*m\b/i.exec(value);
  if (!metres) return "";
  return `${Number(metres[1]) * 100 + Number(metres[2].padEnd(2, "0").slice(0, 2))} cm`;
};

const wrapText = (value: string, maxCharacters: number): string[] => {
  const paragraphs = value.replace(/\r/g, "").split("\n");
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (lines.length > 0) lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const fragments = word.length > maxCharacters
        ? word.match(new RegExp(`.{1,${maxCharacters}}`, "g")) ?? [word]
        : [word];
      for (const fragment of fragments) {
        const candidate = line ? `${line} ${fragment}` : fragment;
        if (candidate.length <= maxCharacters) {
          line = candidate;
        } else {
          if (line) lines.push(line);
          line = fragment;
        }
      }
    }
    if (line) lines.push(line);
  }
  return lines;
};

const chunk = <Item,>(items: Item[], size: number): Item[][] => {
  const chunks: Item[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};

const paginateCareer = (
  statistics: AthletePassportBasketballStats[],
): Array<{ season: string; summaries: AthletePassportBasketballStats[]; continuation: boolean }> => {
  const seasons = new Map<string, AthletePassportBasketballStats[]>();
  for (const summary of statistics) {
    seasons.set(summary.season, [...(seasons.get(summary.season) ?? []), summary]);
  }
  const pages: Array<{
    season: string;
    summaries: AthletePassportBasketballStats[];
    continuation: boolean;
  }> = [];
  for (const [season, summaries] of seasons) {
    let pageSummaries: AthletePassportBasketballStats[] = [];
    let pageWeight = 0;
    for (const summary of summaries) {
      const metricCount = 1 + [
        summary.career.minutes,
        summary.career.points,
        summary.career.rebounds,
        summary.career.assists,
        summary.career.steals,
        summary.career.blocks,
        summary.career.fieldGoals,
        summary.career.twoPoints,
        summary.career.threePoints,
        summary.career.freeThrows,
      ].filter(Boolean).length;
      const summaryWeight = 4 + Math.ceil(metricCount / 4) * 3;
      if (pageSummaries.length > 0 && pageWeight + summaryWeight > 22) {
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

const paginateHonoursForViewer = (honours: AthletePassportHonour[]): AthletePassportHonour[][] => {
  const pages: AthletePassportHonour[][] = [];
  let pageWeight = 0;
  for (const honour of honours) {
    const itemWeight =
      1
      + Math.ceil(honour.fact.length / 140)
      + Math.ceil(honour.competition.length / 90);
    const currentPage = pages.at(-1);
    if (!currentPage || currentPage.length >= 6 || pageWeight + itemWeight > 18) {
      pages.push([honour]);
      pageWeight = itemWeight;
    } else {
      currentPage.push(honour);
      pageWeight += itemWeight;
    }
  }
  return pages;
};

const splitHonoursForExport = (honours: AthletePassportHonour[]): AthletePassportHonour[][] => {
  const pages: AthletePassportHonour[][] = [];
  let current: AthletePassportHonour[] = [];
  let usedLines = 0;
  for (const honour of honours) {
    const lines =
      wrapText(honour.competition, 34).length
      + wrapText(honour.fact, 48).length
      + (honour.kind === "selection" && honour.selectionParticipation ? 4 : 3);
    if (current.length > 0 && usedLines + lines > 22) {
      pages.push(current);
      current = [];
      usedLines = 0;
    }
    current.push(honour);
    usedLines += lines;
  }
  if (current.length > 0) pages.push(current);
  return pages;
};

const splitDetails = (details: ExportDetail[]): ExportDetail[][] => {
  const pages: ExportDetail[][] = [];
  let current: ExportDetail[] = [];
  let usedLines = 0;
  for (const detail of details) {
    const parts = chunk(detail.lines.length > 0 ? detail.lines : [""], 14);
    for (const [partIndex, lines] of parts.entries()) {
      const next = {
        label: partIndex === 0 ? detail.label : `${detail.label} · suite`,
        lines,
      };
      const lineCount = lines.length + 2;
      if (current.length > 0 && usedLines + lineCount > 23) {
        pages.push(current);
        current = [];
        usedLines = 0;
      }
      current.push(next);
      usedLines += lineCount;
    }
  }
  if (current.length > 0) pages.push(current);
  return pages;
};

export const buildBasketballPassportExportPages = ({
  data,
  statistics,
  crmReference = emptyCrmReference,
  exportedAt = new Date(),
}: BasketballPassportExportInput): BasketballPassportExportPage[] => {
  const pages: BasketballPassportExportPageDraft[] = [];
  const exportedAtLabel = formatDate(exportedAt);
  const latestStatistics = statistics[0];
  const facts = [
    ageLabel(crmReference.birthDate, exportedAt),
    heightLabel(crmReference.heightWeight),
    data.weightKg ? `${data.weightKg} kg` : "",
    positionLabel(data.positionDiscipline),
  ].filter(Boolean).join(" · ");
  const presentationLines = wrapText(data.shortPresentation.trim(), 68);
  const measurements = [
    data.wingspanCm === null
      ? null
      : { label: "Envergure", lines: [`${data.wingspanCm} cm`] },
    data.standingReachCm === null
      ? null
      : { label: "Portée debout", lines: [`${data.standingReachCm} cm`] },
  ].filter((entry): entry is ExportDetail => entry !== null);
  const mainPresentation = presentationLines.slice(0, 9);
  pages.push({
    kind: "profile-main",
    section: "profile",
    sourcePageIndex: 0,
    exportedAtLabel,
    athleteName: data.athleteName.trim(),
    clubTeam: data.clubTeam.trim(),
    facts,
    confirmedTeam: latestStatistics?.club.trim() ?? "",
    confirmedCompetition: latestStatistics?.competition.trim() ?? "",
    portraitUrl: data.portraitUrl,
    nationalities: crmReference.nationalities ?? [],
    presentationLines: mainPresentation,
    measurements,
  });
  for (const lines of chunk(presentationLines.slice(mainPresentation.length), 25)) {
    pages.push({
      kind: "profile-continuation",
      section: "profile",
      sourcePageIndex: 0,
      exportedAtLabel,
      athleteName: data.athleteName.trim(),
      presentationLines: lines,
    });
  }

  const project = data.sportingProject;
  const projectDetails = [
    { label: "Projet recherché", value: project.soughtProjects },
    { label: "Disponibilité", value: project.availability },
    { label: "Formation", value: project.education },
    { label: "Diplôme", value: project.diploma },
    { label: "Langues", value: project.languages },
  ]
    .map(({ label, value }) => ({ label, lines: wrapText(value.trim(), 58) }))
    .filter(({ lines }) => lines.length > 0);
  if (project.soughtProjects.trim() || projectDetails.length > 0) {
    const detailPages = splitDetails(projectDetails);
    for (const [index, details] of (detailPages.length > 0 ? detailPages : [[]]).entries()) {
      pages.push({
        kind: "project",
        section: "profile",
        sourcePageIndex: 1,
        exportedAtLabel,
        titleLines: wrapText(index === 0 ? "Projet sportif" : "Projet sportif · suite", 34),
        details,
      });
    }
  }

  const careerPathPages = paginateBasketballCareerPath(buildBasketballCareerPath(statistics));
  const hasPartialCareerCoverage = statistics.some((summary) => (
    summary.sourceCoverage === "partial" || summary.sourceCoverage === "unverified"
  ));
  for (const [sourcePageIndex, page] of careerPathPages.entries()) {
    pages.push({
      kind: "career-path",
      section: "career",
      sourcePageIndex,
      exportedAtLabel,
      hasPartialCoverage: hasPartialCareerCoverage,
      ...page,
    });
  }
  for (const [pageIndex, page] of paginateCareer(statistics).entries()) {
    pages.push({
      kind: "career",
      section: "performance",
      sourcePageIndex: pageIndex,
      exportedAtLabel,
      ...page,
    });
  }

  const validatedHonours = data.honours
    .filter((honour) => honour.status === "validated")
    .sort((left, right) => right.period.localeCompare(left.period, "fr"));
  for (const [sourcePageIndex, viewerPage] of paginateHonoursForViewer(validatedHonours).entries()) {
    const exportPages = splitHonoursForExport(viewerPage);
    for (const [continuationIndex, honours] of exportPages.entries()) {
      pages.push({
        kind: "honours",
        section: "honours",
        sourcePageIndex,
        exportedAtLabel,
        continuation: continuationIndex > 0,
        honours: honours.map((honour) => ({
          kind: honour.kind,
          period: honour.period,
          teamSelection: honour.teamSelection,
          category: honour.category,
          competition: honour.competition,
          fact: honour.fact,
          selectionParticipation: honour.selectionParticipation,
          confirmedSelectionCount: honour.confirmedSelectionCount,
        })),
      });
    }
  }

  for (const [sourcePageIndex, images] of chunk(data.gallery, 3).entries()) {
    pages.push({
      kind: "gallery",
      section: "gallery",
      sourcePageIndex,
      exportedAtLabel,
      images: images.map(({ url, caption, credit }) => ({ url, caption, credit })),
    });
  }

  return pages.map((page) => {
    const sectionPages = pages.filter((candidate) => candidate.section === page.section);
    return {
      ...page,
      sectionPageNumber: sectionPages.indexOf(page) + 1,
      sectionPageCount: sectionPages.length,
    } as BasketballPassportExportPage;
  });
};

export const selectBasketballPassportExportPages = (
  pages: BasketballPassportExportPage[],
  current: { section: BasketballPassportExportSection; pageIndex: number },
): BasketballPassportExportPage[] => pages.filter(
  (page) => page.section === current.section && page.sourcePageIndex === current.pageIndex,
);

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

const loadImage = async (url: string): Promise<ImageBitmap> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Impossible de charger une photo du Passport (${response.status}).`);
  }
  const blob = await response.blob();
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new Error("Une photo du Passport ne peut pas être intégrée à l’export.");
  }
};

const loadSvgImage = async (svg: string): Promise<HTMLImageElement> => new Promise(
  (resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Un drapeau ne peut pas être intégré à l’export."));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  },
);

const drawCoverImage = (
  context: CanvasRenderingContext2D,
  image: ImageBitmap,
  x: number,
  y: number,
  width: number,
  height: number,
) => {
  const scale = Math.max(width / image.width, height / image.height);
  const renderedWidth = image.width * scale;
  const renderedHeight = image.height * scale;
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  context.drawImage(
    image,
    x + (width - renderedWidth) / 2,
    y + (height - renderedHeight) / 2,
    renderedWidth,
    renderedHeight,
  );
  context.restore();
};

const renderExportPage = async (
  page: BasketballPassportExportPage,
  pixelRatio: number,
): Promise<RenderedPage> => {
  const canvas = document.createElement("canvas");
  canvas.width = pageWidth * pixelRatio;
  canvas.height = pageHeight * pixelRatio;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Le moteur graphique du navigateur est indisponible.");
  context.scale(pixelRatio, pixelRatio);
  context.textBaseline = "alphabetic";
  const textRuns: TextRun[] = [];
  const linkRuns: LinkRun[] = [];
  const setFont = (size: number, bold: boolean) => {
    context.font = `${bold ? 900 : 700} ${size}px "Arial Narrow", Arial, sans-serif`;
  };
  const wrapMeasuredText = (
    value: string,
    maxWidth: number,
    size: number,
    bold = false,
  ): string[] => {
    setFont(size, bold);
    const lines: string[] = [];
    for (const paragraph of value.replace(/\r/g, "").split("\n")) {
      const words = paragraph.trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        if (lines.length > 0) lines.push("");
        continue;
      }
      let line = "";
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (context.measureText(candidate).width <= maxWidth) {
          line = candidate;
          continue;
        }
        if (line) {
          lines.push(line);
          line = "";
        }
        if (context.measureText(word).width <= maxWidth) {
          line = word;
          continue;
        }
        let fragment = "";
        for (const character of Array.from(word)) {
          const nextFragment = `${fragment}${character}`;
          if (fragment && context.measureText(nextFragment).width > maxWidth) {
            lines.push(fragment);
            fragment = character;
          } else {
            fragment = nextFragment;
          }
        }
        line = fragment;
      }
      if (line) lines.push(line);
    }
    return lines;
  };
  const drawText = (
    text: string,
    x: number,
    baselineY: number,
    size: number,
    options: { bold?: boolean; color?: string; href?: string; align?: CanvasTextAlign } = {},
  ) => {
    if (!text) return;
    const bold = options.bold ?? false;
    setFont(size, bold);
    context.fillStyle = options.color ?? "#11100d";
    context.textAlign = options.align ?? "left";
    context.fillText(text, x, baselineY);
    const measuredWidth = context.measureText(text).width;
    const runX = options.align === "right" ? x - measuredWidth : x;
    textRuns.push({ text, x: runX, baselineY, size, bold, href: options.href });
    if (options.href && isHttpUrl(options.href)) {
      linkRuns.push({
        href: options.href,
        x: runX,
        y: baselineY - size,
        width: measuredWidth,
        height: size * 1.25,
      });
    }
  };
  const drawLines = (
    lines: string[],
    x: number,
    startY: number,
    size: number,
    lineHeight: number,
    options?: { bold?: boolean; color?: string },
  ): number => {
    lines.forEach((line, index) => drawText(line, x, startY + index * lineHeight, size, options));
    return startY + lines.length * lineHeight;
  };
  const drawLabel = (label: string, x: number, y: number) => {
    drawText(label.toUpperCase(), x, y, 18, { bold: true, color: "#68645b" });
  };
  const drawNationalities = async (
    nationalities: AthletePassportNationality[],
    x: number,
    y: number,
    maxWidth: number,
  ): Promise<number> => {
    let cursorX = x;
    let cursorY = y;
    for (const nationality of nationalities) {
      setFont(18, true);
      const textWidth = context.measureText(nationality.countryName).width;
      const flagSvg = nationalityFlagSvg(nationality.countryCode);
      const flagWidth = flagSvg ? 34 : 0;
      const chipWidth = 22 + flagWidth + (flagSvg ? 10 : 0) + textWidth;
      if (cursorX > x && cursorX + chipWidth > x + maxWidth) {
        cursorX = x;
        cursorY += 38;
      }
      context.fillStyle = "rgba(17, 16, 13, 0.72)";
      context.beginPath();
      context.roundRect(cursorX, cursorY - 24, chipWidth, 32, 16);
      context.fill();
      let textX = cursorX + 11;
      if (flagSvg) {
        const flag = await loadSvgImage(flagSvg);
        context.drawImage(flag, textX, cursorY - 19, flagWidth, 23);
        textX += flagWidth + 10;
      }
      drawText(nationality.countryName, textX, cursorY, 18, { bold: true, color: "#ffffff" });
      cursorX += chipWidth + 10;
    }
    return cursorY;
  };

  context.fillStyle = "#f3efe3";
  context.fillRect(0, 0, pageWidth, pageHeight);
  context.fillStyle = "#f2d13d";
  context.fillRect(60, 110, 75, 12);
  drawText("KLIQUE · PLAYER PASSPORT", 60, 72, 20, { bold: true });
  drawText("PRIVÉ", 1140, 72, 18, { bold: true, align: "right" });
  context.strokeStyle = "rgba(17, 16, 13, 0.18)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(60, 92);
  context.lineTo(1140, 92);
  context.stroke();

  if (page.kind === "profile-main") {
    const imageX = 60;
    const imageY = 145;
    const imageWidth = 1080;
    const imageHeight = 650;
    context.fillStyle = "#d3ccbc";
    context.fillRect(imageX, imageY, imageWidth, imageHeight);
    if (page.portraitUrl) {
      const image = await loadImage(page.portraitUrl);
      drawCoverImage(context, image, imageX, imageY, imageWidth, imageHeight);
      image.close();
      if (isHttpUrl(page.portraitUrl)) {
        linkRuns.push({
          href: page.portraitUrl,
          x: imageX,
          y: imageY,
          width: imageWidth,
          height: imageHeight,
        });
      }
    } else {
      drawText(initials(page.athleteName), 600, 510, 190, {
        bold: true,
        color: "#11100d",
        align: "center",
      });
    }
    const gradient = context.createLinearGradient(0, imageY + 300, 0, imageY + imageHeight);
    gradient.addColorStop(0, "rgba(17, 16, 13, 0)");
    gradient.addColorStop(1, "rgba(17, 16, 13, 0.92)");
    context.fillStyle = gradient;
    context.fillRect(imageX, imageY + 300, imageWidth, 350);
    context.fillStyle = "#f2d13d";
    context.fillRect(95, 574, 178, 38);
    drawText("PROFIL BASKET", 107, 600, 19, { bold: true, color: "#11100d" });
    drawText(page.athleteName.toUpperCase(), 95, 670, 64, { bold: true, color: "#ffffff" });
    const nationalityY = await drawNationalities(page.nationalities, 95, 708, 1010);
    const factsY = page.nationalities.length > 0 ? nationalityY + 40 : 722;
    drawText(page.facts, 95, factsY, 27, { bold: true, color: "#ffffff" });
    drawText(page.clubTeam.toUpperCase(), 95, Math.min(780, factsY + 38), 20, {
      bold: true,
      color: "#ffffff",
    });
    let y = 845;
    y = drawLines(page.presentationLines, 70, y, 24, 34, { color: "#11100d" }) + 16;
    if (page.confirmedTeam && page.confirmedTeam !== page.clubTeam) {
      drawLabel("Équipe confirmée", 70, y);
      drawText(page.confirmedTeam, 70, y + 34, 24, { bold: true });
      y += 70;
    }
    if (page.confirmedCompetition) {
      drawLabel("Compétition", 70, y);
      drawText(page.confirmedCompetition, 70, y + 34, 24, { bold: true });
    }
    page.measurements.forEach((measurement, index) => {
      const x = 850 + index * 150;
      drawLabel(measurement.label, x, 875);
      drawText(measurement.lines[0] ?? "", x, 915, 24);
    });
  } else if (page.kind === "profile-continuation") {
    drawText("PROFIL · SUITE", 60, 180, 62, { bold: true });
    drawText(page.athleteName.toUpperCase(), 60, 230, 24, { bold: true, color: "#68645b" });
    drawLines(page.presentationLines, 60, 300, 27, 44);
  } else if (page.kind === "project") {
    drawText("PROJET SPORTIF", 60, 180, 62, { bold: true });
    let y = drawLines(page.titleLines, 60, 245, 34, 44, { bold: true }) + 24;
    for (const detail of page.details) {
      context.fillStyle = "rgba(255, 255, 255, 0.62)";
      const blockHeight = 72 + detail.lines.length * 38;
      context.fillRect(60, y - 28, 1080, blockHeight);
      context.fillStyle = "#f2d13d";
      context.fillRect(60, y - 28, 8, blockHeight);
      drawLabel(detail.label, 90, y);
      y = drawLines(detail.lines, 90, y + 42, 25, 38) + 30;
    }
  } else if (page.kind === "career-path") {
    drawText(page.continuation ? "PARCOURS · SUITE" : "PARCOURS", 60, 185, 64, { bold: true });
    drawText("CLUBS, ÉQUIPES ET COMPÉTITIONS DOCUMENTÉS", 60, 225, 18, {
      bold: true,
      color: "#68645b",
    });
    let y = 270;
    if (!page.continuation && page.hasPartialCoverage) {
      context.fillStyle = "rgba(255, 255, 255, 0.68)";
      context.fillRect(60, y, 1080, 62);
      context.fillStyle = "#f2d13d";
      context.fillRect(60, y, 9, 62);
      drawText("Historique documenté, non exhaustif : couverture officielle partielle.", 90, y + 39, 20, {
        bold: true,
      });
      y += 84;
    }
    for (const stage of page.stages) {
      const competitionLines = wrapMeasuredText(stage.competitions.join(" · "), 850, 19, true);
      const detailLines = stage.summaries.map((summary) => (
        `${displaySeason(summary.season)} · ${summary.competition}`
      ));
      const blockHeight = 112 + competitionLines.length * 26 + detailLines.length * 24
        + (stage.hasPartialCoverage ? 28 : 0);
      context.fillStyle = "rgba(255, 255, 255, 0.66)";
      context.fillRect(92, y, 1048, blockHeight);
      context.fillStyle = "#f2d13d";
      context.fillRect(92, y, 9, blockHeight);
      context.fillStyle = "#11100d";
      context.beginPath();
      context.arc(67, y + 24, 10, 0, Math.PI * 2);
      context.fill();
      drawText(stage.seasonLabel, 120, y + 34, 20, { bold: true, color: "#68645b" });
      drawText(stage.team.toUpperCase(), 1120, y + 34, 29, { bold: true, align: "right" });
      let stageY = drawLines(competitionLines, 120, y + 70, 19, 26, { bold: true }) + 8;
      if (stage.hasPartialCoverage) {
        drawText("COUVERTURE INCOMPLÈTE · PARCOURS NON EXHAUSTIF", 120, stageY, 16, {
          bold: true,
          color: "#9a3412",
        });
        stageY += 28;
      }
      drawText("BILANS DÉTAILLÉS", 120, stageY, 15, { bold: true, color: "#68645b" });
      drawLines(detailLines, 310, stageY, 16, 24, { bold: true });
      y += blockHeight + 20;
    }
  } else if (page.kind === "career") {
    drawText(page.continuation ? "CARRIÈRE · SUITE" : "CARRIÈRE", 60, 185, 64, { bold: true });
    context.fillStyle = "#f2d13d";
    context.fillRect(930, 140, 210, 58);
    drawText(displaySeason(page.season), 1035, 179, 24, { bold: true, align: "center" });
    let y = 250;
    for (const summary of page.summaries) {
      const clubLines = wrapMeasuredText(summary.club.toUpperCase(), 540, 38, true);
      const competitionLines = wrapMeasuredText(summary.competition, 540, 22, true);
      const coverageLines = wrapMeasuredText(summary.coverageLabel, 380, 18);
      const clubStartY = y + 70;
      const clubEndY = clubStartY + clubLines.length * 44;
      const competitionStartY = clubEndY + 2;
      const competitionEndY = competitionStartY + competitionLines.length * 30;
      const coverageStartY = y + 58;
      const coverageEndY = coverageStartY + coverageLines.length * 27;
      context.fillStyle = "rgba(255, 255, 255, 0.66)";
      const metrics = [
        { label: "Matchs", value: String(summary.career.games), average: null, averageLabel: "Moy." },
        { label: "Minutes", value: summary.career.minutes?.total, average: summary.career.minutes?.average, averageLabel: "Moy." },
        { label: "Points", value: summary.career.points?.total, average: summary.career.points?.average, averageLabel: "Moy." },
        { label: "Rebonds", value: summary.career.rebounds?.total, average: summary.career.rebounds?.average, averageLabel: "Moy." },
        { label: "Passes", value: summary.career.assists?.total, average: summary.career.assists?.average, averageLabel: "Moy." },
        { label: "Interceptions", value: summary.career.steals?.total, average: summary.career.steals?.average, averageLabel: "Moy." },
        { label: "Contres", value: summary.career.blocks?.total, average: summary.career.blocks?.average, averageLabel: "Moy." },
        {
          label: "Tirs de champ (2 + 3 pts, hors LF)",
          value: summary.career.fieldGoals?.total,
          average: summary.career.fieldGoals?.average,
          averageLabel: "Réussite",
        },
        {
          label: "2 points",
          value: summary.career.twoPoints?.total,
          average: summary.career.twoPoints?.average,
          averageLabel: "Réussite",
        },
        {
          label: "3 points",
          value: summary.career.threePoints?.total,
          average: summary.career.threePoints?.average,
          averageLabel: "Réussite",
        },
        {
          label: "Lancers francs",
          value: summary.career.freeThrows?.total,
          average: summary.career.freeThrows?.average,
          averageLabel: "Réussite",
        },
      ].filter((metric) => metric.value);
      const metricsStartY = Math.max(competitionEndY, coverageEndY) + 52;
      const metricRows = Math.ceil(metrics.length / 4);
      const metricRowHeight = 140;
      const blockHeight = metricsStartY - y + Math.max(0, metricRows - 1) * metricRowHeight + 120;
      context.fillRect(60, y, 1080, blockHeight);
      context.fillStyle = "#f2d13d";
      context.fillRect(60, y, 1080, 10);
      drawLines(clubLines, 90, clubStartY, 38, 44, { bold: true });
      drawLines(competitionLines, 90, competitionStartY, 22, 30, {
        bold: true,
        color: "#68645b",
      });
      drawLines(coverageLines, 720, coverageStartY, 18, 27, {
        color: "#68645b",
      });
      metrics.forEach((metric, index) => {
        const column = index % 4;
        const row = Math.floor(index / 4);
        const x = 90 + column * 255;
        const metricY = metricsStartY + row * metricRowHeight;
        const labelLines = wrapMeasuredText(metric.label.toUpperCase(), 205, 18, true);
        context.strokeStyle = "rgba(17, 16, 13, 0.2)";
        context.beginPath();
        context.moveTo(x, metricY - 30);
        context.lineTo(x + 205, metricY - 30);
        context.stroke();
        drawLines(labelLines, x, metricY, 18, 22, { bold: true, color: "#68645b" });
        const valueY = metricY + labelLines.length * 22 + 16;
        drawText(metric.value ?? "", x, valueY, 30, { bold: true });
        if (metric.average) {
          drawText(
            `${metric.averageLabel} ${metric.average}`,
            x,
            valueY + 30,
            18,
            { color: "#68645b" },
          );
        }
      });
      y += blockHeight + 35;
    }
  } else if (page.kind === "honours") {
    drawText(page.continuation ? "PALMARÈS · SUITE" : "PALMARÈS", 60, 185, 64, { bold: true });
    let y = 255;
    for (const honour of page.honours) {
      const cardX = 245;
      const cardWidth = 895;
      const contentX = 275;
      const contentWidth = 835;
      const periodLines = wrapMeasuredText(honour.period, 145, 22, true);
      const competitionLines = wrapMeasuredText(honour.competition, contentWidth, 22, true);
      const factLines = wrapMeasuredText(honour.fact, contentWidth, 28, true);
      const meta = [
        honour.teamSelection,
        honour.category,
        honour.kind === "team_title" ? "" : honourKindLabels[honour.kind],
      ].filter(Boolean).join(" · ");
      const metaLines = wrapMeasuredText(meta, contentWidth, 18);
      const proof = honour.kind === "selection" && honour.selectionParticipation
        ? honour.selectionParticipation === "participated"
          ? "Participation effective"
          : "Convocation"
        : "";
      const count = honour.confirmedSelectionCount === null
        ? ""
        : ` · ${honour.confirmedSelectionCount} sélection${honour.confirmedSelectionCount === 1 ? "" : "s"} confirmée${honour.confirmedSelectionCount === 1 ? "" : "s"}`;
      const proofLines = proof
        ? wrapMeasuredText(`${proof}${count}`, contentWidth, 18, true)
        : [];
      const competitionStartY = y + 40;
      const competitionEndY = competitionStartY + competitionLines.length * 32;
      const factStartY = competitionEndY + 14;
      const factEndY = factStartY + factLines.length * 36;
      const metaStartY = factEndY + 16;
      const metaEndY = metaStartY + metaLines.length * 26;
      const proofStartY = metaEndY + (proofLines.length > 0 ? 8 : 0);
      const proofEndY = proofStartY + proofLines.length * 26;
      const periodEndY = y + 34 + periodLines.length * 28;
      const height = Math.max(110, Math.max(proofEndY, metaEndY, periodEndY) - y + 28);
      context.fillStyle = "rgba(255, 255, 255, 0.66)";
      context.fillRect(cardX, y, cardWidth, height);
      context.fillStyle = "#f2d13d";
      context.fillRect(cardX - 18, y, 6, height);
      drawLines(periodLines, 60, y + 34, 22, 28, { bold: true, color: "#68645b" });
      drawLines(competitionLines, contentX, competitionStartY, 22, 32, { bold: true });
      drawLines(factLines, contentX, factStartY, 28, 36, { bold: true });
      drawLines(metaLines, contentX, metaStartY, 18, 26, { color: "#68645b" });
      drawLines(proofLines, contentX, proofStartY, 18, 26, { bold: true });
      y += height + 24;
    }
  } else {
    drawText("EN IMAGES", 60, 185, 64, { bold: true });
    const layouts = page.images.length === 1
      ? [{ x: 60, y: 240, width: 1080, height: 1080 }]
      : page.images.length === 2
        ? [
            { x: 60, y: 240, width: 1080, height: 520 },
            { x: 60, y: 790, width: 1080, height: 520 },
          ]
        : [
            { x: 60, y: 240, width: 1080, height: 620 },
            { x: 60, y: 890, width: 525, height: 420 },
            { x: 615, y: 890, width: 525, height: 420 },
          ];
    for (const [index, imageData] of page.images.entries()) {
      const layout = layouts[index];
      const image = await loadImage(imageData.url);
      drawCoverImage(context, image, layout.x, layout.y, layout.width, layout.height);
      image.close();
      if (isHttpUrl(imageData.url)) {
        linkRuns.push({ href: imageData.url, ...layout });
      }
      if (imageData.caption || imageData.credit) {
        context.fillStyle = "rgba(17, 16, 13, 0.82)";
        context.fillRect(layout.x, layout.y + layout.height - 86, layout.width, 86);
        drawText(imageData.caption, layout.x + 22, layout.y + layout.height - 48, 22, {
          bold: true,
          color: "#ffffff",
        });
        if (imageData.credit) {
          drawText(`Crédit · ${imageData.credit}`, layout.x + 22, layout.y + layout.height - 20, 17, {
            color: "#dedbd1",
          });
        }
      }
    }
  }

  context.strokeStyle = "rgba(17, 16, 13, 0.18)";
  context.beginPath();
  context.moveTo(60, pageBottom);
  context.lineTo(1140, pageBottom);
  context.stroke();
  drawText(
    `${sectionLabels[page.section]} · ${page.sectionPageNumber}/${page.sectionPageCount}`,
    60,
    1445,
    18,
    { bold: true },
  );
  drawText(`Exporté le ${page.exportedAtLabel}`, 600, 1445, 17, {
    color: "#68645b",
    align: "center",
  });
  drawText("KLIQUE", 1140, 1445, 18, {
    bold: true,
    color: "#68645b",
    align: "right",
    href: "https://app.klique.ch/",
  });
  return { canvas, textRuns, linkRuns };
};

const canvasBlob = (canvas: HTMLCanvasElement): Promise<Blob> => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error("Le navigateur n’a pas pu encoder l’image d’export."));
  }, "image/png");
});

const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const pdfSafeText = (value: string): string => value
  .replace(/\u202f/g, " ")
  .replace(/[^\u0020-\u00ff\u2013\u2014\u2022]/g, "?");

export const downloadBasketballPassportPdf = async (
  input: BasketballPassportExportInput,
): Promise<void> => {
  const pages = buildBasketballPassportExportPages(input);
  if (pages.length === 0) throw new Error("Aucune fiche n’est disponible pour l’export PDF.");
  const {
    beginText,
    endText,
    PDFDocument,
    PDFName,
    PDFString,
    popGraphicsState,
    pushGraphicsState,
    setFontAndSize,
    setTextMatrix,
    setTextRenderingMode,
    showText,
    StandardFonts,
    TextRenderingMode,
  } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Player Passport · ${input.data.athleteName}`);
  pdf.setAuthor("KLIQUE");
  pdf.setCreator("KLIQUE OS");
  pdf.setCreationDate(input.exportedAt ?? new Date());
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const scale = 640 / pageWidth;
  for (const exportPage of pages) {
    const rendered = await renderExportPage(exportPage, 1);
    const png = await pdf.embedPng(await (await canvasBlob(rendered.canvas)).arrayBuffer());
    const page = pdf.addPage([640, 800]);
    page.drawImage(png, { x: 0, y: 0, width: 640, height: 800 });
    const regularKey = page.node.newFontDictionary(regular.name, regular.ref);
    const boldKey = page.node.newFontDictionary(bold.name, bold.ref);
    for (const run of rendered.textRuns) {
      const font = run.bold ? bold : regular;
      page.pushOperators(
        pushGraphicsState(),
        beginText(),
        setTextRenderingMode(TextRenderingMode.Invisible),
        setFontAndSize(run.bold ? boldKey : regularKey, run.size * scale),
        setTextMatrix(1, 0, 0, 1, run.x * scale, 800 - run.baselineY * scale),
        showText(font.encodeText(pdfSafeText(run.text))),
        endText(),
        popGraphicsState(),
      );
    }
    const annotations = rendered.linkRuns
      .filter((link) => isHttpUrl(link.href))
      .map((link) => pdf.context.register(pdf.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [
          link.x * scale,
          800 - (link.y + link.height) * scale,
          (link.x + link.width) * scale,
          800 - link.y * scale,
        ],
        Border: [0, 0, 0],
        A: {
          Type: "Action",
          S: "URI",
          URI: PDFString.of(link.href),
        },
      })));
    if (annotations.length > 0) {
      page.node.set(PDFName.of("Annots"), pdf.context.obj(annotations));
    }
  }
  const bytes = await pdf.save({ useObjectStreams: false });
  const pdfBuffer = new Uint8Array(bytes).buffer as ArrayBuffer;
  downloadBlob(
    new Blob([pdfBuffer], { type: "application/pdf" }),
    `player-passport-${slugify(input.data.athleteName)}.pdf`,
  );
};

export const downloadBasketballPassportPng = async (
  input: BasketballPassportExportInput,
  current: { section: BasketballPassportExportSection; pageIndex: number },
): Promise<void> => {
  const pages = selectBasketballPassportExportPages(
    buildBasketballPassportExportPages(input),
    current,
  );
  if (pages.length === 0) throw new Error("La fiche ouverte n’est pas disponible pour l’export PNG.");
  const athleteSlug = slugify(input.data.athleteName);
  const rendered = await Promise.all(pages.map(async (page, index) => {
    const result = await renderExportPage(page, 2);
    return {
      blob: await canvasBlob(result.canvas),
      fileName: `player-passport-${athleteSlug}-${current.section}-${index + 1}.png`,
    };
  }));
  if (rendered.length === 1) {
    downloadBlob(rendered[0].blob, rendered[0].fileName);
    return;
  }
  const { default: JSZip } = await import("jszip");
  const archive = new JSZip();
  for (const file of rendered) archive.file(file.fileName, file.blob);
  downloadBlob(
    await archive.generateAsync({ type: "blob", compression: "DEFLATE" }),
    `player-passport-${athleteSlug}-${current.section}.zip`,
  );
};
