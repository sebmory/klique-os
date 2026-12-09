import type {
  AthletePassportBadmintonDiscipline,
  AthletePassportBadmintonMatch,
  AthletePassportBadmintonTournament,
  AthletePassportCrmProjectReference,
  AthletePassportData,
} from "@/types/athlete-passport";

export type BadmintonPassportPage =
  | { id: string; kind: "profile" | "project" | "path" | "honours" | "gallery"; title: string }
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

export const buildBadmintonPassportPages = (
  input: BadmintonPassportExportInput,
): BadmintonPassportPage[] => {
  const pages: BadmintonPassportPage[] = [
    { id: "profile", kind: "profile", title: "Profil" },
    { id: "project", kind: "project", title: "Projet" },
    { id: "path", kind: "path", title: "Parcours" },
    { id: "honours", kind: "honours", title: "Palmarès" },
    { id: "gallery", kind: "gallery", title: "Galerie" },
  ];
  for (const tournament of input.tournaments) {
    for (const discipline of tournament.disciplines) {
      for (let index = 0; index < discipline.matches.length; index += 5) {
        pages.push({
          id: `${tournament.id}-${discipline.discipline}-${index / 5}`,
          kind: "career",
          title: "Carrière",
          tournament,
          discipline: discipline.discipline,
          matches: discipline.matches.slice(index, index + 5),
          continuation: index / 5,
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
  context.fillStyle = options.color ?? "#111827";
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
  page: BadmintonPassportPage,
  athleteName: string,
) => {
  context.fillStyle = "#f3d53b";
  context.fillRect(0, 0, pageWidth, 190);
  drawText(context, "KLIQUE · PLAYER PASSPORT", 70, 72, 26, { weight: 800 });
  drawText(context, "PRIVÉ", 1050, 72, 22, { weight: 800 });
  drawText(context, page.title.toUpperCase(), 70, 142, 42, { weight: 900 });
  context.textAlign = "right";
  drawText(context, athleteName.toUpperCase(), 1130, 142, 24, {
    weight: 800,
    maxWidth: 480,
  });
  context.textAlign = "left";
};

const drawFooter = (context: CanvasRenderingContext2D, pageNumber: number, total: number) => {
  context.fillStyle = "#111827";
  context.fillRect(0, 1425, pageWidth, 75);
  drawText(context, "app.klique.ch", 70, 1473, 22, { color: "#ffffff", weight: 700 });
  context.textAlign = "right";
  drawText(context, `${pageNumber} / ${total}`, 1130, 1473, 22, {
    color: "#ffffff",
    weight: 700,
  });
  context.textAlign = "left";
};

const drawLabelValue = (
  context: CanvasRenderingContext2D,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number,
): number => {
  drawText(context, label.toUpperCase(), x, y, 18, { color: "#6b7280", weight: 800 });
  context.font = "700 30px Arial, sans-serif";
  context.fillStyle = "#111827";
  return wrapText(context, value || "Non renseigné", x, y + 42, width, 38, 4) + 32;
};

const drawProfile = async (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
) => {
  if (input.data.portraitUrl) {
    const image = await loadImage(input.data.portraitUrl);
    context.save();
    roundedRect(context, 70, 250, 400, 500, 28);
    context.clip();
    const ratio = Math.max(400 / image.width, 500 / image.height);
    const width = image.width * ratio;
    const height = image.height * ratio;
    context.drawImage(image, 70 + (400 - width) / 2, 250 + (500 - height) / 2, width, height);
    context.restore();
  }
  context.fillStyle = "#f3d53b";
  roundedRect(context, 520, 250, 610, 56, 16);
  context.fill();
  drawText(context, "PROFIL BADMINTON", 548, 288, 24, { weight: 900 });
  let y = 375;
  y = drawLabelValue(context, "Identité", input.data.athleteName, 520, y, 610);
  y = drawLabelValue(context, "Club / équipe", input.data.clubTeam, 520, y, 610);
  y = drawLabelValue(
    context,
    "Discipline",
    input.data.positionDiscipline === "-" ? "" : input.data.positionDiscipline,
    520,
    y,
    610,
  );
  const nationalities = input.crmReference.nationalities?.map((item) => item.countryName).join(" · ") ?? "";
  drawLabelValue(context, "Nationalité(s) confirmée(s)", nationalities, 520, y, 610);
  context.fillStyle = "#f8fafc";
  roundedRect(context, 70, 820, 1060, 470, 24);
  context.fill();
  drawText(context, "PRÉSENTATION", 110, 880, 22, { color: "#6b7280", weight: 800 });
  context.font = "600 31px Arial, sans-serif";
  context.fillStyle = "#111827";
  wrapText(
    context,
    input.data.shortPresentation || "Présentation en préparation.",
    110,
    940,
    980,
    42,
    7,
  );
};

const drawProject = (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
) => {
  const items = [
    ["Objectif CRM", input.crmReference.objective],
    ["Projection long terme", input.crmReference.longTerm],
    ["Domaines recherchés", input.crmReference.desiredAreas],
    ["Disponibilité confirmée", input.data.sportingProject.availability],
    ["Projets recherchés", input.data.sportingProject.soughtProjects],
    ["Formation", input.data.sportingProject.education],
    ["Langues", input.data.sportingProject.languages],
  ] as const;
  let y = 270;
  for (const [label, value] of items) {
    context.fillStyle = "#f8fafc";
    roundedRect(context, 70, y, 1060, 128, 18);
    context.fill();
    drawText(context, label.toUpperCase(), 105, y + 36, 17, { color: "#6b7280", weight: 800 });
    context.font = "700 26px Arial, sans-serif";
    context.fillStyle = "#111827";
    wrapText(context, value || "Non renseigné", 105, y + 78, 990, 32, 2);
    y += 145;
  }
};

const drawPath = (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
) => {
  let y = 270;
  y = drawLabelValue(context, "Club / équipe CRM", input.data.clubTeam, 80, y, 1040);
  drawText(context, "TOURNOIS DOCUMENTÉS", 80, y + 20, 20, { color: "#6b7280", weight: 800 });
  y += 70;
  for (const tournament of input.tournaments.slice(0, 7)) {
    context.fillStyle = "#f8fafc";
    roundedRect(context, 80, y, 1040, 120, 18);
    context.fill();
    drawText(context, tournamentPeriod(tournament), 110, y + 38, 18, {
      color: "#6b7280",
      weight: 800,
    });
    drawText(context, tournament.title, 110, y + 82, 27, { weight: 800, maxWidth: 960 });
    y += 140;
  }
  drawText(
    context,
    "Parcours construit à partir des seuls matchs collectés ; aucune exhaustivité n’est déduite.",
    80,
    1355,
    19,
    { color: "#92400e", weight: 700, maxWidth: 1040 },
  );
};

const drawHonours = (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
) => {
  if (input.data.honours.length === 0) {
    drawText(context, "Aucun palmarès vérifié enregistré.", 80, 320, 32, {
      color: "#6b7280",
      weight: 700,
    });
    return;
  }
  let y = 270;
  for (const honour of input.data.honours.slice(0, 7)) {
    context.fillStyle = honour.status === "validated" ? "#ecfdf5" : "#fffbeb";
    roundedRect(context, 80, y, 1040, 130, 18);
    context.fill();
    drawText(context, `${honour.period} · ${honour.status === "validated" ? "VÉRIFIÉ" : "BROUILLON"}`, 110, y + 36, 17, {
      color: honour.status === "validated" ? "#166534" : "#92400e",
      weight: 800,
    });
    drawText(context, honour.fact, 110, y + 82, 27, { weight: 800, maxWidth: 960 });
    y += 150;
  }
};

const drawGallery = async (
  context: CanvasRenderingContext2D,
  input: BadmintonPassportExportInput,
) => {
  if (input.data.gallery.length === 0) {
    drawText(context, "Galerie en préparation.", 80, 320, 32, {
      color: "#6b7280",
      weight: 700,
    });
    return;
  }
  const items = input.data.gallery.slice(0, 4);
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const x = 70 + (index % 2) * 535;
    const y = 250 + Math.floor(index / 2) * 535;
    const image = await loadImage(item.url);
    context.save();
    roundedRect(context, x, y, 500, 430, 20);
    context.clip();
    const ratio = Math.max(500 / image.width, 430 / image.height);
    const width = image.width * ratio;
    const height = image.height * ratio;
    context.drawImage(image, x + (500 - width) / 2, y + (430 - height) / 2, width, height);
    context.restore();
    drawText(context, item.caption || "Visuel", x, y + 468, 21, { weight: 800, maxWidth: 500 });
  }
};

const drawCareer = (
  context: CanvasRenderingContext2D,
  page: Extract<BadmintonPassportPage, { kind: "career" }>,
) => {
  drawText(context, page.tournament.title, 70, 255, 34, { weight: 900, maxWidth: 1060 });
  drawText(context, tournamentPeriod(page.tournament), 70, 300, 20, {
    color: "#6b7280",
    weight: 700,
  });
  const continuation = page.continuation > 0 ? ` · SUITE ${page.continuation + 1}` : "";
  drawText(
    context,
    `${disciplineLabels[page.discipline].toUpperCase()}${continuation}`,
    70,
    360,
    24,
    { color: "#92400e", weight: 900 },
  );
  let y = 400;
  for (const match of page.matches) {
    context.fillStyle = match.outcome === "victory" ? "#ecfdf5" : match.outcome === "defeat" ? "#fef2f2" : "#f8fafc";
    roundedRect(context, 70, y, 1060, 172, 20);
    context.fill();
    drawText(context, match.outcomeLabel.toUpperCase(), 100, y + 38, 18, {
      color: match.outcome === "victory" ? "#166534" : match.outcome === "defeat" ? "#991b1b" : "#374151",
      weight: 900,
    });
    drawText(context, `${match.tableau}${match.round ? ` · ${match.round}` : ""}`, 430, y + 38, 18, {
      color: "#6b7280",
      weight: 700,
      maxWidth: 670,
    });
    drawText(context, `vs ${match.opponents}`, 100, y + 82, 25, { weight: 800, maxWidth: 1000 });
    drawText(
      context,
      `${match.partner ? `Avec ${match.partner} · ` : ""}${match.athleteScore} · ${
        match.verificationStatus === "verified"
          ? "vérifié"
          : match.verificationStatus === "disputed"
            ? "contesté"
            : "à vérifier"
      }`,
      100,
      y + 124,
      21,
      { color: "#374151", weight: 700, maxWidth: 1000 },
    );
    if (match.explicitRanking !== null) {
      drawText(context, `Classement final explicite : ${match.explicitRanking}`, 100, y + 154, 17, {
        color: "#92400e",
        weight: 800,
      });
    }
    y += 188;
  }
  drawText(context, page.tournament.coverageNote, 70, 1370, 18, {
    color: "#92400e",
    weight: 700,
    maxWidth: 1060,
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
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, pageWidth, pageHeight);
  drawCover(context, page, input.data.athleteName);
  if (page.kind === "profile") await drawProfile(context, input);
  if (page.kind === "project") drawProject(context, input);
  if (page.kind === "path") drawPath(context, input);
  if (page.kind === "honours") drawHonours(context, input);
  if (page.kind === "gallery") await drawGallery(context, input);
  if (page.kind === "career") drawCareer(context, page);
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
