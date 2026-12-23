import type {
  AthletePassportBadmintonDiscipline,
  AthletePassportBadmintonData,
  AthletePassportBadmintonDocumentedHonour,
  AthletePassportBadmintonInterclubSeason,
  AthletePassportBadmintonMatch,
  AthletePassportBadmintonTournament,
  AthletePassportCrmProjectReference,
  AthletePassportData,
} from "@/types/athlete-passport";
import { declaredSeasonMetricRows } from "@/lib/athlete-passports/declared-performance";
import { nationalityFlagSvg } from "@/lib/athlete-passports/nationalities";
import {
  badmintonPerformanceMatches,
  bestDocumentedBadmintonRank,
  latestBadmintonRankings,
  summarizeBadmintonPerformance,
} from "@/lib/athlete-passports/badminton-performance";

export type BadmintonPassportPage =
  | { id: string; kind: "profile"; title: string }
  | { id: string; kind: "project"; title: string }
  | {
    id: string;
    kind: "path";
    title: string;
    tournaments: AthletePassportBadmintonTournament[];
    continuation: number;
  }
  | {
    id: string;
    kind: "interclubs";
    title: string;
    seasons: AthletePassportBadmintonInterclubSeason[];
    continuation: number;
  }
  | {
    id: string;
    kind: "documented-honours";
    title: string;
    honours: AthletePassportBadmintonDocumentedHonour[];
    continuation: number;
  }
  | { id: string; kind: "explorer"; title: string }
  | {
    id: string;
    kind: "declared";
    title: string;
    declaredKind: "profile" | "career" | "media";
    rows: Array<{ label: string; value: string }>;
  }
  | {
    id: string;
    kind: "honours";
    title: string;
    honours: AthletePassportData["honours"];
    continuation: number;
  }
  | {
    id: string;
    kind: "gallery";
    title: string;
    gallery: AthletePassportData["gallery"];
    continuation: number;
  }
  | {
    id: string;
    kind: "career";
    title: string;
    tournament: AthletePassportBadmintonTournament;
    discipline: AthletePassportBadmintonDiscipline;
    matches: AthletePassportBadmintonMatch[];
    continuation: number;
  };

export type BadmintonPassportExportInput = {
  data: AthletePassportData;
  tournaments: AthletePassportBadmintonTournament[];
  badmintonData: AthletePassportBadmintonData;
  crmReference: AthletePassportCrmProjectReference;
};

const pageWidth = 1200;
const pageHeight = 1500;
const disciplineLabels: Record<AthletePassportBadmintonDiscipline, string> = {
  simple: "Simple",
  double: "Double",
  mixte: "Mixte",
};

const slugify = (value: string): string => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

