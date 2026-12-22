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
import type {
  RecruitmentDossierPublicAthlete,
  RecruitmentDossierPublicProjection,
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
};

const cleanText = (value: string): string => value
  .normalize("NFC")
  .replace(/\u202f/g, " ")
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

const initials = (value: string): string => value
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0]?.toLocaleUpperCase("fr") ?? "")
  .join("");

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
  let truncated = false;
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maximumWidth || !line) {
        line = candidate;
      } else {
        lines.push(line);
        line = word;
        if (lines.length >= maximumLines) {
          truncated = true;
          break;
        }
      }
    }
    if (truncated) break;
    if (line) lines.push(line);
    if (lines.length >= maximumLines) {
      truncated = paragraphs.indexOf(paragraph) < paragraphs.length - 1;
      break;
    }
  }
  const result = lines.slice(0, maximumLines);
  if ((truncated || lines.length > maximumLines) && result.length) {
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
  label: string,
  options: { x: number; y: number; width: number; height: number },
  fonts: Fonts,
) => {
  if (image) {
    page.drawImage(image, options);
    return;
  }
  page.drawRectangle({ ...options, color: charcoal });
  const text = initials(label);
  const size = Math.min(24, options.width / 3);
  const width = fonts.bold.widthOfTextAtSize(text, size);
  page.drawText(text, {
    x: options.x + (options.width - width) / 2,
    y: options.y + options.height / 2 - size / 3,
    font: fonts.bold,
    size,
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

const calculateAge = (birthDate: string | null | undefined, at: Date): number | null => {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(birth.getTime())) return null;
  let age = at.getUTCFullYear() - birth.getUTCFullYear();
  if (
    at.getUTCMonth() < birth.getUTCMonth()
    || (at.getUTCMonth() === birth.getUTCMonth() && at.getUTCDate() < birth.getUTCDate())
  ) age -= 1;
  return age >= 0 ? age : null;
};

const athleteCompetition = (athlete: RecruitmentDossierPublicAthlete): string =>
  athlete.passport.basketballStats[0]?.competition
  || athlete.passport.footballData?.seasons[0]?.competition
  || athlete.passport.badmintonData.rankings[0]?.discipline
  || athlete.passport.passport?.data.declaredSeasons?.[0]?.competition
  || athlete.passport.passport?.data.competition
  || "";

const athleteSeason = (athlete: RecruitmentDossierPublicAthlete): string =>
  athlete.passport.basketballStats[0]?.season
  || athlete.passport.footballData?.seasons[0]?.season
  || athlete.passport.passport?.data.declaredSeasons?.[0]?.season
  || "";

const careerLines = (athlete: RecruitmentDossierPublicAthlete): string[] => {
  const basketball = athlete.passport.basketballStats
    .slice(0, 3)
    .map((item) => `${item.season} · ${item.club} · ${item.competition}`);
  if (basketball.length) return basketball;
  const football = (athlete.passport.footballData?.career ?? [])
    .slice(0, 3)
    .map((item) => [
      [item.from, item.to].filter(Boolean).join("–"),
      item.club,
      item.team,
    ].filter(Boolean).join(" · "));
  if (football.length) return football;
  const declared = (athlete.passport.passport?.data.declaredCareer ?? [])
    .slice(0, 3)
    .map((item) => [
      item.season,
      item.club,
      item.team,
      item.competition,
    ].filter(Boolean).join(" · "));
  if (declared.length) return declared;
  return athlete.portfolio.clubTeam ? [athlete.portfolio.clubTeam] : [];
};

export const buildRecruitmentPdfChartSeries = (
  athlete: RecruitmentDossierPublicAthlete,
): RecruitmentPdfChartSeries | null => {
  const basketball = athlete.passport.basketballStats[0];
  const basketballGames = basketball?.gameDetails?.games
    .filter((game) => game.date && game.points !== null)
    .sort((left, right) => String(left.date).localeCompare(String(right.date)))
    .slice(-8) ?? [];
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
    .sort((left, right) => String(left.eventDate).localeCompare(String(right.eventDate)))
    .slice(-8);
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

  const rankings = athlete.passport.badmintonData.rankings
    .filter((ranking) => ranking.rank !== null)
    .sort((left, right) => left.year - right.year || left.week - right.week)
    .slice(-8);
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
  const minimum = Math.max(0, rawMinimum - padding);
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
    const value = minimum + index * spread / 2;
    page.drawText(value.toFixed(value % 1 === 0 ? 0 : 1), {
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

  coordinates.forEach((coordinate) => {
    page.drawCircle({
      x: coordinate.x,
      y: coordinate.y,
      size: 3.2,
      color: black,
      borderColor: yellow,
      borderWidth: 1.2,
    });
    const value = coordinate.point.value.toFixed(coordinate.point.value % 1 === 0 ? 0 : 1);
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
  const [coverVisual, logoVisual, ...portraitVisuals] = await Promise.all([
    loadRecruitmentPdfVisual(projection.coverImageUrl, { width: 1190, height: 1684, fit: "cover" }),
    loadRecruitmentPdfVisual(projection.agency.logoUrl, { width: 320, height: 320, fit: "contain" }),
    ...projection.athletes.map((athlete) =>
      loadRecruitmentPdfVisual(
        athlete.passport.passport?.data.portraitUrl || athlete.portfolio.portraitUrl,
        {
        width: 480,
        height: 600,
        fit: "cover",
        },
      )),
  ]);
  const coverImage = coverVisual.status === "loaded" ? await pdf.embedPng(coverVisual.bytes) : null;
  const logoImage = logoVisual.status === "loaded" ? await pdf.embedPng(logoVisual.bytes) : null;
  const portraitImages = await Promise.all(portraitVisuals.map((visual) =>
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
  const coverTitle = wrapText(projection.title, fonts.black, 31, 430);
  drawLines(cover, coverTitle, {
    x: margin,
    y: 665,
    font: fonts.black,
    size: 31,
    color: white,
    lineHeight: 34,
  });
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
    if (groupIndex === 0) {
      const introductionLines = wrapText(projection.introduction, fonts.regular, 9.5, 328);
      drawLines(page, introductionLines.slice(0, 5), {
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
      page.drawText(cleanText(athlete.portfolio.displayName), {
        x: 162,
        y: y - 39,
        font: fonts.black,
        size: 16,
        color: black,
      });
      page.drawText(cleanText([
        athlete.portfolio.positionDiscipline || athlete.portfolio.sport,
        athlete.portfolio.clubTeam,
      ].filter(Boolean).join(" · ")), {
        x: 162,
        y: y - 62,
        font: fonts.medium,
        size: 8.5,
        color: grey,
      });
      const identity = [
        athlete.portfolio.country,
        athlete.portfolio.heightCm ? `${athlete.portfolio.heightCm} cm` : null,
        calculateAge(athlete.portfolio.birthDate, generatedAt) !== null
          ? `${calculateAge(athlete.portfolio.birthDate, generatedAt)} ans`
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
  });

  const introductionLines = wrapText(projection.introduction, fonts.regular, 11, contentWidth);
  const introductionOverflow = projection.athletes.length === 1
    ? introductionLines
    : introductionLines.slice(5);
  chunks(introductionOverflow, 42).forEach((lines, index) => {
    if (lines.length === 0) return;
    const page = pdf.addPage([pageWidth, pageHeight]);
    pages.push(page);
    page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
    drawSectionLabel(page, index === 0 ? "Présentation" : "Présentation · suite", margin, 790, fonts, yellow);
    page.drawText("Le projet du dossier", {
      x: margin,
      y: 746,
      font: fonts.black,
      size: 25,
      color: black,
    });
    drawLines(page, lines, {
      x: margin,
      y: 700,
      font: fonts.regular,
      size: 11,
      color: black,
      lineHeight: 16,
    });
  });

  if (projection.comparison.length && projection.athletes.length >= 2) {
    const comparisonAthleteGroups = chunks(
      projection.athletes.map((athlete, index) => ({ athlete, index })),
      3,
    );
    const metricGroups = chunks(projection.comparison, 4);
    comparisonAthleteGroups.forEach((athleteGroup, athleteGroupIndex) => {
      metricGroups.forEach((metricGroup, metricGroupIndex) => {
        const page = pdf.addPage([pageWidth, pageHeight]);
        pages.push(page);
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
        page.drawText(cleanText([
          season,
          competition,
          athleteGroupIndex + metricGroupIndex > 0 ? "suite" : null,
        ].filter(Boolean).join(" · ")), {
          x: margin,
          y: 722,
          font: fonts.regular,
          size: 8,
          color: grey,
        });

        const labelWidth = 116;
        const columnWidth = (contentWidth - labelWidth) / athleteGroup.length;
        athleteGroup.forEach(({ athlete, index }, columnIndex) => {
          const x = margin + labelWidth + columnIndex * columnWidth;
          drawImageFallback(page, portraitImages[index], athlete.portfolio.displayName, {
            x: x + 8,
            y: 629,
            width: 48,
            height: 64,
          }, fonts);
          const nameLines = wrapText(athlete.portfolio.displayName, fonts.bold, 8, columnWidth - 66, 2);
          drawLines(page, nameLines, {
            x: x + 64,
            y: 677,
            font: fonts.bold,
            size: 8,
            color: black,
            lineHeight: 10,
          });
          page.drawText(cleanText(athlete.portfolio.positionDiscipline || athlete.portfolio.sport), {
            x: x + 64,
            y: 644,
            font: fonts.regular,
            size: 6.5,
            color: grey,
          });
        });

        const characteristicRows = [
          ["Club", (athlete: RecruitmentDossierPublicAthlete) => athlete.portfolio.clubTeam || "—"],
          ["Nationalité", (athlete: RecruitmentDossierPublicAthlete) => athlete.portfolio.country || "—"],
          ["Taille", (athlete: RecruitmentDossierPublicAthlete) =>
            athlete.portfolio.heightCm ? `${athlete.portfolio.heightCm} cm` : "—"],
          ["Âge", (athlete: RecruitmentDossierPublicAthlete) => {
            const age = calculateAge(athlete.portfolio.birthDate, generatedAt);
            return age === null ? "—" : `${age} ans`;
          }],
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
          athleteGroup.forEach(({ athlete }, columnIndex) => {
            const x = margin + labelWidth + columnIndex * columnWidth;
            const value = cleanText(getter(athlete));
            const lines = wrapText(value, fonts.medium, 7, columnWidth - 14, 1);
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
        metricGroup.forEach((metric, metricIndex) => {
          const metricValues = athleteGroup.map(({ athlete }) => {
            const value = metric.values.find((entry) =>
              entry.athleteIdentityId === athlete.portfolio.athleteIdentityId)?.value ?? "";
            const numeric = Number(value.replace(",", ".").replace(/[^\d.-]/g, ""));
            return { value, numeric: Number.isFinite(numeric) ? numeric : null };
          });
          const maximum = Math.max(1, ...metricValues.map((entry) => entry.numeric ?? 0));
          const unit = /points?/i.test(metric.label) ? "PTS / MATCH"
            : /passes?/i.test(metric.label) ? "AST / MATCH"
              : /matchs?/i.test(metric.label) ? "MATCHS"
                : metric.label.toLocaleUpperCase("fr");
          page.drawRectangle({
            x: margin,
            y: y - 58,
            width: contentWidth,
            height: 64,
            color: metricIndex % 2 === 0 ? charcoal : black,
          });
          page.drawText(cleanText(metric.label), {
            x: margin + 10,
            y: y - 14,
            font: fonts.bold,
            size: 8,
            color: white,
          });
          page.drawText(unit, {
            x: margin + 10,
            y: y - 30,
            font: fonts.regular,
            size: 5.5,
            color: yellow,
          });
          metricValues.forEach((entry, columnIndex) => {
            const x = margin + labelWidth + columnIndex * columnWidth;
            page.drawText(cleanText(entry.value || "—"), {
              x: x + 7,
              y: y - 16,
              font: fonts.black,
              size: 11,
              color: white,
            });
            page.drawRectangle({
              x: x + 7,
              y: y - 42,
              width: columnWidth - 18,
              height: 5,
              color: grey,
            });
            if (entry.numeric !== null) {
              page.drawRectangle({
                x: x + 7,
                y: y - 42,
                width: (columnWidth - 18) * entry.numeric / maximum,
                height: 5,
                color: yellow,
              });
            }
          });
          y -= 72;
        });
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
    const athleteNameLines = wrapText(athlete.portfolio.displayName, fonts.black, 25, 350, 2);
    drawLines(page, athleteNameLines, {
      x: margin,
      y: 704,
      font: fonts.black,
      size: 25,
      color: white,
      lineHeight: 29,
    });
    page.drawText(cleanText([
      athlete.portfolio.positionDiscipline || athlete.portfolio.sport,
      athlete.portfolio.clubTeam,
    ].filter(Boolean).join(" · ")), {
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

    const passportData = athlete.passport.passport?.data;
    const age = calculateAge(passportData?.birthDate ?? athlete.portfolio.birthDate, generatedAt);
    const identity = [
      passportData?.nationalities?.map((item) => item.countryName).join(" · ")
        || athlete.portfolio.country,
      age === null ? null : `${age} ans`,
      passportData?.heightCm || athlete.portfolio.heightCm
        ? `${passportData?.heightCm ?? athlete.portfolio.heightCm} cm`
        : null,
    ].filter(Boolean);
    let identityX = margin;
    identity.forEach((value) => {
      const text = cleanText(String(value));
      const width = fonts.bold.widthOfTextAtSize(text, 7) + 18;
      page.drawRectangle({ x: identityX, y: 592, width, height: 20, color: cream });
      page.drawText(text, {
        x: identityX + 9,
        y: 599,
        font: fonts.bold,
        size: 7,
        color: black,
      });
      identityX += width + 6;
    });
    if (athlete.portfolio.availability) {
      page.drawRectangle({ x: 355, y: 580, width: 202, height: 32, color: yellow });
      page.drawText("DISPONIBILITÉ", {
        x: 365,
        y: 599,
        font: fonts.bold,
        size: 5.5,
        color: black,
      });
      const availability = wrapText(athlete.portfolio.availability, fonts.bold, 7, 182);
      drawLines(page, availability.slice(0, 2), {
        x: 365,
        y: 586,
        font: fonts.bold,
        size: 7,
        color: black,
        lineHeight: 8,
      });
    }

    drawSectionLabel(page, "Pourquoi ce profil ?", margin, 548, fonts);
    const argumentLines = wrapText(athlete.argument, fonts.regular, 9, 318);
    drawLines(page, argumentLines.slice(0, 7), {
      x: margin,
      y: 522,
      font: fonts.regular,
      size: 9,
      color: black,
      lineHeight: 13,
    });

    const statistics = athlete.portfolio.keyStatistics?.slice(0, 3) ?? [];
    if (statistics.length) {
      drawSectionLabel(page, "Repères statistiques", margin, 413, fonts);
      statistics.forEach((statistic, statisticIndex) => {
        const x = margin + statisticIndex * 104;
        page.drawRectangle({ x, y: 340, width: 94, height: 55, color: cream });
        page.drawText(cleanText(statistic.value), {
          x: x + 10,
          y: 368,
          font: fonts.black,
          size: 15,
          color: black,
        });
        const statisticLabel = /^points$/i.test(statistic.label)
          ? "POINTS / MATCH"
          : /^passes$/i.test(statistic.label)
            ? "PASSES DÉCISIVES / MATCH"
            : statistic.label.toLocaleUpperCase("fr");
        page.drawText(cleanText(statisticLabel), {
          x: x + 10,
          y: 350,
          font: fonts.bold,
          size: 5.5,
          color: grey,
        });
      });
    }

    const chart = buildRecruitmentPdfChartSeries(athlete);
    if (chart) {
      drawSectionLabel(page, chart.title, margin, 307, fonts);
      page.drawText(cleanText([chart.competition, chart.period, chart.unit].filter(Boolean).join(" · ")), {
        x: margin,
        y: 291,
        font: fonts.regular,
        size: 6,
        color: grey,
      });
      drawChart(page, chart, { x: margin, y: 90, width: 318, height: 185 }, fonts);
    }

    page.drawRectangle({ x: 379, y: 90, width: 178, height: 458, color: cream });
    drawSectionLabel(page, "Parcours récent", 393, 520, fonts);
    let careerY = 496;
    const lines = careerLines(athlete);
    if (lines.length) {
      lines.forEach((line) => {
        page.drawCircle({ x: 397, y: careerY + 2, size: 2.2, color: yellow });
        careerY = drawLines(page, wrapText(line, fonts.medium, 7, 143, 3), {
          x: 406,
          y: careerY,
          font: fonts.medium,
          size: 7,
          color: black,
          lineHeight: 10,
        }) - 12;
      });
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

    if (isHttpUrl(shareUrl) && athlete.passport.passport) {
      page.drawRectangle({ x: 393, y: 145, width: 150, height: 34, color: black });
      page.drawText("OUVRIR LE PLAYER PASSPORT", {
        x: 404,
        y: 158,
        font: fonts.bold,
        size: 6.2,
        color: white,
      });
      addUriLink(page, shareUrl, [393, 145, 543, 179]);
    }

    const highlights = [
      ...(athlete.passport.footballData?.highlights ?? []),
      ...(athlete.passport.passport?.data.mediaLinks ?? []),
    ]
      .filter((highlight) => isHttpUrl(highlight.url))
      .slice(0, 1);
    for (const highlight of highlights) {
      const qr = await pdf.embedPng(await QRCode.toDataURL(highlight.url, {
        errorCorrectionLevel: "H",
        margin: 1,
        width: 180,
      }));
      page.drawImage(qr, { x: 393, y: 92, width: 42, height: 42 });
      page.drawText("HIGHLIGHT AUTORISÉ", {
        x: 443,
        y: 118,
        font: fonts.bold,
        size: 5.5,
        color: black,
      });
      drawLines(page, wrapText(highlight.label, fonts.regular, 6, 98, 2), {
        x: 443,
        y: 106,
        font: fonts.regular,
        size: 6,
        color: grey,
        lineHeight: 8,
      });
      addUriLink(page, highlight.url, [393, 92, 543, 136]);
    }

    chunks(argumentLines.slice(7), 45).forEach((lines, continuationIndex) => {
      const continuation = pdf.addPage([pageWidth, pageHeight]);
      pages.push(continuation);
      continuation.drawRectangle({
        x: 0,
        y: 0,
        width: pageWidth,
        height: pageHeight,
        color: paper,
      });
      drawSectionLabel(
        continuation,
        `Profil ${String(athleteIndex + 1).padStart(2, "0")} · argumentaire`,
        margin,
        790,
        fonts,
        yellow,
      );
      continuation.drawText(
        cleanText(`${athlete.portfolio.displayName}${continuationIndex ? " · suite" : ""}`),
        {
          x: margin,
          y: 746,
          font: fonts.black,
          size: 25,
          color: black,
        },
      );
      drawLines(continuation, lines, {
        x: margin,
        y: 700,
        font: fonts.regular,
        size: 10,
        color: black,
        lineHeight: 15,
      });
    });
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
