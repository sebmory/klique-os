import type {
  AthletePassportData,
  AthletePassportFootballData,
} from "@/types/athlete-passport";
import { declaredSeasonMetricRows } from "@/lib/athlete-passports/declared-performance";

export type FootballExportPage = {
  id: string;
  section: "profile" | "availability" | "career" | "honours" | "media";
  eyebrow: string;
  title: string;
  subtitle: string;
  rows: Array<{ label: string; value: string }>;
};

const value = (input: string | number | null | undefined): string =>
  input === null || input === undefined || input === "" ? "—" : String(input);

const contractLabels = {
  under_contract: "Sous contrat",
  free_agent: "Agent libre",
  amateur: "Amateur",
  unknown: "Non précisé",
} as const;

const participationLabel = {
  roster_only: "Effectif seulement",
  match_sheet: "Feuille de match",
  unused_substitute: "Remplaçant non utilisé",
  starter: "Titulaire",
  substitute_entered: "Entré en jeu",
  participation_unknown: "Participation inconnue",
} as const;

export const buildFootballExportPages = (
  data: AthletePassportData,
  football: AthletePassportFootballData,
): FootballExportPage[] => {
  const profile = football.profile;
  const pages: FootballExportPage[] = [{
    id: "profile",
    section: "profile",
    eyebrow: "Player Passport",
    title: data.athleteName,
    subtitle: [profile?.club || data.clubTeam, profile?.team, profile?.division]
      .filter(Boolean).join(" · "),
    rows: [
      { label: "Poste", value: value(profile?.primaryPosition ?? data.positionDiscipline) },
      { label: "Taille", value: profile?.heightCm || data.heightCm ? `${profile?.heightCm ?? data.heightCm} cm` : "—" },
      { label: "Poids", value: profile?.weightKg || data.weightKg ? `${profile?.weightKg ?? data.weightKg} kg` : "—" },
      { label: "Pied fort", value: value(profile?.strongFoot) },
      { label: "Présentation", value: value(profile?.sportingPresentation || data.shortPresentation) },
      { label: "Qualités", value: value(profile?.qualities.join(" · ") || data.strengths?.join(" · ")) },
      { label: "Projet", value: value(profile?.project) },
      { label: "Biographie", value: value(data.biography) },
    ],
  }];
  const availability = football.availability;
  if (availability && Object.values(availability).some((item) =>
    Array.isArray(item) ? item.length > 0 : item !== null && item !== "")) {
    pages.push({
      id: "availability",
      section: "availability",
      eyebrow: "Disponibilité sportive",
      title: availability.contractStatus
        ? contractLabels[availability.contractStatus]
        : "Projet sportif",
      subtitle: availability.availableFrom
        ? `Disponible dès le ${availability.availableFrom}`
        : "",
      rows: [
        { label: "Niveau recherché", value: value(availability.soughtLevel) },
        { label: "Mobilité", value: value(availability.mobility) },
        { label: "Régions", value: value(availability.soughtRegions.join(" · ")) },
        { label: "Pays", value: value(availability.soughtCountries.join(" · ")) },
        { label: "Essais", value: availability.openToTrials === null ? "—" : availability.openToTrials ? "Ouvert" : "Non" },
        { label: "Représentation", value: value(availability.representation) },
      ],
    });
  }
  if (football.career.length > 0) {
    pages.push({
      id: "career",
      section: "career",
      eyebrow: "Carrière",
      title: "Parcours",
      subtitle: `${football.career.length} étape(s) documentée(s)`,
      rows: football.career.map((period) => ({
        label: [period.from, period.to].filter(Boolean).join(" → ") || "Période non précisée",
        value: [period.club, period.team, period.division].filter(Boolean).join(" · "),
      })),
    });
  }
  const declaredCareer = data.declaredCareer ?? [];
  const declaredSeasons = data.declaredSeasons ?? [];
  const declaredPageCount = Math.max(
    Math.ceil(declaredCareer.length / 4),
    Math.ceil(declaredSeasons.length / 2),
  );
  for (let index = 0; index < declaredPageCount; index += 1) {
    const career = declaredCareer.slice(index * 4, index * 4 + 4);
    const seasons = declaredSeasons.slice(index * 2, index * 2 + 2);
    pages.push({
      id: `declared-career-${index}`,
      section: "career",
      eyebrow: "Données déclarées",
      title: "Parcours & statistiques",
      subtitle: "Déclaration de l’agence · distincte des données officielles",
      rows: [
        ...career.map((period) => ({
          label: period.season || "Parcours déclaré",
          value: [
            period.club,
            period.team,
            period.competition,
            period.role,
            period.summary,
          ].filter(Boolean).join(" · "),
        })),
        ...seasons.flatMap((season) => declaredSeasonMetricRows(season, data.sport)
          .map((metric) => ({
          label: `${season.season} · ${metric.label}`,
          value: metric.value,
        }))),
      ],
    });
  }
  for (const season of football.seasons) {
    const matches = football.matches.filter((match) => match.seasonId === season.id);
    pages.push({
      id: `season-${season.id}`,
      section: "career",
      eyebrow: `${season.season} · ${season.competition}`,
      title: [season.club, season.team].filter(Boolean).join(" · "),
      subtitle: [season.division, `${matches.length} match(s) détaillé(s)`]
        .filter(Boolean).join(" · "),
      rows: [
        { label: "Apparitions", value: value(season.totals.appearances) },
        { label: "Titularisations", value: value(season.totals.starts) },
        { label: "Minutes", value: value(season.totals.minutes) },
        { label: "Buts / passes", value: `${value(season.totals.goals)} / ${value(season.totals.assists)}` },
        ...matches.slice(0, 10).map((match) => ({
          label: match.eventDate ?? "Date inconnue",
          value: `${match.opponent} · ${match.score || "score inconnu"} · ${participationLabel[match.presenceStatus]}`,
        })),
      ],
    });
  }
  if (football.documentedHonours.length > 0 || data.honours.length > 0) {
    pages.push({
      id: "honours",
      section: "honours",
      eyebrow: "Palmarès",
      title: "Repères documentés",
      subtitle: "Aucun titre ou résultat n’est déduit automatiquement.",
      rows: [
        ...football.documentedHonours.map((honour) => ({
          label: honour.period,
          value: `${honour.fact} · ${honour.competition}`,
        })),
        ...data.honours.filter((honour) => honour.status === "validated").map((honour) => ({
          label: honour.period,
          value: honour.fact,
        })),
      ],
    });
  }
  if (football.highlights.length > 0 || data.gallery.length > 0 || (data.mediaLinks ?? []).length > 0) {
    pages.push({
      id: "media",
      section: "media",
      eyebrow: "Médias",
      title: "Highlights & galerie",
      subtitle: `${data.gallery.length} photo(s) · ${football.highlights.length + (data.mediaLinks ?? []).length} lien(s)`,
      rows: [
        ...football.highlights.map((highlight) => ({
          label: "Vidéo documentée",
          value: highlight.label,
        })),
        ...(data.mediaLinks ?? []).map((media) => ({
          label: media.kind === "highlight" ? "Highlight déclaré" : "Vidéo déclarée",
          value: media.label,
        })),
      ],
    });
  }
  return pages;
};