const formatDate = (value: string | null): string => {
  if (!value) return "Date non renseignée";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("fr-CH", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
};

const tournamentPeriod = (tournament: AthletePassportBadmintonTournament): string => {
  const from = formatDate(tournament.eventDateFrom);
  if (!tournament.eventDateTo || tournament.eventDateTo === tournament.eventDateFrom) return from;
  return `${from} – ${formatDate(tournament.eventDateTo)}`;
};

export const badmintonPassportProjectItems = (
  input: BadmintonPassportExportInput,
): Array<{ label: string; value: string }> => [
  { label: "Objectif", value: input.crmReference.objective },
  { label: "Projection long terme", value: input.crmReference.longTerm },
  { label: "Domaines souhaités", value: input.crmReference.desiredAreas },
  { label: "Disponibilité", value: input.data.sportingProject.availability },
  { label: "Projets recherchés", value: input.data.sportingProject.soughtProjects },
  { label: "Formation", value: input.data.sportingProject.education },
  { label: "Diplôme", value: input.data.sportingProject.diploma },
  { label: "Langues", value: input.data.sportingProject.languages },
].filter((item) => item.value.trim());

export const buildBadmintonPassportPages = (
  input: BadmintonPassportExportInput,
): BadmintonPassportPage[] => {
  const pages: BadmintonPassportPage[] = [{ id: "profile", kind: "profile", title: "Profil" }];
  if (badmintonPassportProjectItems(input).length > 0) {
    pages.push({ id: "project", kind: "project", title: "Projet" });
  }
  if ((input.data.biography ?? "").trim() || (input.data.strengths ?? []).length > 0) {
    pages.push({
      id: "declared-profile",
      kind: "declared",
      title: "Déclaratif",
      declaredKind: "profile",
      rows: [
        { label: "Biographie", value: input.data.biography ?? "" },
        { label: "Points forts", value: (input.data.strengths ?? []).join(" · ") },
      ].filter((item) => item.value.trim()),
    });
  }
  const declaredCareer = input.data.declaredCareer ?? [];
  const declaredSeasons = input.data.declaredSeasons ?? [];
  const declaredPageCount = Math.max(
    Math.ceil(declaredCareer.length / 4),
    Math.ceil(declaredSeasons.length / 2),
  );
  for (let index = 0; index < declaredPageCount; index += 1) {
    const career = declaredCareer.slice(index * 4, index * 4 + 4);
    const seasons = declaredSeasons.slice(index * 2, index * 2 + 2);
    pages.push({
      id: `declared-career-${index}`,
      kind: "declared",
      title: "Déclaratif",
      declaredKind: "career",
      rows: [
        ...career.map((entry) => ({
          label: entry.season || "Parcours",
          value: [entry.club, entry.team, entry.competition, entry.role, entry.summary]
            .filter(Boolean).join(" · "),
        })),
        ...seasons.flatMap((season) => declaredSeasonMetricRows(season, input.data.sport)
          .map((metric) => ({
          label: `${season.season} · ${metric.label}`,
          value: metric.value,
        }))),
      ],
    });
  }
  for (let index = 0; index < (input.data.mediaLinks ?? []).length; index += 6) {
    pages.push({
      id: `declared-media-${index / 6}`,
      kind: "declared",
      title: "Médias",
      declaredKind: "media",
      rows: (input.data.mediaLinks ?? []).slice(index, index + 6).map((media) => ({
        label: media.kind === "highlight" ? "Highlight déclaré" : "Vidéo déclarée",
        value: `${media.label} · ${media.url}`,
      })),
    });
  }
  const pathTournaments = input.tournaments;
  if (input.data.clubTeam.trim() || pathTournaments.length > 0) {
    const chunks = Math.max(1, Math.ceil(pathTournaments.length / 6));
    for (let index = 0; index < chunks; index += 1) {
      pages.push({
        id: `path-${index}`,
        kind: "path",
        title: "Parcours",
        tournaments: pathTournaments.slice(index * 6, index * 6 + 6),
        continuation: index,
      });
    }
  }
  for (let index = 0; index < input.badmintonData.interclubs.length; index += 5) {
    pages.push({
      id: `interclubs-${index / 5}`,
      kind: "interclubs",
      title: "Interclubs",
      seasons: input.badmintonData.interclubs.slice(index, index + 5),
      continuation: index / 5,
    });
  }
  for (let index = 0; index < input.data.honours.length; index += 6) {
    pages.push({
      id: `honours-${index / 6}`,
      kind: "honours",
      title: "Palmarès",
      honours: input.data.honours.slice(index, index + 6),
      continuation: index / 6,
    });
  }
  for (let index = 0; index < input.badmintonData.documentedHonours.length; index += 6) {
    pages.push({
      id: `documented-honours-${index / 6}`,
      kind: "documented-honours",
      title: "Palmarès officiel",
      honours: input.badmintonData.documentedHonours.slice(index, index + 6),
      continuation: index / 6,
    });
  }
  if (
    input.badmintonData.rankings.length > 0
    || badmintonPerformanceMatches(input.tournaments, input.badmintonData).length > 0
  ) {
    pages.push({ id: "explorer", kind: "explorer", title: "Performance" });
  }
  for (let index = 0; index < input.data.gallery.length; index += 4) {
    pages.push({
      id: `gallery-${index / 4}`,
      kind: "gallery",
      title: "Galerie",
      gallery: input.data.gallery.slice(index, index + 4),
      continuation: index / 4,
    });
  }
  for (const tournament of input.tournaments) {
    for (const discipline of tournament.disciplines) {
      for (let index = 0; index < discipline.matches.length; index += 6) {
        pages.push({
          id: `${tournament.id}-${discipline.discipline}-${index / 6}`,
          kind: "career",
          title: "Carrière",
          tournament,
          discipline: discipline.discipline,
          matches: discipline.matches.slice(index, index + 6),
          continuation: index / 6,
        });
      }
    }
  }
  return pages;
};

const loadImage = (source: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`Impossible de charger le visuel d’export : ${source}`));
  image.src = source;
});

