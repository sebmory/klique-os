import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import {
  PDFDocument,
  PDFName,
  type PDFFont,
  type PDFImage,
  type PDFObject,
  type PDFPage,
  PDFString,
  rgb,
} from "pdf-lib";
import QRCode from "qrcode";
import {
  buildDeclaredPerformanceSeries,
  buildDeclaredMetricCatalog,
  findDeclaredMetric,
  sortDeclaredSeasons,
  summarizeDeclaredProgress,
} from "@/lib/athlete-passports/declared-performance";
import { formatStatisticNumber, formatStatisticValue } from "@/lib/athlete-passports/statistic-format";
import {
  recruitmentProvenanceLabel,
  type RecruitmentDossierPublicAthlete,
  type RecruitmentDossierPublicProjection,
} from "./recruitment-domain";
import { loadRecruitmentPdfVisual } from "./recruitment-visuals";

const pageWidth = 595.28;
const pageHeight = 841.89;
const margin = 38;
const contentWidth = pageWidth - margin * 2;
const cream = rgb(0.965, 0.95, 0.9);
const paper = rgb(0.992, 0.988, 0.972);
const black = rgb(0.045, 0.045, 0.042);
const charcoal = rgb(0.115, 0.115, 0.105);
const yellow = rgb(1, 0.82, 0);
const grey = rgb(0.38, 0.38, 0.35);
const lightGrey = rgb(0.86, 0.85, 0.81);
const white = rgb(1, 1, 1);
const interRegular = readFile(join(
  process.cwd(),
  "node_modules/@fontsource/inter/files/inter-latin-400-normal.woff",
));
const interMedium = readFile(join(
  process.cwd(),
  "node_modules/@fontsource/inter/files/inter-latin-500-normal.woff",
));
const interBold = readFile(join(
  process.cwd(),
  "node_modules/@fontsource/inter/files/inter-latin-700-normal.woff",
));
const interBlack = readFile(join(
  process.cwd(),
  "node_modules/@fontsource/inter/files/inter-latin-900-normal.woff",
));

type PdfLiteral = PdfLiteralObject | PdfLiteral[] | PDFObject | string | number | boolean | null | undefined;
type PdfLiteralObject = { [name: string]: PdfLiteral | PDFObject };
type Fonts = { regular: PDFFont; medium: PDFFont; bold: PDFFont; black: PDFFont };
export type RecruitmentPdfChartSeries = {
  title: string;
  unit: string;
  period: string;
  competition: string;
  points: Array<{ label: string; value: number }>;
  lowerIsBetter?: boolean;
  progress?: string;
};

const cleanText = (value: string): string => value
  .normalize("NFC")
  .replace(/\u202f/g, " ")
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

const isHttpUrl = (value: string): boolean => /^https?:\/\/\S+$/i.test(value);

const chunks = <T>(values: T[], size: number): T[][] => {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
};

const wrapText = (
  value: string,
  font: PDFFont,
  size: number,
  maximumWidth: number,
  maximumLines = Number.POSITIVE_INFINITY,
): string[] => {
  const paragraphs = cleanText(value).split(/\r?\n/);
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    let line = "";
    for (const word of words) {
      const parts: string[] = [];
      let part = "";
      for (const character of Array.from(word)) {
        if (part && font.widthOfTextAtSize(part + character, size) > maximumWidth) {
          parts.push(part);
          part = "";
        }
        part += character;
      }
      if (part) parts.push(part);
      for (const piece of parts) {
        const candidate = line ? `${line} ${piece}` : piece;
        if (line && font.widthOfTextAtSize(candidate, size) > maximumWidth) {
          lines.push(line);
          line = piece;
        } else line = candidate;
      }
    }
    if (line) lines.push(line);
  }
  const result = lines.slice(0, maximumLines);
  if (lines.length > maximumLines && result.length) {
    let finalLine = result[result.length - 1];
    while (
      finalLine
      && font.widthOfTextAtSize(`${finalLine}…`, size) > maximumWidth
    ) {
      finalLine = finalLine.slice(0, -1).trimEnd();
    }
    result[result.length - 1] = `${finalLine}…`;
  }
  return result;
};

const drawLines = (
  page: PDFPage,
  lines: string[],
  options: {
    x: number;
    y: number;
    font: PDFFont;
    size: number;
    color: ReturnType<typeof rgb>;
    lineHeight: number;
  },
): number => {
  let y = options.y;
  for (const line of lines) {
    page.drawText(line, {
      x: options.x,
      y,
      font: options.font,
      size: options.size,
      color: options.color,
    });
    y -= options.lineHeight;
  }
  return y;
};

const drawSectionLabel = (
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  fonts: Fonts,
  color = grey,
) => {
  page.drawText(cleanText(text.toLocaleUpperCase("fr")), {
    x,
    y,
    font: fonts.bold,
    size: 7.5,
    color,
  });
};

const drawImageFallback = (
  page: PDFPage,
  image: PDFImage | null,
  _label: string,
  options: { x: number; y: number; width: number; height: number },
  _fonts: Fonts,
) => {
  if (image) {
    const scale = Math.min(options.width / image.width, options.height / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    page.drawRectangle({ ...options, color: charcoal });
    page.drawImage(image, {
      x: options.x + (options.width - width) / 2,
      y: options.y + (options.height - height) / 2,
      width,
      height,
    });
    return;
  }
  page.drawRectangle({ ...options, color: charcoal });
  const brand = "KLIQUE";
  const brandSize = Math.min(8, options.width / 7);
  const brandWidth = _fonts.bold.widthOfTextAtSize(brand, brandSize);
  page.drawText(brand, {
    x: options.x + (options.width - brandWidth) / 2,
    y: options.y + options.height / 2 - brandSize / 3,
    font: _fonts.bold,
    size: brandSize,
    color: lightGrey,
  });
  page.drawRectangle({
    x: options.x + options.width * 0.2,
    y: options.y + options.height * 0.12,
    width: options.width * 0.6,
    height: Math.max(3, options.height * 0.035),
    color: yellow,
  });
};

const formatSwissDate = (value: string | Date): string => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
};

const athleteCompetition = (athlete: RecruitmentDossierPublicAthlete): string =>
  athlete.summary.competition;

const athleteSeason = (athlete: RecruitmentDossierPublicAthlete): string =>
  athlete.summary.season;

const careerLines = (athlete: RecruitmentDossierPublicAthlete): string[] => {
  const basketball = athlete.passport.basketballStats
    .map((item) => `${item.season} · ${item.club} · ${item.competition} · officiel`);
  const football = (athlete.passport.footballData?.career ?? [])
    .map((item) => [
      [item.from, item.to].filter(Boolean).join("–"),
      item.club,
      item.team,
      recruitmentProvenanceLabel(athlete.passport.footballData?.source?.evidenceLevel ?? "unknown"),
    ].filter(Boolean).join(" · "));
  const declared = (athlete.passport.passport?.data.declaredCareer ?? [])
    .map((item) => [
      item.season,
      item.club,
      item.team,
      item.competition,
      "déclaré",
    ].filter(Boolean).join(" · "));
  const documented = [...basketball, ...football, ...declared];
  if (documented.length) return documented;
  return athlete.portfolio.clubTeam ? [athlete.portfolio.clubTeam] : [];
};