const wrap = (
  context: CanvasRenderingContext2D,
  text: string,
  maximumWidth: number,
): string[] => {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (context.measureText(candidate).width > maximumWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
};

const renderPage = (page: FootballExportPage): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.width = 2400;
  canvas.height = 3000;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Le navigateur ne permet pas l’export graphique.");
  context.fillStyle = "#f3efe3";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#11100d";
  context.fillRect(0, 0, canvas.width, 180);
  context.fillStyle = "#f2d13d";
  context.fillRect(1840, 0, 560, 180);
  context.font = "900 44px Arial";
  context.fillStyle = "#ffffff";
  context.fillText("KLIQUE · PLAYER PASSPORT", 140, 112);
  context.fillStyle = "#11100d";
  context.fillText("FOOTBALL", 1990, 112);
  context.font = "900 44px Arial";
  context.fillStyle = "#665f4e";
  context.fillText(page.eyebrow.toUpperCase(), 150, 360);
  context.font = "900 132px Arial";
  context.fillStyle = "#11100d";
  const titleLines = wrap(context, page.title, 2100);
  titleLines.slice(0, 2).forEach((line, index) => context.fillText(line, 150, 535 + index * 138));
  context.font = "700 43px Arial";
  context.fillStyle = "#665f4e";
  wrap(context, page.subtitle, 2100).slice(0, 2)
    .forEach((line, index) => context.fillText(line, 150, 820 + index * 56));
  let y = 990;
  for (const row of page.rows.slice(0, 13)) {
    context.fillStyle = "#ffffff";
    context.fillRect(130, y, 2140, 130);
    context.fillStyle = "#f2d13d";
    context.fillRect(130, y, 20, 130);
    context.font = "900 32px Arial";
    context.fillStyle = "#665f4e";
    context.fillText(row.label.toUpperCase(), 190, y + 48);
    context.font = "700 38px Arial";
    context.fillStyle = "#11100d";
    const lines = wrap(context, row.value, 1970).slice(0, 2);
    lines.forEach((line, index) => context.fillText(line, 190, y + 93 + index * 42));
    y += lines.length > 1 ? 170 : 150;
    if (y > 2700) break;
  }
  context.fillStyle = "#11100d";
  context.fillRect(0, 2880, canvas.width, 120);
  context.font = "800 32px Arial";
  context.fillStyle = "#ffffff";
  context.fillText("PRIVÉ · APP.KLIQUE.CH", 150, 2955);
  return canvas;
};

const canvasBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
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

const slug = (input: string): string =>
  input.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "athlete";

export const downloadFootballPassportPng = async (
  page: FootballExportPage,
  athleteName: string,
) => {
  downloadBlob(
    await canvasBlob(renderPage(page)),
    `player-passport-${slug(athleteName)}-${page.id}.png`,
  );
};

export const downloadFootballPassportPdf = async (
  pages: FootballExportPage[],
  athleteName: string,
) => {
  if (pages.length === 0) throw new Error("Aucune page n’est disponible pour l’export.");
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Player Passport · ${athleteName}`);
  pdf.setAuthor("KLIQUE");
  pdf.setCreator("KLIQUE OS");
  for (const page of pages) {
    const image = await pdf.embedPng(await (await canvasBlob(renderPage(page))).arrayBuffer());
    const pdfPage = pdf.addPage([640, 800]);
    pdfPage.drawImage(image, { x: 0, y: 0, width: 640, height: 800 });
  }
  downloadBlob(
    new Blob([new Uint8Array(await pdf.save()).buffer], { type: "application/pdf" }),
    `player-passport-${slug(athleteName)}.pdf`,
  );
};

export const downloadFootballChartPng = async (
  athleteName: string,
  title: string,
  points: Array<{ label: string; value: number }>,
) => {
  if (points.length === 0) throw new Error("Aucune donnée n’est disponible pour ce graphique.");
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 1000;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Le navigateur ne permet pas l’export graphique.");
  context.fillStyle = "#11100d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = "900 64px Arial";
  context.fillStyle = "#f2d13d";
  context.fillText(title, 100, 120);
  context.font = "700 28px Arial";
  context.fillStyle = "#ffffff";
  context.fillText(athleteName, 100, 170);
  const maximum = Math.max(...points.map((point) => point.value), 1);
  const chartHeight = 600;
  const barWidth = Math.max(12, Math.min(90, 1300 / points.length - 16));
  const gap = (1300 - barWidth * points.length) / Math.max(points.length - 1, 1);
  points.forEach((point, index) => {
    const height = Math.max(4, point.value / maximum * chartHeight);
    const x = 150 + index * (barWidth + gap);
    context.fillStyle = "#f2d13d";
    context.fillRect(x, 820 - height, barWidth, height);
    context.save();
    context.translate(x + barWidth / 2, 870);
    context.rotate(-Math.PI / 4);
    context.fillStyle = "#ffffff";
    context.font = "700 22px Arial";
    context.fillText(point.label, 0, 0);
    context.restore();
  });
  downloadBlob(
    await canvasBlob(canvas),
    `player-passport-${slug(athleteName)}-graphique.png`,
  );
};