const loadSvgImage = (svg: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error("Un drapeau ne peut pas être intégré à l’export."));
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
});

const roundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
};

const drawText = (
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  options: { color?: string; weight?: number; maxWidth?: number } = {},
) => {
  context.fillStyle = options.color ?? "#11100d";
  context.font = `${options.weight ?? 500} ${size}px Arial, sans-serif`;
  context.fillText(text, x, y, options.maxWidth);
};

const wrapText = (
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 5,
): number => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let line = "";
  let lines = 0;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
      continue;
    }
    context.fillText(line, x, y + lines * lineHeight);
    lines += 1;
    if (lines >= maxLines) return y + lines * lineHeight;
    line = word;
  }
  if (line && lines < maxLines) {
    context.fillText(line, x, y + lines * lineHeight);
    lines += 1;
  }
  return y + lines * lineHeight;
};

const drawCover = (
  context: CanvasRenderingContext2D,
) => {
  drawText(context, "KLIQUE · PLAYER PASSPORT", 60, 72, 20, { weight: 900 });
  context.textAlign = "right";
  drawText(context, "PRIVÉ", 1140, 72, 18, { weight: 900 });
  context.textAlign = "left";
  context.strokeStyle = "rgba(17, 16, 13, 0.18)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(60, 92);
  context.lineTo(1140, 92);
  context.stroke();
  context.fillStyle = "#f2d13d";
  context.fillRect(60, 110, 75, 12);
};

const drawFooter = (context: CanvasRenderingContext2D, pageNumber: number, total: number) => {
  context.strokeStyle = "rgba(17, 16, 13, 0.18)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(60, 1425);
  context.lineTo(1140, 1425);
  context.stroke();
  drawText(context, "APP.KLIQUE.CH", 60, 1470, 17, { color: "#68645b", weight: 800 });
  context.textAlign = "right";
  drawText(context, `${pageNumber} / ${total}`, 1140, 1470, 17, {
    color: "#68645b",
    weight: 800,
  });
  context.textAlign = "left";
};

const drawPageHeading = (
  context: CanvasRenderingContext2D,
  eyebrow: string,
  title: string,
  continuation = false,
) => {
  drawText(context, eyebrow.toUpperCase(), 150, 178, 17, { color: "#68645b", weight: 900 });
  context.fillStyle = "#f2d13d";
  context.fillRect(60, 165, 70, 10);
  drawText(context, `${title.toUpperCase()}${continuation ? " · SUITE" : ""}`, 60, 245, 58, {
    weight: 900,
    maxWidth: 1080,
  });
};

