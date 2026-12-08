export type BasketballPerformanceEvolutionPoint = {
  season: string;
  average: number | null;
  averageLabel: string | null;
  totalLabel: string | null;
  games: number;
  current: boolean;
  selected: boolean;
};

export type BasketballPerformanceMatchPoint = {
  gameId: string;
  dateLabel: string;
  shortDateLabel: string;
  opponent: string;
  value: number | null;
  valueLabel: string;
};

export type BasketballPerformanceChartsExportInput = {
  athleteName: string;
  competition: string;
  season: string;
  currentSeason: boolean;
  metric: {
    key: string;
    label: string;
    chartLabel: string;
    matchLabel: string;
    unit: string;
    supportsBest: boolean;
  };
  coverageLabel: string;
  establishedParticipationCount: number | null;
  documentedValueCount: number;
  evolution: BasketballPerformanceEvolutionPoint[];
  matches: BasketballPerformanceMatchPoint[];
  exportedAt?: Date;
};

export type BasketballPerformanceChartPage =
  | {
      kind: "evolution";
      pageNumber: number;
      pageCount: number;
      points: BasketballPerformanceEvolutionPoint[];
    }
  | {
      kind: "matches";
      pageNumber: number;
      pageCount: number;
      chunkNumber: number;
      chunkCount: number;
      startMatchNumber: number;
      endMatchNumber: number;
      totalMatchCount: number;
      matches: BasketballPerformanceMatchPoint[];
    };

const canvasWidth = 2400;
const canvasHeight = 1500;
const matchChunkSize = 12;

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

const numberFormatter = new Intl.NumberFormat("fr-CH", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const shootingMetricKeys = new Set([
  "fieldGoals",
  "twoPoints",
  "threePoints",
  "freeThrows",
]);

export const buildBasketballPerformanceChartPages = (
  input: BasketballPerformanceChartsExportInput,
): BasketballPerformanceChartPage[] => {
  const matchChunks: BasketballPerformanceMatchPoint[][] = [];
  if (input.matches.length === 0) {
    matchChunks.push([]);
  } else {
    for (let index = 0; index < input.matches.length; index += matchChunkSize) {
      matchChunks.push(input.matches.slice(index, index + matchChunkSize));
    }
  }
  const pageCount = 1 + matchChunks.length;
  return [
    {
      kind: "evolution",
      pageNumber: 1,
      pageCount,
      points: input.evolution,
    },
    ...matchChunks.map((matches, index) => ({
      kind: "matches" as const,
      pageNumber: index + 2,
      pageCount,
      chunkNumber: index + 1,
      chunkCount: matchChunks.length,
      startMatchNumber: matches.length > 0 ? index * matchChunkSize + 1 : 0,
      endMatchNumber: index * matchChunkSize + matches.length,
      totalMatchCount: input.matches.length,
      matches,
    })),
  ];
};

const canvasBlob = (canvas: HTMLCanvasElement): Promise<Blob> => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error("Le navigateur n’a pas pu encoder le graphique PNG."));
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