export const buildRecruitmentPdfChartSeries = (
  athlete: RecruitmentDossierPublicAthlete,
): RecruitmentPdfChartSeries | null => {
  const basketball = athlete.passport.basketballStats[0];
  const basketballGames = basketball?.gameDetails?.games
    .filter((game) => game.date && game.points !== null)
    .sort((left, right) => String(left.date).localeCompare(String(right.date))) ?? [];
  if (basketballGames.length >= 3) {
    return {
      title: "Points inscrits par rencontre",
      unit: "POINTS",
      period: `${formatSwissDate(basketballGames[0].date!)} – ${formatSwissDate(basketballGames.at(-1)!.date!)}`,
      competition: basketball?.competition ?? "",
      points: basketballGames.map((game) => ({
        label: formatSwissDate(game.date!).slice(0, 5),
        value: game.points!,
      })),
    };
  }

  const footballMatches = (athlete.passport.footballData?.matches ?? [])
    .filter((match) => match.eventDate && match.goals !== null)
    .sort((left, right) => String(left.eventDate).localeCompare(String(right.eventDate)));
  if (footballMatches.length >= 3) {
    return {
      title: "Buts par match",
      unit: "BUTS",
      period: `${formatSwissDate(footballMatches[0].eventDate!)} – ${formatSwissDate(footballMatches.at(-1)!.eventDate!)}`,
      competition: footballMatches.at(-1)?.competition ?? "",
      points: footballMatches.map((match) => ({
        label: formatSwissDate(match.eventDate!).slice(0, 5),
        value: match.goals!,
      })),
    };
  }

  const allRankings = athlete.passport.badmintonData.rankings
    .filter((ranking) => ranking.rank !== null)
    .sort((left, right) => left.year - right.year || left.week - right.week);
  const rankingGroups = new Map<string, typeof allRankings>();
  for (const ranking of allRankings) {
    const key = `${ranking.family}:${ranking.discipline}`;
    const group = rankingGroups.get(key) ?? [];
    group.push(ranking);
    rankingGroups.set(key, group);
  }
  const rankings = [...rankingGroups.values()].sort((left, right) => right.length - left.length)[0] ?? [];
  if (rankings.length >= 3) {
    return {
      title: "Évolution du classement",
      unit: "RANG",
      period: `S${rankings[0].week}/${rankings[0].year} – S${rankings.at(-1)!.week}/${rankings.at(-1)!.year}`,
      competition: rankings.at(-1)?.discipline ?? "",
      points: rankings.map((ranking) => ({
        label: `S${ranking.week}`,
        value: ranking.rank!,
      })),
      lowerIsBetter: true,
    };
  }
  const data = athlete.passport.passport?.data;
  const declared = buildDeclaredPerformanceSeries(
    data?.declaredSeasons ?? [],
    data?.sport,
  ).find((series) => series.points.every((point) => point.value !== null));
  if (declared) {
    const progress = summarizeDeclaredProgress(declared);
    const format = (value: number) => formatStatisticNumber(value, { signed: true });
    return {
      title: `${declared.metric.label} · données déclarées`,
      unit: declared.metric.measureLabel,
      period: `${declared.points[0].season} – ${declared.points.at(-1)!.season}`,
      competition: declared.competition,
      points: declared.points.flatMap((point) => point.value === null ? [] : [{
        label: point.season,
        value: point.value,
      }]),
      progress: progress
        ? `${format(progress.absoluteChange)}${progress.relativeChangePercent === null
          ? ""
          : ` · ${format(progress.relativeChangePercent)} %`}`
        : undefined,
    };
  }
  return null;
};

const drawChart = (
  page: PDFPage,
  series: RecruitmentPdfChartSeries,
  options: { x: number; y: number; width: number; height: number },
  fonts: Fonts,
) => {
  const values = series.points.map((point) => point.value);
  const rawMinimum = Math.min(...values);
  const rawMaximum = Math.max(...values);
  const padding = Math.max(1, (rawMaximum - rawMinimum) * 0.18);
  const minimum = rawMinimum >= 0 ? Math.max(0, rawMinimum - padding) : rawMinimum - padding;
  const maximum = rawMaximum + padding;
  const spread = Math.max(1, maximum - minimum);
  const plotX = options.x + 32;
  const plotY = options.y + 24;
  const plotWidth = options.width - 40;
  const plotHeight = options.height - 42;

  page.drawRectangle({ ...options, color: white });
  for (let index = 0; index < 3; index += 1) {
    const y = plotY + index * plotHeight / 2;
    page.drawLine({
      start: { x: plotX, y },
      end: { x: plotX + plotWidth, y },
      thickness: 0.5,
      color: lightGrey,
    });
    const value = series.lowerIsBetter
      ? maximum - index * spread / 2
      : minimum + index * spread / 2;
    page.drawText(formatStatisticNumber(value, { maximumFractionDigits: 1 }), {
      x: options.x + 3,
      y: y - 2,
      font: fonts.medium,
      size: 6,
      color: grey,
    });
  }

  const coordinates = series.points.map((point, index) => {
    const normalized = (point.value - minimum) / spread;
    return {
      x: plotX + index / Math.max(1, series.points.length - 1) * plotWidth,
      y: plotY + (series.lowerIsBetter ? 1 - normalized : normalized) * plotHeight,
      point,
    };
  });
  coordinates.slice(1).forEach((coordinate, index) => {
    page.drawLine({
      start: coordinates[index],
      end: coordinate,
      thickness: 2,
      color: yellow,
    });
  });

  const labelEvery = Math.max(1, Math.ceil(series.points.length * 52 / plotWidth));
  coordinates.forEach((coordinate, index) => {
    page.drawCircle({
      x: coordinate.x,
      y: coordinate.y,
      size: 3.2,
      color: black,
      borderColor: yellow,
      borderWidth: 1.2,
    });
    const showLabel = index === 0 || index === coordinates.length - 1
      || (index % labelEvery === 0 && index < coordinates.length - 1 - labelEvery / 2);
    if (!showLabel) return;
    const value = formatStatisticNumber(coordinate.point.value);
    const valueWidth = fonts.bold.widthOfTextAtSize(value, 6);
    page.drawText(value, {
      x: coordinate.x - valueWidth / 2,
      y: coordinate.y + 7,
      font: fonts.bold,
      size: 6,
      color: black,
    });
    const labelWidth = fonts.regular.widthOfTextAtSize(coordinate.point.label, 5.5);
    page.drawText(coordinate.point.label, {
      x: coordinate.x - labelWidth / 2,
      y: options.y + 7,
      font: fonts.regular,
      size: 5.5,
      color: grey,
    });
  });
};

const loadFonts = async (pdf: PDFDocument): Promise<Fonts> => {
  pdf.registerFontkit(fontkit);
  const [regular, medium, bold, blackFont] = await Promise.all([
    interRegular,
    interMedium,
    interBold,
    interBlack,
  ]);
  return {
    regular: await pdf.embedFont(regular, { subset: true }),
    medium: await pdf.embedFont(medium, { subset: true }),
    bold: await pdf.embedFont(bold, { subset: true }),
    black: await pdf.embedFont(blackFont, { subset: true }),
  };
};