const drawProfile = async (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
) => {
  const imageX = 60;
  const imageY = 145;
  const imageWidth = 1080;
  const imageHeight = input.data.shortPresentation.trim() ? 760 : 1210;
  context.fillStyle = "#d3ccbc";
  context.fillRect(imageX, imageY, imageWidth, imageHeight);
  if (input.data.portraitUrl) {
    const image = await loadImage(input.data.portraitUrl);
    const ratio = Math.max(imageWidth / image.width, imageHeight / image.height);
    const width = image.width * ratio;
    const height = image.height * ratio;
    context.save();
    context.beginPath();
    context.rect(imageX, imageY, imageWidth, imageHeight);
    context.clip();
    context.drawImage(
      image,
      imageX + (imageWidth - width) / 2,
      imageY + (imageHeight - height) / 2,
      width,
      height,
    );
    context.restore();
  } else {
    drawText(context, input.data.athleteName.split(/\s+/).map((part) => part[0] ?? "").slice(0, 2).join(""), 600, 570, 180, {
      weight: 900,
    });
  }
  const gradient = context.createLinearGradient(0, imageY + imageHeight * 0.42, 0, imageY + imageHeight);
  gradient.addColorStop(0, "rgba(17, 16, 13, 0)");
  gradient.addColorStop(1, "rgba(17, 16, 13, 0.92)");
  context.fillStyle = gradient;
  context.fillRect(imageX, imageY + imageHeight * 0.42, imageWidth, imageHeight * 0.58);
  const identityY = imageY + imageHeight - 190;
  context.fillStyle = "#f2d13d";
  context.fillRect(95, identityY - 92, 220, 38);
  drawText(context, "PROFIL BADMINTON", 107, identityY - 66, 18, { color: "#11100d", weight: 900 });
  drawText(context, input.data.athleteName.toUpperCase(), 95, identityY, 62, {
    color: "#ffffff",
    weight: 900,
    maxWidth: 1010,
  });
  let chipX = 95;
  let chipY = identityY + 45;
  for (const nationality of input.crmReference.nationalities ?? []) {
    const chipWidth = Math.max(150, nationality.countryName.length * 12 + 64);
    if (chipX + chipWidth > 1110) {
      chipX = 95;
      chipY += 42;
    }
    context.fillStyle = "rgba(17, 16, 13, 0.72)";
    roundedRect(context, chipX, chipY, chipWidth, 34, 17);
    context.fill();
    let textX = chipX + 12;
    const flagSvg = nationalityFlagSvg(nationality.countryCode);
    if (flagSvg) {
      const flag = await loadSvgImage(flagSvg);
      context.drawImage(flag, textX, chipY + 6, 32, 22);
      textX += 42;
    }
    drawText(context, nationality.countryName, textX, chipY + 24, 17, {
      color: "#ffffff",
      weight: 800,
    });
    chipX += chipWidth + 10;
  }
  const facts = [
    input.data.positionDiscipline !== "-" ? input.data.positionDiscipline : "",
    input.data.clubTeam,
  ].filter((value) => value.trim());
  if (facts.length > 0) {
    drawText(context, facts.join(" · ").toUpperCase(), 95, Math.min(imageY + imageHeight - 30, chipY + 78), 22, {
      color: "#ffffff",
      weight: 900,
      maxWidth: 1010,
    });
  }
  const rankingFamilies = [
    { family: "national" as const, label: "CLASSEMENT NATIONAL" },
    { family: "junior" as const, label: "JUNIOR SERIES" },
  ].map((entry) => ({
    ...entry,
    rankings: latestBadmintonRankings(input.badmintonData.rankings, entry.family),
  })).filter((entry) => entry.rankings.length > 0);
  let rankingY = imageY + 35;
  for (const entry of rankingFamilies) {
    const height = 50 + entry.rankings.length * 38;
    context.fillStyle = "rgba(17, 16, 13, 0.82)";
    roundedRect(context, 720, rankingY, 385, height, 12);
    context.fill();
    drawText(context, entry.label, 742, rankingY + 28, 15, {
      color: "#f2d13d",
      weight: 900,
    });
    entry.rankings.forEach((ranking, index) => {
      const lineY = rankingY + 58 + index * 38;
      drawText(context, disciplineLabels[ranking.discipline].toUpperCase(), 742, lineY, 14, {
        color: "#ffffff",
        weight: 800,
      });
      context.textAlign = "right";
      drawText(context, ranking.rank === null ? "—" : `#${ranking.rank}`, 1080, lineY, 24, {
        color: "#ffffff",
        weight: 900,
      });
      context.textAlign = "left";
    });
    rankingY += height + 12;
  }
  if (input.data.shortPresentation.trim()) {
    context.font = "700 27px Arial, sans-serif";
    context.fillStyle = "#11100d";
    wrapText(context, input.data.shortPresentation, 70, 980, 1060, 38, 8);
  }
};

const drawInterclubs = (
  context: CanvasRenderingContext2D,
  page: Extract<BadmintonPassportPage, { kind: "interclubs" }>,
) => {
  drawPageHeading(context, "Carrière", "Clubs & interclubs", page.continuation > 0);
  let y = 300;
  for (const season of page.seasons) {
    const completed = season.matches.filter((match) =>
      match.outcome === "victory" || match.outcome === "defeat");
    const victories = completed.filter((match) => match.outcome === "victory").length;
    context.fillStyle = "rgba(255, 255, 255, 0.62)";
    context.fillRect(60, y, 1080, 174);
    context.fillStyle = "#f2d13d";
    context.fillRect(60, y, 10, 174);
    drawText(context, season.season.toUpperCase(), 95, y + 38, 17, {
      color: "#68645b",
      weight: 900,
    });
    drawText(context, season.club.toUpperCase(), 95, y + 82, 30, {
      weight: 900,
      maxWidth: 680,
    });
    drawText(context, `${season.team} · ${season.division}`, 95, y + 116, 18, {
      color: "#68645b",
      weight: 800,
      maxWidth: 680,
    });
    context.textAlign = "right";
    drawText(context, `${season.matches.length} MATCHS`, 1105, y + 58, 18, {
      weight: 900,
    });
    drawText(context, completed.length === 0 ? "BILAN INCOMPLET" : `${victories} V · ${completed.length - victories} D`, 1105, y + 94, 17, {
      color: completed.length === 0 ? "#68645b" : "#166534",
      weight: 900,
    });
    context.textAlign = "left";
    drawText(context, season.provenance.coverage === "complete" ? "COUVERTURE COMPLÈTE" : "COUVERTURE PARTIELLE", 95, y + 151, 14, {
      color: "#68645b",
      weight: 800,
    });
    y += 194;
  }
};