const renderBasketballPerformanceChartPage = (
  input: BasketballPerformanceChartsExportInput,
  page: BasketballPerformanceChartPage,
): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Le moteur graphique du navigateur est indisponible.");
  context.textBaseline = "alphabetic";

  const setFont = (size: number, bold = false) => {
    context.font = `${bold ? 900 : 700} ${size}px "Arial Narrow", Arial, sans-serif`;
  };
  const drawText = (
    text: string,
    x: number,
    y: number,
    size: number,
    options: {
      bold?: boolean;
      color?: string;
      align?: CanvasTextAlign;
    } = {},
  ) => {
    setFont(size, options.bold);
    context.fillStyle = options.color ?? "#11100d";
    context.textAlign = options.align ?? "left";
    context.fillText(text, x, y);
  };
  const wrapText = (
    text: string,
    maxWidth: number,
    size: number,
    bold = false,
  ): string[] => {
    setFont(size, bold);
    const lines: string[] = [];
    let line = "";
    for (const word of text.trim().split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (context.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else {
        if (line) lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  context.fillStyle = "#f3efe3";
  context.fillRect(0, 0, canvasWidth, canvasHeight);
  context.fillStyle = "#f2d13d";
  context.fillRect(100, 145, 150, 18);
  drawText("KLIQUE · PLAYER PASSPORT", 100, 90, 34, { bold: true });
  drawText("EXPLORER LES PERFORMANCES", 2300, 90, 28, {
    bold: true,
    align: "right",
  });
  context.strokeStyle = "rgba(17, 16, 13, 0.2)";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(100, 120);
  context.lineTo(2300, 120);
  context.stroke();
  drawText(input.athleteName.toUpperCase(), 100, 245, 72, { bold: true });
  drawText(
    `${input.competition} · ${input.season}${input.currentSeason ? " · EN COURS" : ""}`,
    100,
    300,
    30,
    { bold: true, color: "#68645b" },
  );
  context.fillStyle = "rgba(255, 255, 255, 0.68)";
  context.fillRect(100, 335, 2200, 105);
  drawText("COUVERTURE", 135, 375, 22, { bold: true, color: "#68645b" });
  for (const [index, line] of wrapText(input.coverageLabel, 1680, 27, true).entries()) {
    drawText(line, 135, 412 + index * 32, 27, { bold: true });
  }
  drawText(
    `Exporté le ${formatDate(input.exportedAt ?? new Date())}`,
    2265,
    400,
    22,
    { color: "#68645b", align: "right" },
  );

  const chartLeft = 205;
  const chartRight = 2260;
  const chartTop = 680;
  const chartBottom = 1120;
  const chartHeight = chartBottom - chartTop;
  const axisLabel = (value: number): string =>
    `${numberFormatter.format(value)}${shootingMetricKeys.has(input.metric.key) ? " %" : ""}`;
  const drawGrid = (axisMaximum: number) => {
    context.lineWidth = 2;
    for (let step = 0; step <= 4; step += 1) {
      const y = chartBottom - chartHeight * step / 4;
      context.strokeStyle = step === 0
        ? "rgba(17, 16, 13, 0.72)"
        : "rgba(17, 16, 13, 0.14)";
      context.beginPath();
      context.moveTo(chartLeft, y);
      context.lineTo(chartRight, y);
      context.stroke();
      drawText(
        axisLabel(axisMaximum * step / 4),
        chartLeft - 30,
        y + 8,
        20,
        { color: "#68645b", align: "right" },
      );
    }
  };

  if (page.kind === "evolution") {
    for (const [index, line] of wrapText(
      input.metric.chartLabel.toUpperCase(),
      1420,
      48,
      true,
    ).entries()) {
      drawText(line, 100, 510 + index * 52, 48, { bold: true });
    }
    drawText(
      "Jaune · saison sélectionnée    Gris · autres saisons",
      2300,
      518,
      22,
      { color: "#68645b", align: "right" },
    );
    const maximum = Math.max(0, ...page.points.flatMap((point) => (
      point.average === null ? [] : [point.average]
    )));
    const axisMaximum = maximum > 0 ? maximum : 1;
    drawGrid(axisMaximum);
    const segmentWidth = (chartRight - chartLeft) / Math.max(1, page.points.length);
    for (const [index, point] of page.points.entries()) {
      const centerX = chartLeft + segmentWidth * (index + 0.5);
      const barWidth = Math.min(210, segmentWidth * 0.56);
      const barHeight = point.average === null
        ? 0
        : point.average === 0
          ? 5
          : chartHeight * point.average / axisMaximum;
      const barTop = chartBottom - barHeight;
      drawText(point.averageLabel ?? "—", centerX, barTop - 55, 38, {
        bold: true,
        align: "center",
      });
      drawText(
        `${point.totalLabel ?? "—"} · ${point.games} match${point.games === 1 ? "" : "s"}`,
        centerX,
        barTop - 18,
        21,
        { color: "#68645b", align: "center" },
      );
      if (point.average !== null) {
        context.fillStyle = point.selected ? "#f2d13d" : "#aaa79f";
        context.fillRect(
          centerX - barWidth / 2,
          chartBottom - barHeight,
          barWidth,
          barHeight,
        );
      }
      drawText(point.season, centerX, 1170, 24, { bold: true, align: "center" });
      if (point.current) {
        context.fillStyle = "#f2d13d";
        context.fillRect(centerX - 70, 1188, 140, 38);
        drawText("EN COURS", centerX, 1215, 18, { bold: true, align: "center" });
      }
    }
  } else {
    drawText(input.metric.matchLabel.toUpperCase(), 100, 520, 48, { bold: true });
    const rangeLabel = page.totalMatchCount === 0
      ? "Aucune participation détaillée"
      : `Matchs ${page.startMatchNumber}–${page.endMatchNumber} sur ${page.totalMatchCount}`;
    drawText(rangeLabel, 2300, 518, 24, {
      bold: true,
      color: "#68645b",
      align: "right",
    });
    const maximum = Math.max(0, ...input.matches.flatMap((match) => (
      match.value === null ? [] : [match.value]
    )));
    drawText(
      input.metric.supportsBest
        ? "Jaune · meilleure valeur documentée    — · donnée absente    0 · zéro officiel"
        : "Gris · valeur documentée    — · donnée absente",
      2300,
      558,
      20,
      { color: "#68645b", align: "right" },
    );
    if (page.matches.length === 0) {
      context.fillStyle = "rgba(255, 255, 255, 0.68)";
      context.fillRect(100, 610, 2200, 500);
      drawText(
        "Le détail officiel des rencontres n’est pas disponible pour cette saison.",
        1200,
        875,
        34,
        { bold: true, color: "#68645b", align: "center" },
      );
    } else {
      const axisMaximum = maximum > 0 ? maximum : 1;
      drawGrid(axisMaximum);
      const segmentWidth = (chartRight - chartLeft) / page.matches.length;
      for (const [index, match] of page.matches.entries()) {
        const centerX = chartLeft + segmentWidth * (index + 0.5);
        const barWidth = Math.min(115, segmentWidth * 0.58);
        const barHeight = match.value === null
          ? 0
          : match.value === 0
            ? 5
            : chartHeight * match.value / axisMaximum;
        drawText(match.valueLabel, centerX, 585, 34, {
          bold: true,
          align: "center",
        });
        if (match.value !== null) {
          context.fillStyle = input.metric.supportsBest && match.value === maximum
            ? "#f2d13d"
            : "#aaa79f";
          context.fillRect(
            centerX - barWidth / 2,
            chartBottom - barHeight,
            barWidth,
            barHeight,
          );
        }
        drawText(match.shortDateLabel, centerX, 1160, 20, {
          bold: true,
          align: "center",
        });
        const opponentLines = wrapText(match.opponent, segmentWidth - 14, 17, true).slice(0, 2);
        opponentLines.forEach((line, lineIndex) => drawText(
          line,
          centerX,
          1190 + lineIndex * 21,
          17,
          { bold: true, color: "#68645b", align: "center" },
        ));
      }
    }
    const coverage = input.establishedParticipationCount === null
      ? "Détail des participations non importé"
      : `${input.documentedValueCount} valeur${input.documentedValueCount === 1 ? "" : "s"} documentée${input.documentedValueCount === 1 ? "" : "s"} sur ${input.establishedParticipationCount} participation${input.establishedParticipationCount === 1 ? "" : "s"} confirmée${input.establishedParticipationCount === 1 ? "" : "s"}`;
    drawText(coverage, 100, 1285, 24, { bold: true });
    drawText(
      input.metric.supportsBest
        ? "Performances documentées uniquement · pas un record de carrière complet"
        : "Pourcentage par match calculé uniquement avec réussites et tentatives documentées",
      100,
      1325,
      21,
      { color: "#68645b" },
    );
  }

  context.strokeStyle = "rgba(17, 16, 13, 0.2)";
  context.beginPath();
  context.moveTo(100, 1380);
  context.lineTo(2300, 1380);
  context.stroke();
  drawText(
    `${page.pageNumber}/${page.pageCount}`,
    100,
    1435,
    24,
    { bold: true },
  );
  drawText("KLIQUE", 2300, 1435, 28, {
    bold: true,
    color: "#68645b",
    align: "right",
  });
  return canvas;
};

export const downloadBasketballPerformanceChartsPng = async (
  input: BasketballPerformanceChartsExportInput,
): Promise<void> => {
  const pages = buildBasketballPerformanceChartPages(input);
  const athleteSlug = slugify(input.athleteName);
  const metricSlug = slugify(input.metric.key);
  const files = await Promise.all(pages.map(async (page) => {
    const suffix = page.kind === "evolution"
      ? "evolution"
      : `matchs-${page.chunkNumber}`;
    return {
      fileName: `player-passport-${athleteSlug}-${metricSlug}-${String(page.pageNumber).padStart(2, "0")}-${suffix}.png`,
      blob: await canvasBlob(renderBasketballPerformanceChartPage(input, page)),
    };
  }));
  if (files.length === 1) {
    downloadBlob(files[0].blob, files[0].fileName);
    return;
  }
  const { default: JSZip } = await import("jszip");
  const archive = new JSZip();
  for (const file of files) archive.file(file.fileName, file.blob);
  downloadBlob(
    await archive.generateAsync({ type: "blob", compression: "DEFLATE" }),
    `player-passport-${athleteSlug}-${metricSlug}.zip`,
  );
};