export const buildRecruitmentDossierPdf = async (
  projection: RecruitmentDossierPublicProjection,
  shareUrl: string,
): Promise<Uint8Array> => {
  const pdf = await PDFDocument.create();
  const fonts = await loadFonts(pdf);
  const coverSource = projection.coverImageUrl
    || (projection.athletes.length === 1 ? projection.athletes[0]?.summary.portraitUrl : null);
  const [coverVisual, logoVisual, portraitVisuals, mediaVisuals] = await Promise.all([
    loadRecruitmentPdfVisual(coverSource, { width: 1190, height: 1684, fit: "cover" }),
    loadRecruitmentPdfVisual(projection.agency.logoUrl, { width: 320, height: 320, fit: "contain" }),
    Promise.all(projection.athletes.map((athlete) =>
      loadRecruitmentPdfVisual(
        athlete.summary.portraitUrl,
        {
          width: 480,
          height: 660,
          fit: "cover",
        },
      ))),
    Promise.all(projection.athletes.map((athlete) =>
      loadRecruitmentPdfVisual(
        athlete.summary.primaryMedia?.thumbnailUrl,
        { width: 640, height: 360, fit: "cover" },
      ))),
  ]);
  const coverImage = coverVisual.status === "loaded" ? await pdf.embedPng(coverVisual.bytes) : null;
  const logoImage = logoVisual.status === "loaded" ? await pdf.embedPng(logoVisual.bytes) : null;
  const portraitImages = await Promise.all(portraitVisuals.map((visual) =>
    visual.status === "loaded" ? pdf.embedPng(visual.bytes) : null));
  const mediaImages = await Promise.all(mediaVisuals.map((visual) =>
    visual.status === "loaded" ? pdf.embedPng(visual.bytes) : null));
  const annotationsByPage = new Map<PDFPage, ReturnType<typeof pdf.context.register>[]>();
  const addAnnotation = (page: PDFPage, annotation: PdfLiteralObject) => {
    const annotations = annotationsByPage.get(page) ?? [];
    annotations.push(pdf.context.register(pdf.context.obj(annotation)));
    annotationsByPage.set(page, annotations);
  };
  const addUriLink = (page: PDFPage, url: string, rect: [number, number, number, number]) => {
    if (!isHttpUrl(url)) return;
    addAnnotation(page, {
      Type: PDFName.of("Annot"),
      Subtype: PDFName.of("Link"),
      Rect: rect,
      Border: [0, 0, 0],
      A: {
        Type: PDFName.of("Action"),
        S: PDFName.of("URI"),
        URI: PDFString.of(url),
      },
    });
  };
  const generatedAt = new Date(projection.generatedAt);
  pdf.setTitle(`Dossier de recrutement · ${projection.title}`);
  pdf.setAuthor(projection.agency.displayName);
  pdf.setCreator("KLIQUE OS");
  pdf.setCreationDate(generatedAt);

  const pages: PDFPage[] = [];
  const summaryLinks: Array<{
    page: PDFPage;
    rect: [number, number, number, number];
    athleteIndex: number;
  }> = [];

  const cover = pdf.addPage([pageWidth, pageHeight]);
  pages.push(cover);
  if (coverImage) {
    cover.drawImage(coverImage, { x: 0, y: 0, width: pageWidth, height: pageHeight });
    cover.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: black, opacity: 0.58 });
  } else {
    cover.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: black });
    cover.drawRectangle({ x: 360, y: 0, width: 235, height: pageHeight, color: yellow, opacity: 0.14 });
  }
  cover.drawRectangle({ x: 0, y: 0, width: pageWidth, height: 172, color: black, opacity: 0.94 });
  cover.drawRectangle({ x: margin, y: 748, width: 84, height: 5, color: yellow });
  drawSectionLabel(cover, "Scouting report privé", margin, 720, fonts, yellow);
  let coverTitleSize = 31;
  while (coverTitleSize > 25 && wrapText(projection.title, fonts.black, coverTitleSize, 430).length
    * (coverTitleSize + 3) > 140) coverTitleSize -= 1;
  const coverName = projection.athletes.length === 1
    ? projection.athletes[0].portfolio.displayName : "";
  const titleParts = coverName && projection.title.toLocaleLowerCase("fr")
    .startsWith(coverName.toLocaleLowerCase("fr"))
    ? projection.title.slice(coverName.length).match(/^\s*[·:–—-]\s*([\s\S]+)$/)
    : null;
  const coverTitle = wrapText(
    titleParts ? `${coverName}\n${titleParts[1]}` : projection.title,
    fonts.black, coverTitleSize, 430,
  );
  const coverTitleCapacity = Math.floor(140 / (coverTitleSize + 3));
  const nameLines = titleParts ? wrapText(coverName, fonts.black, coverTitleSize, 430).length : 0;
  coverTitle.slice(0, coverTitleCapacity).forEach((line, index) => {
    cover.drawText(line, {
      x: margin,
      y: 665 - index * (coverTitleSize + 3),
      font: fonts.black,
      size: titleParts && index >= nameLines ? coverTitleSize * 0.8 : coverTitleSize,
      color: titleParts && index >= nameLines ? yellow : white,
    });
  });
  if (projection.athletes.length === 1) {
    const athlete = projection.athletes[0];
    const showName = !projection.title.toLocaleLowerCase("fr")
      .includes(athlete.portfolio.displayName.toLocaleLowerCase("fr"));
    drawLines(cover, wrapText(
      [showName ? athlete.portfolio.displayName : "", athlete.summary.position].filter(Boolean).join(" · "),
      fonts.bold,
      11,
      430,
      2,
    ), {
      x: margin,
      y: 505,
      font: fonts.bold,
      size: 11,
      color: white,
      lineHeight: 14,
    });
  }
  cover.drawText(cleanText(projection.recipientClub), {
    x: margin,
    y: 455,
    font: fonts.bold,
    size: 18,
    color: white,
  });
  if (projection.targetSeason) {
    cover.drawText(cleanText(projection.targetSeason), {
      x: margin,
      y: 427,
      font: fonts.medium,
      size: 11,
      color: yellow,
    });
  }
  cover.drawRectangle({ x: margin, y: 374, width: 104, height: 22, color: yellow });
  cover.drawText("CONFIDENTIEL", {
    x: margin + 10,
    y: 381,
    font: fonts.bold,
    size: 7,
    color: black,
  });
  drawImageFallback(cover, logoImage, projection.agency.displayName, {
    x: margin,
    y: 66,
    width: 70,
    height: 70,
  }, fonts);
  cover.drawText(cleanText(projection.agency.displayName), {
    x: 124,
    y: 112,
    font: fonts.bold,
    size: 12,
    color: white,
  });
  cover.drawText("POWERED BY KLIQUE", {
    x: 124,
    y: 88,
    font: fonts.bold,
    size: 6.5,
    color: yellow,
  });
  cover.drawText(`Généré le ${formatSwissDate(generatedAt)}`, {
    x: 124,
    y: 69,
    font: fonts.regular,
    size: 7,
    color: lightGrey,
  });
  if (isHttpUrl(shareUrl)) {
    const qr = await pdf.embedPng(await QRCode.toDataURL(shareUrl, {
      errorCorrectionLevel: "H",
      margin: 1,
      width: 220,
    }));
    cover.drawRectangle({ x: 474, y: 57, width: 82, height: 100, color: white });
    cover.drawImage(qr, { x: 481, y: 76, width: 68, height: 68 });
    cover.drawText("DOSSIER PRIVÉ", {
      x: 488,
      y: 64,
      font: fonts.bold,
      size: 6,
      color: black,
    });
    addUriLink(cover, shareUrl, [474, 57, 556, 157]);
  }

  const coverContinuationCapacity = Math.floor((750 - 76) / (coverTitleSize + 3));
  chunks(coverTitle.slice(coverTitleCapacity), coverContinuationCapacity).forEach((lines) => {
    const page = pdf.addPage([pageWidth, pageHeight]);
    pages.push(page);
    page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
    drawSectionLabel(page, "Titre du dossier · suite", margin, 790, fonts, yellow);
    drawLines(page, lines, {
      x: margin,
      y: 750,
      font: fonts.black,
      size: coverTitleSize,
      color: black,
      lineHeight: coverTitleSize + 3,
    });
  });

  const athleteGroups = projection.athletes.length === 1
    ? []
    : chunks(projection.athletes.map((athlete, index) => ({ athlete, index })), 3);
  athleteGroups.forEach((group, groupIndex) => {
    const page = pdf.addPage([pageWidth, pageHeight]);
    pages.push(page);
    page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
    drawSectionLabel(page, groupIndex === 0 ? "La sélection" : "La sélection · suite", margin, 790, fonts, yellow);
    page.drawText(groupIndex === 0 ? "Profils recommandés" : "Profils complémentaires", {
      x: margin,
      y: 746,
      font: fonts.black,
      size: 25,
      color: black,
    });
    const introductionLines = groupIndex === 0
      ? wrapText(projection.introduction, fonts.regular, 9.5, 328) : [];
    if (groupIndex === 0) {
      drawLines(page, introductionLines.length <= 5 ? introductionLines : [], {
        x: margin,
        y: 710,
        font: fonts.regular,
        size: 9.5,
        color: grey,
        lineHeight: 13,
      });
      page.drawRectangle({ x: 392, y: 658, width: 165, height: 102, color: cream });
      if (logoImage) page.drawImage(logoImage, { x: 406, y: 709, width: 36, height: 36 });
      page.drawText(cleanText(projection.agency.displayName), {
        x: 451,
        y: 731,
        font: fonts.bold,
        size: 7.5,
        color: black,
      });
      const agencyContact = [
        projection.agency.contactEmail,
        projection.agency.phone,
        projection.agency.website,
      ].filter(Boolean).join("\n");
      drawLines(page, agencyContact.split("\n"), {
        x: 406,
        y: 696,
        font: fonts.regular,
        size: 6.5,
        color: grey,
        lineHeight: 11,
      });
    }

    let y = groupIndex === 0 ? 610 : 690;
    group.forEach(({ athlete, index }, localIndex) => {
      const cardHeight = 145;
      page.drawRectangle({
        x: margin,
        y: y - cardHeight,
        width: contentWidth,
        height: cardHeight - 8,
        color: localIndex % 2 === 0 ? cream : white,
      });
      page.drawRectangle({ x: margin, y: y - cardHeight, width: 6, height: cardHeight - 8, color: yellow });
      drawImageFallback(page, portraitImages[index], athlete.portfolio.displayName, {
        x: margin + 20,
        y: y - 124,
        width: 76,
        height: 104,
      }, fonts);
      page.drawText(String(index + 1).padStart(2, "0"), {
        x: 136,
        y: y - 35,
        font: fonts.black,
        size: 9,
        color: yellow,
      });
      const selectionName = cleanText(athlete.portfolio.displayName);
      page.drawText(fonts.black.widthOfTextAtSize(selectionName, 16) <= contentWidth - 124
        ? selectionName : `Profil ${index + 1} · voir fiche`, {
        x: 162,
        y: y - 39,
        font: fonts.black,
        size: 16,
        color: black,
      });
      const selectionContext = cleanText([
        athlete.summary.position || athlete.portfolio.sport,
        athlete.summary.club,
      ].filter(Boolean).join(" · "));
      page.drawText(fonts.medium.widthOfTextAtSize(selectionContext, 8.5) <= contentWidth - 124
        ? selectionContext : "Voir fiche individuelle", {
        x: 162,
        y: y - 62,
        font: fonts.medium,
        size: 8.5,
        color: grey,
      });
      const identity = [
        athlete.summary.nationalities.join(" · "),
        athlete.summary.heightCm ? `${athlete.summary.heightCm} cm` : null,
        athlete.summary.age !== null
          ? `${athlete.summary.age} ans`
          : null,
      ].filter(Boolean).join(" · ");
      if (identity) {
        page.drawText(cleanText(identity), {
          x: 162,
          y: y - 82,
          font: fonts.regular,
          size: 7.5,
          color: grey,
        });
      }
      drawLines(page, ["Argumentaire détaillé dans la fiche individuelle."], {
        x: 162,
        y: y - 105,
        font: fonts.regular,
        size: 8,
        color: black,
        lineHeight: 11,
      });
      summaryLinks.push({
        page,
        rect: [margin, y - cardHeight, margin + contentWidth, y - 8],
        athleteIndex: index,
      });
      y -= cardHeight;
    });
    if (introductionLines.length > 5) {
      const fullIntroduction = wrapText(projection.introduction, fonts.regular, 10, contentWidth);
      chunks(fullIntroduction, Math.floor((745 - 76) / 14)).forEach((lines, index) => {
        const introPage = pdf.addPage([pageWidth, pageHeight]);
        pages.push(introPage);
        introPage.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
        drawSectionLabel(introPage, index ? "Présentation · suite" : "Présentation", margin, 790, fonts, yellow);
        drawLines(introPage, lines, {
          x: margin, y: 745, font: fonts.regular, size: 10, color: black, lineHeight: 14,
        });
      });
    }
  });

  if (projection.comparison.length && projection.athletes.length >= 2) {
    const comparisonAthleteGroups = chunks(
      projection.athletes.map((athlete, index) => ({ athlete, index })),
      3,
    );
    const sport = projection.athletes[0]?.portfolio.sport.toLocaleLowerCase("fr") ?? "";
    const relevantMetric = /football/.test(sport)
      ? /matchs|minutes|buts|passes/i
      : /badminton/.test(sport)
        ? /matchs|classement|victoires/i
        : /points|passes|rebonds|minutes|matchs/i;
    const relevantMetrics = projection.comparison.filter((row) => relevantMetric.test(row.label));
    const labelWidth = 132;
    const metricRows = (relevantMetrics.length ? relevantMetrics : projection.comparison).flatMap((metric) => {
      const unit = /points?/i.test(metric.label) ? "PTS / MATCH"
        : /passes?/i.test(metric.label) ? "AST / MATCH"
          : /matchs?/i.test(metric.label) ? "MATCHS"
            : metric.label.toLocaleUpperCase("fr");
      const lines = [
        ...wrapText(metric.label, fonts.bold, 8, labelWidth - 20).map((text) => ({ text, unit: false })),
        ...wrapText(unit, fonts.regular, 5.5, labelWidth - 20).map((text) => ({ text, unit: true })),
      ];
      return chunks(lines, 39).map((rowLines) => ({
        metric,
        lines: rowLines,
        height: Math.max(42, rowLines.length * 9 + 15),
      }));
    });
    const metricGroups: Array<typeof metricRows> = [];
    for (const row of metricRows) {
      let group = metricGroups.at(-1);
      if (!group || group.length === 8 || group.reduce((height, item) => height + item.height, 0) + row.height > 384) {
        group = [];
        metricGroups.push(group);
      }
      group.push(row);
    }
    comparisonAthleteGroups.forEach((athleteGroup, athleteGroupIndex) => {
      metricGroups.forEach((metricGroup, metricGroupIndex) => {
        const page = pdf.addPage([pageWidth, pageHeight]);
        pages.push(page);
        const comparisonDetails: string[] = [];
        const compactValue = (
          value: string, width: number, font: PDFFont, size: number, maximumLines: number,
          description: string,
        ): string[] => {
          const wrapped = wrapText(value, font, size, width);
          if (wrapped.length <= maximumLines) return wrapped;
          comparisonDetails.push(`${description} : ${value}`);
          return wrapText("Voir détail", font, size, width);
        };
        page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
        drawSectionLabel(page, "Comparateur", margin, 790, fonts, yellow);
        page.drawText("Lecture croisée", {
          x: margin,
          y: 746,
          font: fonts.black,
          size: 25,
          color: black,
        });
        const season = athleteSeason(athleteGroup[0].athlete) || projection.targetSeason;
        const competition = athleteCompetition(athleteGroup[0].athlete);
        const comparisonContext = [
          season,
          competition,
          athleteGroupIndex + metricGroupIndex > 0 ? "suite" : null,
        ].filter(Boolean).join(" · ");
        drawLines(page, compactValue(
          comparisonContext, contentWidth, fonts.regular, 8, 1, "Contexte",
        ), {
          x: margin, y: 722, font: fonts.regular, size: 8, color: grey, lineHeight: 10,
        });

        const columnWidth = (contentWidth - labelWidth) / athleteGroup.length;
        athleteGroup.forEach(({ athlete, index }, columnIndex) => {
          const x = margin + labelWidth + columnIndex * columnWidth;
          drawImageFallback(page, portraitImages[index], athlete.portfolio.displayName, {
            x: x + 8,
            y: 629,
            width: 48,
            height: 64,
          }, fonts);
          const nameLines = compactValue(
            athlete.portfolio.displayName, columnWidth - 66, fonts.bold, 8, 2, `Profil ${index + 1}`,
          );
          drawLines(page, nameLines, {
            x: x + 64,
            y: 677,
            font: fonts.bold,
            size: 8,
            color: black,
            lineHeight: 10,
          });
          drawLines(page, compactValue(
            athlete.summary.position || athlete.portfolio.sport, columnWidth - 66,
            fonts.regular, 6.5, 1, `Profil ${index + 1} · poste`,
          ), {
            x: x + 64, y: 644, font: fonts.regular, size: 6.5, color: grey, lineHeight: 8,
          });
        });

        const characteristicRows = [
          ["Club", (athlete: RecruitmentDossierPublicAthlete) => athlete.summary.club || "—"],
          ["Nationalité", (athlete: RecruitmentDossierPublicAthlete) =>
            athlete.summary.nationalities.join(" · ") || "—"],
          ["Taille", (athlete: RecruitmentDossierPublicAthlete) =>
            athlete.summary.heightCm ? `${athlete.summary.heightCm} cm` : "—"],
          ["Âge", (athlete: RecruitmentDossierPublicAthlete) =>
            athlete.summary.age === null ? "—" : `${athlete.summary.age} ans`],
        ] as const;
        let y = 590;
        characteristicRows.forEach(([label, getter], rowIndex) => {
          page.drawRectangle({
            x: margin,
            y: y - 20,
            width: contentWidth,
            height: 27,
            color: rowIndex % 2 === 0 ? cream : white,
          });
          page.drawText(label, { x: margin + 10, y: y - 9, font: fonts.bold, size: 7, color: grey });
          athleteGroup.forEach(({ athlete, index }, columnIndex) => {
            const x = margin + labelWidth + columnIndex * columnWidth;
            const value = cleanText(getter(athlete));
            const lines = compactValue(value, columnWidth - 14, fonts.medium, 7, 1, `Profil ${index + 1} · ${label}`);
            page.drawText(lines[0] ?? "—", {
              x: x + 7,
              y: y - 9,
              font: fonts.medium,
              size: 7,
              color: black,
            });
          });
          y -= 28;
        });

        y -= 18;
        metricGroup.forEach(({ metric, lines, height }, metricIndex) => {
          const metricValues = athleteGroup.map(({ athlete }) => {
            const value = metric.values.find((entry) =>
              entry.athleteIdentityId === athlete.portfolio.athleteIdentityId)?.value ?? "";
            const numeric = Number(value.replace(",", ".").replace(/[^\d.-]/g, ""));
            return { value, numeric: Number.isFinite(numeric) ? numeric : null };
          });
          const maximum = Math.max(1, ...metricValues.map((entry) => entry.numeric ?? 0));
          page.drawRectangle({
            x: margin,
            y: y - height + 9,
            width: contentWidth,
            height: height - 4,
            color: metricIndex % 2 === 0 ? charcoal : black,
          });
          lines.forEach((line, lineIndex) => {
            page.drawText(line.text, {
              x: margin + 10,
              y: y - 12 - lineIndex * 9,
              font: line.unit ? fonts.regular : fonts.bold,
              size: line.unit ? 5.5 : 8,
              color: line.unit ? yellow : white,
            });
          });
          metricValues.forEach((entry, columnIndex) => {
            const x = margin + labelWidth + columnIndex * columnWidth;
            const value = compactValue(
              entry.value || "—", columnWidth - 14, fonts.black, 11, 1,
              `Profil ${athleteGroup[columnIndex].index + 1} · ${metric.label}`,
            );
            page.drawText(value[0] ?? "—", {
              x: x + 7,
              y: y - 16,
              font: fonts.black,
              size: 11,
              color: white,
            });
            page.drawRectangle({
              x: x + 7,
              y: y - 28,
              width: columnWidth - 18,
              height: 5,
              color: grey,
            });
            if (entry.numeric !== null) {
              page.drawRectangle({
                x: x + 7,
                y: y - 28,
                width: (columnWidth - 18) * entry.numeric / maximum,
                height: 5,
                color: yellow,
              });
            }
          });
          y -= height;
        });
        if (comparisonDetails.length) {
          let detailPage: PDFPage | null = null;
          let detailY = 0;
          const addDetailPage = () => {
            detailPage = pdf.addPage([pageWidth, pageHeight]);
            pages.push(detailPage);
            detailPage.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
            drawSectionLabel(detailPage, "Comparateur · détails", margin, 790, fonts, yellow);
            detailY = 750;
          };
          for (const detail of comparisonDetails) {
            const detailLines = wrapText(detail, fonts.regular, 9, contentWidth);
            if (!detailPage || (detailLines.length * 13 + 8 <= 670 && detailY - detailLines.length * 13 < 76)) {
              addDetailPage();
            }
            for (const line of detailLines) {
              if (detailY < 76) addDetailPage();
              detailPage!.drawText(line, { x: margin, y: detailY, font: fonts.regular, size: 9, color: black });
              detailY -= 13;
            }
            detailY -= 8;
          }
        }
      });
    });
  }

  const athletePageIndexes: number[] = [];
  for (const [athleteIndex, athlete] of projection.athletes.entries()) {
    athletePageIndexes.push(pages.length);
    const page = pdf.addPage([pageWidth, pageHeight]);
    pages.push(page);
    page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
    page.drawRectangle({ x: 0, y: 610, width: pageWidth, height: 232, color: black });
    page.drawRectangle({ x: margin, y: 773, width: 72, height: 5, color: yellow });
    drawSectionLabel(page, `Profil ${String(athleteIndex + 1).padStart(2, "0")}`, margin, 748, fonts, yellow);
    const fullNameLines = wrapText(athlete.portfolio.displayName, fonts.black, 25, 350);
    const nameNeedsDetails = fullNameLines.length > 2;
    const athleteNameLines = nameNeedsDetails ? [`Profil ${athleteIndex + 1}`] : fullNameLines;
    drawLines(page, athleteNameLines, {
      x: margin,
      y: 704,
      font: fonts.black,
      size: 25,
      color: white,
      lineHeight: 29,
    });
    const profileContext = cleanText([
      athlete.summary.position || athlete.portfolio.sport,
      athlete.summary.club,
    ].filter(Boolean).join(" · "));
    const contextNeedsDetails = fonts.medium.widthOfTextAtSize(profileContext, 8.5) > contentWidth;
    page.drawText(contextNeedsDetails ? "Voir détails du profil" : profileContext, {
      x: margin,
      y: 632,
      font: fonts.medium,
      size: 8.5,
      color: yellow,
    });
    drawImageFallback(page, portraitImages[athleteIndex], athlete.portfolio.displayName, {
      x: 445,
      y: 635,
      width: 112,
      height: 154,
    }, fonts);

    const identity = [
      athlete.summary.nationalities.join(" · "),
      athlete.summary.age === null ? null : `${athlete.summary.age} ans`,
      athlete.summary.heightCm ? `${athlete.summary.heightCm} cm` : null,
      athlete.summary.weightKg ? `${athlete.summary.weightKg} kg` : null,
      athlete.summary.wingspanCm ? `Envergure ${athlete.summary.wingspanCm} cm` : null,
    ].filter(Boolean);
    let identityX = margin;
    let identityY = 592;
    identity.forEach((value) => {
      const text = cleanText(String(value));
      const width = fonts.bold.widthOfTextAtSize(text, 7) + 18;
      if (identityX + width > 345) {
        identityX = margin;
        identityY -= 23;
      }
      page.drawRectangle({ x: identityX, y: identityY, width, height: 20, color: cream });
      page.drawText(text, {
        x: identityX + 9,
        y: identityY + 7,
        font: fonts.bold,
        size: 7,
        color: black,
      });
      identityX += width + 6;
    });
    const availabilityLines = wrapText(athlete.summary.availability, fonts.bold, 7, 182);
    const availabilityTop = 586;
    const availabilityBottom = 556;
    const availabilityFits = availabilityLines.length === 0
      || availabilityTop - (availabilityLines.length - 1) * 8 >= availabilityBottom;
    if (availabilityLines.length) {
      const displayedLines = availabilityFits ? availabilityLines : ["Voir page de détails"];
      const bottom = Math.min(580, availabilityTop - (displayedLines.length - 1) * 8 - 7);
      page.drawRectangle({ x: 355, y: bottom, width: 202, height: 612 - bottom, color: yellow });
      page.drawText("DISPONIBILITÉ", {
        x: 365,
        y: 599,
        font: fonts.bold,
        size: 5.5,
        color: black,
      });
      drawLines(page, displayedLines, {
        x: 365,
        y: availabilityTop,
        font: fonts.bold,
        size: 7,
        color: black,
        lineHeight: 8,
      });
    }

    drawSectionLabel(page, athleteIndex === 0 && projection.introduction
      ? "Présentation et argumentaire" : "Pourquoi ce profil ?", margin, 548, fonts);
    const chart = buildRecruitmentPdfChartSeries(athlete);
    const statistics = athlete.summary.statistics.slice(0, 3);
    const argumentParagraphs = [
      athleteIndex === 0 ? projection.introduction : "",
      athlete.argument,
    ].flatMap((text) => text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean));
    const strengthRows = athlete.summary.strengths.map((strength) => wrapText(strength, fonts.medium, 8, 138));
    const strengthHeight = strengthRows.length
      ? 24 + Array.from({ length: Math.ceil(strengthRows.length / 2) }, (_, index) =>
        Math.max(strengthRows[index * 2]?.length ?? 0, strengthRows[index * 2 + 1]?.length ?? 0) * 11 + 6)
        .reduce((sum, height) => sum + height, 0)
      : 0;
    const statisticLabels = statistics.map((statistic) =>
      wrapText(statistic.label.toLocaleUpperCase("fr"), fonts.bold, 5.5, 74));
    const cardHeight = statistics.length
      ? 49 + Math.max(...statisticLabels.map((label) => label.length)) * 7 : 0;
    const statisticsHeight = statistics.length ? cardHeight + 32 : 0;
    const strengthReserve = strengthHeight + statisticsHeight <= 522 - 88 ? strengthHeight : 0;
    const textFloor = Math.min(522, 88 + statisticsHeight + strengthReserve);
    let profileY = 522;
    const remainingParagraphs: string[] = [];
    for (const paragraph of argumentParagraphs) {
      const paragraphLines = wrapText(paragraph, fonts.regular, 9, 318);
      const height = paragraphLines.length * 13 + 5;
      if (remainingParagraphs.length || profileY - height < textFloor) {
        remainingParagraphs.push(paragraph);
      } else {
        profileY = drawLines(page, paragraphLines, {
          x: margin, y: profileY, font: fonts.regular, size: 9, color: black, lineHeight: 13,
        }) - 5;
      }
    }

    if (statistics.length) {
      drawSectionLabel(page, "Repères statistiques", margin, profileY - 5, fonts);
      const cardTop = profileY - 20;
      statistics.forEach((statistic, statisticIndex) => {
        const x = margin + statisticIndex * 104;
        page.drawRectangle({ x, y: cardTop - cardHeight, width: 94, height: cardHeight, color: cream });
        page.drawText(cleanText(formatStatisticValue(statistic.value, statistic.measure)), {
          x: x + 10,
          y: cardTop - 27,
          font: fonts.black,
          size: 15,
          color: black,
        });
        drawLines(page, statisticLabels[statisticIndex], {
          x: x + 10, y: cardTop - 42, font: fonts.bold, size: 5.5, color: grey, lineHeight: 7,
        });
        page.drawText(
          recruitmentProvenanceLabel(statistic.provenance).toLocaleUpperCase("fr"),
          {
            x: x + 10,
            y: cardTop - cardHeight + 4,
            font: fonts.medium,
            size: 4.5,
            color: grey,
          },
        );
      });
      profileY = cardTop - cardHeight - 12;
    }

    const remainingStrengths: string[] = [];
    if (strengthRows.length && profileY - strengthHeight >= 82) {
      drawSectionLabel(page, "Points forts", margin, profileY, fonts);
      let strengthY = profileY - 22;
      for (let index = 0; index < strengthRows.length; index += 2) {
        const row = strengthRows.slice(index, index + 2);
        row.forEach((wrapped, column) => {
          const x = margin + column * 156;
          page.drawCircle({ x: x + 4, y: strengthY + 2, size: 2.5, color: yellow });
          drawLines(page, wrapped, {
            x: x + 14, y: strengthY, font: fonts.medium, size: 8, color: black, lineHeight: 11,
          });
        });
        strengthY -= Math.max(...row.map((wrapped) => wrapped.length)) * 11 + 6;
      }
    } else {
      remainingStrengths.push(...athlete.summary.strengths);
    }

    page.drawRectangle({ x: 379, y: 72, width: 178, height: 476, color: cream });
    drawSectionLabel(page, "Parcours récent", 393, 520, fonts);
    let careerY = 496;
    const lines = careerLines(athlete);
    let careerCount = 0;
    if (lines.length) {
      for (const line of lines) {
        const wrapped = wrapText(line, fonts.medium, 7, 143);
        if (careerY - wrapped.length * 10 < 370) break;
        page.drawCircle({ x: 397, y: careerY + 2, size: 2.2, color: yellow });
        careerY = drawLines(page, wrapped, {
          x: 406,
          y: careerY,
          font: fonts.medium,
          size: 7,
          color: black,
          lineHeight: 10,
        }) - 12;
        careerCount += 1;
      }
    } else {
      page.drawText("Parcours non documenté", {
        x: 393,
        y: careerY,
        font: fonts.regular,
        size: 7,
        color: grey,
      });
    }

    const competition = athleteCompetition(athlete);
    if (competition) {
      drawSectionLabel(page, "Compétition", 393, 350, fonts);
      drawLines(page, wrapText(competition, fonts.medium, 7.5, 143), {
        x: 393,
        y: 330,
        font: fonts.medium,
        size: 7.5,
        color: black,
        lineHeight: 10,
      });
    }

    drawSectionLabel(page, "Contact agence", 393, 272, fonts);
    drawLines(page, [
      projection.agency.displayName,
      projection.agency.contactEmail,
      projection.agency.phone,
    ].filter(Boolean).map(cleanText), {
      x: 393,
      y: 250,
      font: fonts.medium,
      size: 7,
      color: black,
      lineHeight: 12,
    });

    const hasPassportLink = Boolean(isHttpUrl(shareUrl) && athlete.passport.passport);
    if (hasPassportLink) {
      page.drawRectangle({ x: 393, y: 86, width: 150, height: 34, color: black });
      page.drawText("OUVRIR LE PLAYER PASSPORT", {
        x: 404,
        y: 99,
        font: fonts.bold,
        size: 6.2,
        color: white,
      });
      const passportUrl = new URL(shareUrl);
      passportUrl.hash = new URLSearchParams({
        passport: athlete.portfolio.athleteIdentityId,
      }).toString();
      addUriLink(page, passportUrl.toString(), [393, 86, 543, 120]);
    }

    const highlight = athlete.summary.primaryMedia;
    const hasHighlight = Boolean(highlight && isHttpUrl(highlight.url));
    const highlightLines = hasHighlight && highlight
      ? wrapText(highlight.label, fonts.regular, 6, 150) : [];
    const highlightTop = 139;
    const highlightBottom = hasPassportLink ? 125 : 80;
    const highlightFits = highlightLines.length === 0
      || highlightTop - (highlightLines.length - 1) * 8 >= highlightBottom;
    if (hasHighlight && highlight) {
      page.drawText("VIDÉO PRINCIPALE", {
        x: 393,
        y: 216,
        font: fonts.bold,
        size: 5.5,
        color: black,
      });
      if (mediaImages[athleteIndex]) {
        page.drawImage(mediaImages[athleteIndex]!, {
          x: 393,
          y: 151,
          width: 96,
          height: 54,
        });
      }
      const qr = await pdf.embedPng(await QRCode.toDataURL(highlight.url, {
        errorCorrectionLevel: "H",
        margin: 1,
        width: 180,
      }));
      page.drawImage(qr, { x: 501, y: 157, width: 42, height: 42 });
      drawLines(page, highlightFits ? highlightLines : ["Voir page de détails"], {
        x: 393,
        y: highlightTop,
        font: fonts.regular,
        size: 6,
        color: grey,
        lineHeight: 8,
      });
      addUriLink(page, highlight.url, [393, 128, 543, 205]);
    }

    const declaredSeasons = sortDeclaredSeasons(
      athlete.passport.passport?.data.declaredSeasons ?? [],
    );
    const needsDetails = Boolean(chart)
      || declaredSeasons.length > 0
      || lines.length > careerCount
      || statistics.length < athlete.summary.statistics.length
      || remainingStrengths.length > 0
      || !availabilityFits
      || !highlightFits
      || nameNeedsDetails
      || contextNeedsDetails
      || remainingParagraphs.length > 0;
    if (needsDetails) {
      let details: PDFPage;
      let detailsY = 0;
      const newDetailsPage = () => {
        details = pdf.addPage([pageWidth, pageHeight]);
        pages.push(details);
        details.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
        drawSectionLabel(details, "Performances et parcours", margin, 790, fonts, yellow);
        drawLines(details, nameNeedsDetails ? [`Profil ${athleteIndex + 1}`]
          : wrapText(athlete.portfolio.displayName, fonts.black, 21, contentWidth), {
          x: margin, y: 752, font: fonts.black, size: 21, color: black, lineHeight: 25,
        });
        detailsY = 710;
      };
      const detailLine = (text: string, emphasized = false) => {
        const font = emphasized ? fonts.bold : fonts.regular;
        const lineHeight = emphasized ? 15 : 13;
        const wrapped = wrapText(text, font, 9, contentWidth);
        const required = wrapped.length * lineHeight + (emphasized ? 26 : 0);
        if (required <= 630 && detailsY - required < 76) newDetailsPage();
        for (const line of wrapped) {
          if (detailsY < 76) newDetailsPage();
          details!.drawText(line, { x: margin, y: detailsY, font, size: 9, color: black });
          detailsY -= lineHeight;
        }
      };
      const detailTable = (
        title: string,
        columns: string[],
        rows: Array<{ label: string; values: string[] }>,
        highlightLast = false,
      ) => {
        if (!rows.length) return;
        const labelWidth = 160;
        const columnWidth = (contentWidth - labelWidth) / columns.length;
        const headings = columns.map((column) => wrapText(column, fonts.bold, 6, columnWidth - 10));
        const headerHeight = Math.max(23, Math.max(...headings.map((lines) => lines.length)) * 7 + 10);
        const rowsHeight = rows.reduce((total, row) => {
          const labelLines = wrapText(row.label, fonts.medium, 7, labelWidth - 14);
          const valueLines = row.values.map((value) => wrapText(value || "—", fonts.regular, 7, columnWidth - 10));
          return total + Math.max(19, Math.max(1, labelLines.length, ...valueLines.map((lines) => lines.length)) * 9 + 8);
        }, 0);
        if (rowsHeight + headerHeight + 30 <= 630
          && detailsY - rowsHeight - headerHeight - 30 < 76) newDetailsPage();
        const drawHeader = () => {
          if (detailsY < 110 + headerHeight) newDetailsPage();
          detailLine(title, true);
          details!.drawRectangle({ x: margin, y: detailsY - headerHeight + 4, width: contentWidth, height: headerHeight, color: charcoal });
          details!.drawText("INDICATEUR", { x: margin + 7, y: detailsY - 11, font: fonts.bold, size: 6, color: white });
          headings.forEach((lines, index) => {
            drawLines(details!, lines, {
              x: margin + labelWidth + index * columnWidth + 5,
              y: detailsY - 11, font: fonts.bold, size: 6, color: white, lineHeight: 7,
            });
          });
          detailsY -= headerHeight + 2;
        };
        drawHeader();
        rows.forEach((row, rowIndex) => {
          const labelLines = wrapText(row.label, fonts.medium, 7, labelWidth - 14);
          const valueLines = row.values.map((value) => wrapText(value || "—", fonts.regular, 7, columnWidth - 10));
          const totalLines = Math.max(1, labelLines.length, ...valueLines.map((lines) => lines.length));
          let offset = 0;
          while (offset < totalLines) {
            let capacity = Math.floor((detailsY - 80) / 9);
            if (capacity < 1) {
              newDetailsPage();
              drawHeader();
              capacity = Math.floor((detailsY - 80) / 9);
            }
            const count = Math.min(capacity, totalLines - offset);
            const rowHeight = Math.max(19, count * 9 + 8);
            details!.drawRectangle({
              x: margin, y: detailsY - rowHeight, width: contentWidth, height: rowHeight,
              color: rowIndex % 2 === 0 ? cream : white,
            });
            if (highlightLast) {
              details!.drawRectangle({
                x: margin + labelWidth + (columns.length - 1) * columnWidth,
                y: detailsY - rowHeight, width: columnWidth, height: rowHeight,
                color: yellow, opacity: 0.12,
              });
            }
            drawLines(details!, labelLines.slice(offset, offset + count), {
              x: margin + 7, y: detailsY - 12, font: fonts.medium, size: 7, color: black, lineHeight: 9,
            });
            valueLines.forEach((lines, index) => {
              lines.slice(offset, offset + count).forEach((line, lineIndex) => {
                const right = margin + labelWidth + (index + 1) * columnWidth - 5;
                details!.drawText(line, {
                  x: right - fonts.regular.widthOfTextAtSize(line, 7),
                  y: detailsY - 12 - lineIndex * 9, font: fonts.regular, size: 7, color: black,
                });
              });
            });
            detailsY -= rowHeight;
            offset += count;
          }
        });
        detailsY -= 12;
      };
      newDetailsPage();
      if (chart) {
        if (detailsY < 310) newDetailsPage();
        detailLine(chart.title, true);
        detailLine([chart.competition, chart.period, chart.unit].filter(Boolean).join(" · "));
        if (detailsY < 290) newDetailsPage();
        drawChart(details!, chart, { x: margin, y: detailsY - 195, width: contentWidth, height: 185 }, fonts);
        detailsY -= 211;
        if (chart.progress) {
          const progress = chart.progress.split(" · ");
          const boxWidth = (contentWidth - 10) / 2;
          ["Progression absolue", "Progression relative"].forEach((label, index) => {
            const x = margin + index * (boxWidth + 10);
            details!.drawRectangle({ x, y: detailsY - 37, width: boxWidth, height: 37, color: cream });
            details!.drawText(label.toLocaleUpperCase("fr"), {
              x: x + 10, y: detailsY - 12, font: fonts.bold, size: 6, color: grey,
            });
            details!.drawText(progress[index] ?? "—", {
              x: x + 10, y: detailsY - 29, font: fonts.black, size: 13, color: black,
            });
          });
          detailsY -= 46;
        }
      }
      const otherStatistics = athlete.summary.statistics.slice(statistics.length).filter((statistic) =>
        statistic.provenance !== "declared" || declaredSeasons.length === 0);
      detailTable("Autres statistiques", ["Valeur", "Source"], otherStatistics.map((statistic) => ({
        label: statistic.label,
        values: [
          formatStatisticValue(statistic.value, statistic.measure),
          recruitmentProvenanceLabel(statistic.provenance),
        ],
      })));
      if (declaredSeasons.length) {
        const sport = athlete.passport.passport?.data.sport;
        const catalog = buildDeclaredMetricCatalog(declaredSeasons, sport);
        const seasonColumns = Math.max(1, Math.floor((contentWidth - 160) / 72));
        chunks(declaredSeasons, seasonColumns).forEach((seasons, index) => {
          detailTable(
            `Historique des saisons · données déclarées${index ? " · suite" : ""}`,
            seasons.map((season) => season.season || "Non précisée"),
            catalog.map((metric) => ({
              label: metric.label,
              values: seasons.map((season) => {
                const value = findDeclaredMetric(season.metrics, metric.key, sport)?.value;
                return value ? formatStatisticValue(value, metric.measure) : "—";
              }),
            })),
            index === Math.ceil(declaredSeasons.length / seasonColumns) - 1,
          );
        });
      }
      if (remainingParagraphs.length) {
        detailLine("Présentation et argumentaire · suite", true);
        remainingParagraphs.forEach((paragraph) => detailLine(paragraph));
      }
      if (nameNeedsDetails || contextNeedsDetails) {
        detailLine("Identité sportive", true);
        if (nameNeedsDetails) detailLine(athlete.portfolio.displayName);
        if (contextNeedsDetails) detailLine(profileContext);
      }
      if (remainingStrengths.length) {
        detailLine("Points forts · suite", true);
        remainingStrengths.forEach((strength) => detailLine(`• ${strength}`));
      }
      if (lines.length > careerCount) {
        detailLine("Parcours · suite", true);
        lines.slice(careerCount).forEach((line) => detailLine(line));
      }
      if (!availabilityFits) {
        detailLine("Disponibilité", true);
        detailLine(athlete.summary.availability);
      }
      if (!highlightFits && highlight) {
        detailLine("Vidéo principale", true);
        detailLine(highlight.label);
      }
    }

  }

  summaryLinks.forEach(({ page, rect, athleteIndex }) => {
    const targetPage = pages[athletePageIndexes[athleteIndex]];
    if (!targetPage) return;
    addAnnotation(page, {
      Type: PDFName.of("Annot"),
      Subtype: PDFName.of("Link"),
      Rect: rect,
      Border: [0, 0, 0],
      Dest: [targetPage.ref, PDFName.of("Fit")],
    });
  });

  pages.forEach((page, index) => {
    if (index === 0) return;
    page.drawLine({
      start: { x: margin, y: 48 },
      end: { x: pageWidth - margin, y: 48 },
      thickness: 0.6,
      color: lightGrey,
    });
    page.drawText("KLIQUE · DOSSIER PRIVÉ DE RECRUTEMENT", {
      x: margin,
      y: 29,
      font: fonts.bold,
      size: 5.8,
      color: grey,
    });
    const pageNumber = `${index + 1} / ${pages.length}`;
    page.drawText(pageNumber, {
      x: pageWidth - margin - fonts.bold.widthOfTextAtSize(pageNumber, 6.5),
      y: 29,
      font: fonts.bold,
      size: 6.5,
      color: black,
    });
  });

  if (isHttpUrl(shareUrl)) {
    pdf.setSubject(`Dossier numérique privé : ${shareUrl}`);
  }
  annotationsByPage.forEach((annotations, page) => {
    page.node.set(PDFName.of("Annots"), pdf.context.obj(annotations));
  });
  return pdf.save();
};