const drawDocumentedHonours = (
  context: CanvasRenderingContext2D,
  page: Extract<BadmintonPassportPage, { kind: "documented-honours" }>,
) => {
  drawPageHeading(context, "Preuves officielles", "Palmarès documenté", page.continuation > 0);
  let y = 300;
  for (const honour of page.honours) {
    context.fillStyle = "rgba(255, 255, 255, 0.62)";
    context.fillRect(60, y, 1080, 148);
    context.fillStyle = "#f2d13d";
    context.fillRect(60, y, 1080, 8);
    drawText(context, `${honour.year} · ${honour.kind === "winner" ? "VICTOIRE" : "FINALE"}`, 90, y + 42, 17, {
      color: "#68645b",
      weight: 900,
    });
    drawText(context, honour.tournament, 90, y + 88, 27, {
      weight: 900,
      maxWidth: 1010,
    });
    drawText(context, honour.event, 90, y + 122, 18, {
      color: "#68645b",
      weight: 800,
      maxWidth: 1010,
    });
    y += 168;
  }
};

const drawExplorer = (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
) => {
  drawPageHeading(context, "Performance", "Explorateur badminton");
  const matches = badmintonPerformanceMatches(input.tournaments, input.badmintonData);
  const summary = summarizeBadmintonPerformance(matches);
  const national = latestBadmintonRankings(input.badmintonData.rankings, "national");
  const best = bestDocumentedBadmintonRank(input.badmintonData.rankings);
  const cards = [
    { label: "MATCHS DOCUMENTÉS", value: String(summary.matches) },
    { label: "VICTOIRES", value: String(summary.victories) },
    { label: "DÉFAITES", value: String(summary.defeats) },
    {
      label: "TAUX DE VICTOIRE",
      value: summary.winRate === null ? "—" : `${Math.round(summary.winRate * 100)} %`,
    },
    { label: "SETS GAGNÉS", value: summary.setsWon === null ? "—" : String(summary.setsWon) },
    { label: "SETS PERDUS", value: summary.setsLost === null ? "—" : String(summary.setsLost) },
  ];
  cards.forEach((card, index) => {
    const x = 60 + (index % 3) * 370;
    const y = 300 + Math.floor(index / 3) * 145;
    context.fillStyle = index === 0 ? "#11100d" : "rgba(255, 255, 255, 0.62)";
    context.fillRect(x, y, 350, 125);
    drawText(context, card.label, x + 24, y + 34, 14, {
      color: index === 0 ? "#f2d13d" : "#68645b",
      weight: 900,
    });
    drawText(context, card.value, x + 24, y + 92, 48, {
      color: index === 0 ? "#ffffff" : "#11100d",
      weight: 900,
    });
  });
  drawText(context, "CLASSEMENT NATIONAL ACTUEL", 60, 640, 17, {
    color: "#68645b",
    weight: 900,
  });
  national.forEach((ranking, index) => {
    const x = 60 + index * 370;
    context.fillStyle = "rgba(255, 255, 255, 0.62)";
    context.fillRect(x, 675, 350, 180);
    context.fillStyle = "#f2d13d";
    context.fillRect(x, 675, 350, 8);
    drawText(context, disciplineLabels[ranking.discipline].toUpperCase(), x + 24, 718, 17, {
      weight: 900,
    });
    drawText(context, ranking.rank === null ? "—" : `#${ranking.rank}`, x + 24, 785, 52, {
      weight: 900,
    });
    drawText(context, ranking.points === null ? "Points non documentés" : `${ranking.points.toLocaleString("fr-CH")} points`, x + 24, 828, 16, {
      color: "#68645b",
      weight: 800,
    });
  });
  context.fillStyle = "#11100d";
  context.fillRect(60, 910, 1080, 190);
  drawText(context, "MEILLEUR CLASSEMENT DOCUMENTÉ", 90, 958, 16, {
    color: "#f2d13d",
    weight: 900,
  });
  drawText(context, best?.rank === null || best === null ? "—" : `#${best.rank}`, 90, 1040, 66, {
    color: "#ffffff",
    weight: 900,
  });
  if (best) {
    drawText(context, `${disciplineLabels[best.discipline]} · ${best.family === "national" ? "National" : "Junior"} · S${best.week}/${best.year}`, 280, 1020, 22, {
      color: "#ffffff",
      weight: 850,
      maxWidth: 800,
    });
  }
  drawText(context, "Les ruptures et valeurs manquantes restent visibles ; aucune donnée n’est interpolée.", 60, 1190, 18, {
    color: "#68645b",
    weight: 800,
    maxWidth: 1080,
  });
};

const drawProject = (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
) => {
  drawPageHeading(context, "Projet", "Projet sportif");
  for (const [index, item] of badmintonPassportProjectItems(input).entries()) {
    const x = index % 2 === 0 ? 60 : 610;
    const y = 300 + Math.floor(index / 2) * 245;
    context.fillStyle = "rgba(255, 255, 255, 0.62)";
    context.fillRect(x, y, 530, 210);
    context.fillStyle = "#f2d13d";
    context.fillRect(x, y, 530, 8);
    drawText(context, item.label.toUpperCase(), x + 25, y + 45, 16, { color: "#68645b", weight: 900 });
    context.font = "750 24px Arial, sans-serif";
    context.fillStyle = "#11100d";
    wrapText(context, item.value, x + 25, y + 85, 480, 31, 4);
  }
};

const drawDeclared = (
  context: CanvasRenderingContext2D,
  page: Extract<BadmintonPassportPage, { kind: "declared" }>,
) => {
  drawPageHeading(
    context,
    "Données déclarées",
    page.declaredKind === "profile"
      ? "Profil & identité sportive"
      : page.declaredKind === "career"
        ? "Parcours & statistiques"
        : "Vidéos & highlights",
  );
  page.rows.forEach((row, index) => {
    const y = 300 + index * 155;
    context.fillStyle = "rgba(255, 255, 255, 0.62)";
    context.fillRect(60, y, 1080, 130);
    context.fillStyle = "#f2d13d";
    context.fillRect(60, y, 8, 130);
    drawText(context, row.label.toUpperCase(), 92, y + 38, 16, {
      color: "#68645b",
      weight: 900,
      maxWidth: 1000,
    });
    context.font = "750 21px Arial, sans-serif";
    context.fillStyle = "#11100d";
    wrapText(context, row.value, 92, y + 76, 980, 27, 2);
  });
  drawText(
    context,
    "Déclaration de l’agence · distincte des données officielles",
    60,
    1260,
    17,
    { color: "#68645b", weight: 800, maxWidth: 1080 },
  );
};

const drawPath = (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
  page: Extract<BadmintonPassportPage, { kind: "path" }>,
) => {
  drawPageHeading(context, "Carrière", "Parcours", page.continuation > 0);
  const stages = [
    ...(page.continuation === 0 && input.data.clubTeam.trim()
      ? [{ period: "Club / équipe", title: input.data.clubTeam, detail: "" }]
      : []),
    ...page.tournaments.map((tournament) => ({
      period: tournamentPeriod(tournament),
      title: tournament.title,
      detail: tournament.disciplines.map((group) => disciplineLabels[group.discipline]).join(" · "),
    })),
  ];
  let y = 300;
  for (const stage of stages) {
    context.strokeStyle = "rgba(17, 16, 13, 0.22)";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(75, y + 22);
    context.lineTo(75, y + 134);
    context.stroke();
    context.fillStyle = "#f2d13d";
    context.beginPath();
    context.arc(75, y + 22, 10, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "rgba(255, 255, 255, 0.62)";
    context.fillRect(100, y, 1040, 120);
    context.fillStyle = "#f2d13d";
    context.fillRect(100, y, 8, 120);
    drawText(context, stage.period.toUpperCase(), 130, y + 36, 16, { color: "#68645b", weight: 900 });
    drawText(context, stage.title.toUpperCase(), 130, y + 76, 25, { weight: 900, maxWidth: 960 });
    if (stage.detail) {
      drawText(context, stage.detail, 130, y + 104, 16, { color: "#68645b", weight: 800 });
    }
    y += 138;
  }
  if (page.tournaments.length > 0) {
    context.fillStyle = "rgba(255, 255, 255, 0.55)";
    context.fillRect(60, 1345, 1080, 48);
    context.fillStyle = "#f2d13d";
    context.fillRect(60, 1345, 7, 48);
    drawText(context, "Parcours documenté par les matchs collectés ; le parcours complet n’est pas attesté.", 82, 1376, 16, {
      color: "#68645b",
      weight: 800,
    });
  }
};

const drawHonours = (
  context: CanvasRenderingContext2D,
  page: Extract<BadmintonPassportPage, { kind: "honours" }>,
) => {
  drawPageHeading(context, "Repères", "Palmarès", page.continuation > 0);
  let y = 300;
  for (const honour of page.honours) {
    context.fillStyle = "rgba(255, 255, 255, 0.62)";
    context.fillRect(60, y, 1080, 140);
    context.fillStyle = "#f2d13d";
    context.fillRect(60, y, 1080, 8);
    drawText(context, `${honour.period} · ${honour.status === "validated" ? "VÉRIFIÉ" : "BROUILLON"}`, 90, y + 42, 16, {
      color: "#68645b",
      weight: 900,
    });
    drawText(context, honour.fact, 90, y + 92, 26, { weight: 900, maxWidth: 1010 });
    y += 160;
  }
};

const drawGallery = async (
  context: CanvasRenderingContext2D,
  page: Extract<BadmintonPassportPage, { kind: "gallery" }>,
) => {
  drawPageHeading(context, "Images", "Galerie", page.continuation > 0);
  for (let index = 0; index < page.gallery.length; index += 1) {
    const item = page.gallery[index];
    const x = 60 + (index % 2) * 550;
    const y = 300 + Math.floor(index / 2) * 520;
    const image = await loadImage(item.url);
    context.save();
    context.beginPath();
    context.rect(x, y, 530, 430);
    context.clip();
    const ratio = Math.max(530 / image.width, 430 / image.height);
    const width = image.width * ratio;
    const height = image.height * ratio;
    context.drawImage(image, x + (530 - width) / 2, y + (430 - height) / 2, width, height);
    context.restore();
    if (item.caption.trim()) {
      drawText(context, item.caption, x, y + 462, 18, { weight: 800, maxWidth: 530 });
    }
  }
};

const drawCareer = (
  context: CanvasRenderingContext2D,
  page: Extract<BadmintonPassportPage, { kind: "career" }>,
) => {
  drawPageHeading(context, "Carrière", page.tournament.title, page.continuation > 0);
  context.fillStyle = "#f2d13d";
  context.fillRect(60, 275, 160, 42);
  drawText(context, disciplineLabels[page.discipline].toUpperCase(), 80, 304, 18, { weight: 900 });
  context.textAlign = "right";
  drawText(context, tournamentPeriod(page.tournament).toUpperCase(), 1140, 304, 17, {
    color: "#68645b",
    weight: 900,
  });
  context.textAlign = "left";
  const columns = [60, 230, 690, 920, 1140];
  context.fillStyle = "#11100d";
  context.fillRect(60, 345, 1080, 46);
  ["RÉSULTAT", "RENCONTRE", "TOUR", "SCORE"].forEach((label, index) => {
    drawText(context, label, columns[index] + 16, 376, 15, { color: "#ffffff", weight: 900 });
  });
  let y = 391;
  for (const match of page.matches) {
    context.fillStyle = page.matches.indexOf(match) % 2 === 0 ? "rgba(255, 255, 255, 0.58)" : "rgba(255, 255, 255, 0.25)";
    context.fillRect(60, y, 1080, 142);
    drawText(context, match.outcomeLabel.toUpperCase(), 76, y + 35, 17, {
      color: match.outcome === "victory" ? "#166534" : match.outcome === "defeat" ? "#991b1b" : "#374151",
      weight: 900,
    });
    drawText(context, match.verificationStatus === "verified" ? "VÉRIFIÉ" : match.verificationStatus === "disputed" ? "CONTESTÉ" : "À VÉRIFIER", 76, y + 64, 13, {
      color: "#68645b",
      weight: 800,
    });
    drawText(context, match.opponents, 246, y + 35, 19, { weight: 900, maxWidth: 410 });
    if (match.partner) {
      drawText(context, `avec ${match.partner}`, 246, y + 64, 15, { color: "#68645b", weight: 700, maxWidth: 410 });
    }
    drawText(context, match.round || match.tableau, 706, y + 35, 17, { weight: 800, maxWidth: 190 });
    if (match.eventDate) {
      drawText(context, formatDate(match.eventDate), 706, y + 64, 14, { color: "#68645b", weight: 700 });
    }
    drawText(context, match.athleteScore, 936, y + 35, 18, { weight: 900, maxWidth: 185 });
    if (match.explicitRanking !== null) {
      drawText(context, `Classement publié : ${match.explicitRanking}`, 936, y + 64, 13, {
        color: "#68645b",
        weight: 800,
        maxWidth: 185,
      });
    }
    y += 142;
  }
  context.fillStyle = "rgba(255, 255, 255, 0.55)";
  context.fillRect(60, 1345, 1080, 48);
  context.fillStyle = "#f2d13d";
  context.fillRect(60, 1345, 7, 48);
  drawText(context, page.tournament.coverageNote, 82, 1376, 15, {
    color: "#68645b",
    weight: 800,
    maxWidth: 1035,
  });
};

const renderPage = async (
  input: BadmintonPassportExportInput,
  page: BadmintonPassportPage,
  pageNumber: number,
  total: number,
  scale: number,
): Promise<HTMLCanvasElement> => {
  const canvas = document.createElement("canvas");
  canvas.width = pageWidth * scale;
  canvas.height = pageHeight * scale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Le navigateur ne permet pas de préparer l’export.");
  context.scale(scale, scale);
  context.fillStyle = "#f3efe3";
  context.fillRect(0, 0, pageWidth, pageHeight);
  drawCover(context);
  if (page.kind === "profile") await drawProfile(context, input);
  if (page.kind === "project") drawProject(context, input);
  if (page.kind === "path") drawPath(context, input, page);
  if (page.kind === "interclubs") drawInterclubs(context, page);
  if (page.kind === "honours") drawHonours(context, page);
  if (page.kind === "documented-honours") drawDocumentedHonours(context, page);
  if (page.kind === "explorer") drawExplorer(context, input);
  if (page.kind === "gallery") await drawGallery(context, page);
  if (page.kind === "career") drawCareer(context, page);
  if (page.kind === "declared") drawDeclared(context, page);
  drawFooter(context, pageNumber, total);
  return canvas;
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

export const downloadBadmintonPassportPdf = async (
  input: BadmintonPassportExportInput,
): Promise<void> => {
  const pages = buildBadmintonPassportPages(input);
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Player Passport · ${input.data.athleteName}`);
  pdf.setAuthor("KLIQUE");
  for (let index = 0; index < pages.length; index += 1) {
    const canvas = await renderPage(input, pages[index], index + 1, pages.length, 1);
    const png = await pdf.embedPng(await (await canvasBlob(canvas)).arrayBuffer());
    const pdfPage = pdf.addPage([640, 800]);
    pdfPage.drawImage(png, { x: 0, y: 0, width: 640, height: 800 });
  }
  const bytes = await pdf.save();
  downloadBlob(
    new Blob([new Uint8Array(bytes).buffer as ArrayBuffer], { type: "application/pdf" }),
    `player-passport-${slugify(input.data.athleteName)}.pdf`,
  );
};

export const downloadBadmintonPassportPng = async (
  input: BadmintonPassportExportInput,
  pageIndex: number,
): Promise<void> => {
  const pages = buildBadmintonPassportPages(input);
  const page = pages[pageIndex];
  if (!page) throw new Error("La fiche ouverte n’est pas disponible pour l’export PNG.");
  const canvas = await renderPage(input, page, pageIndex + 1, pages.length, 2);
  downloadBlob(
    await canvasBlob(canvas),
    `player-passport-${slugify(input.data.athleteName)}-${page.id}.png`,
  );
};
