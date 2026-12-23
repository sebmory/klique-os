// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import {
  AthletePassportDeclaredPage,
  buildDeclaredPassportPages,
} from "@/components/crm/AthletePassportDeclaredPage";
import {
  buildDeclaredPerformanceSeries,
  declaredSeasonMetricRows,
  normalizeDeclaredMetric,
  summarizeDeclaredProgress,
} from "@/lib/athlete-passports/declared-performance";
import { validateAthletePassportData } from "@/lib/athlete-passports/validation";
import type {
  AthletePassportData,
  AthletePassportDeclaredSeason,
} from "@/types/athlete-passport";

const metricLabels = [
  "Matchs",
  "Minutes / match",
  "Points / match",
  "Rebonds / match",
  "Passes décisives / match",
  "Interceptions / match",
  "Contres / match",
  "Pertes de balle / match",
  "Réussite à 2 pts",
  "Réussite à 3 pts",
  "Réussite aux tirs",
  "Réussite aux lancers francs",
];

const seasons: AthletePassportDeclaredSeason[] = [
  { season: "2024–2025", pointsLabel: "Pts par match", assistsLabel: "Assists / match" },
  { season: "2022–2023", pointsLabel: "Points / match", assistsLabel: "Passes décisives / match" },
  { season: "2025–2026", pointsLabel: "Points per game", assistsLabel: "AST / match" },
  { season: "2023–2024", pointsLabel: "Points moyenne", assistsLabel: "Passes decisives par match" },
].map((item, seasonIndex) => ({
  id: `season-${seasonIndex}`,
  season: item.season,
  club: "KLIQUE BC",
  team: "Première",
  competition: "Ligue nationale",
  metrics: metricLabels.map((label, metricIndex) => ({
    id: `metric-${seasonIndex}-${metricIndex}`,
    label: label === "Points / match"
      ? item.pointsLabel
      : label === "Passes décisives / match"
        ? item.assistsLabel
        : label,
    value: metricIndex >= 8
      ? `${45 + seasonIndex + metricIndex},5 %`
      : String(10 + seasonIndex * 2 + metricIndex),
  })),
  source: "Agence",
  confirmedAt: null,
  provenance: "agency_declared",
}));

const passport = (declaredSeasons = seasons): AthletePassportData =>
  validateAthletePassportData({
    athleteName: "Alex Exemple",
    sport: "Basketball",
    clubTeam: "KLIQUE BC",
    positionDiscipline: "Arrière",
    shortPresentation: "",
    portraitUrl: null,
    honours: [],
    gallery: [],
    declaredSeasons,
    sportingProject: {
      availability: "",
      soughtProjects: "",
      education: "",
      diploma: "",
      languages: "",
      source: "",
      confirmedAt: null,
    },
    wingspanCm: null,
    standingReachCm: null,
  });

const lucasValues = [
  {
    season: "2022–2023",
    points: "7,8",
    assists: "2,4",
    rebounds: "3,1",
    minutes: "18,6",
    turnovers: "1,7",
    freeThrows: "72 %",
  },
  {
    season: "2023–2024",
    points: "11,6",
    assists: "3,8",
    rebounds: "4,2",
    minutes: "24,5",
    turnovers: "2,1",
    freeThrows: "78 %",
  },
  {
    season: "2024–2025",
    points: "14,3",
    assists: "4,6",
    rebounds: "5,0",
    minutes: "28,2",
    turnovers: "2,3",
    freeThrows: "81,5 %",
  },
  {
    season: "2025–2026",
    points: "16,8",
    assists: "5,2",
    rebounds: "5,7",
    minutes: "31,4",
    turnovers: "2,0",
    freeThrows: "84 %",
  },
];

const lucasSeasons: AthletePassportDeclaredSeason[] = lucasValues.map((values, index) => {
  const oldLabels = index < 2;
  const metric = (id: string, oldLabel: string, newLabel: string, value: string) => ({
    id: `${values.season}-${id}`,
    label: oldLabels ? oldLabel : newLabel,
    value,
  });
  return {
    id: `lucas-${index}`,
    season: values.season,
    club: "Lions de Genève",
    team: "LNB",
    competition: "LNB",
    metrics: [
      metric("games", "Matchs", "Matchs joués", String(18 + index * 2)),
      metric("minutes", "Minutes", "Minutes / match", values.minutes),
      metric("points", "Points", "Points / match", values.points),
      metric("rebounds", "Rebonds", "Rebonds / match", values.rebounds),
      metric("assists", "Passes décisives", "Passes décisives / match", values.assists),
      metric("steals", "Interceptions", "Interceptions / match", "1,1"),
      metric("blocks", "Contres", "Contres / match", "0,4"),
      metric(
        "turnovers",
        index === 1 ? "Balles perdues / match" : "Pertes de balle",
        "Pertes de balle / match",
        values.turnovers,
      ),
      metric("two-points", "Réussite à 2 pts", "Réussite à 2 pts (%)", "51 %"),
      metric("three-points", "Réussite à 3 pts", "Réussite à 3 pts (%)", "36 %"),
      metric("shooting", "Réussite aux tirs", "Réussite aux tirs (%)", "45 %"),
      metric(
        "free-throws",
        index === 0 ? "Lancers francs" : "Réussite aux lancers francs",
        "Réussite aux lancers francs (%)",
        values.freeThrows,
      ),
      ...(index === 0
        ? [{ id: "legacy-empty-duplicate", label: "Points / match", value: "" }]
        : []),
      { id: `empty-${index}`, label: "Efficacité / match", value: "" },
    ],
    source: "Lucas Mercier · données déclarées",
    confirmedAt: null,
    provenance: "agency_declared" as const,
  };
});

describe("Agent Passport V3.3 performance evolution", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("harmonizes aliases while keeping totals, averages and percentages separate", () => {
    expect(normalizeDeclaredMetric("Pts par match").key)
      .toBe(normalizeDeclaredMetric("Points / match").key);
    expect(normalizeDeclaredMetric("Assists / match").key)
      .toBe(normalizeDeclaredMetric("Passes décisives par match").key);
    expect(normalizeDeclaredMetric("Points").key).not
      .toBe(normalizeDeclaredMetric("Points / match").key);
    expect(normalizeDeclaredMetric("Réussite à 3 pts").measure).toBe("percentage");
    expect(normalizeDeclaredMetric("Matchs joués").measure).toBe("total");
    expect(normalizeDeclaredMetric("Points total").measure).toBe("total");
    expect(normalizeDeclaredMetric("Points").measure).toBe("value");
  });

  it("restores Lucas Mercier historical LNB averages without rewriting stored metrics", async () => {
    const snapshot = JSON.stringify(lucasSeasons);
    const allSeries = buildDeclaredPerformanceSeries(lucasSeasons, "Basketball");
    const series = (baseId: string) => allSeries.find((item) => (
      item.metric.baseId === baseId
      && item.metric.measure !== "percentage"
    ));
    const points = series("points");

    expect(points?.points.map((point) => point.value))
      .toEqual([7.8, 11.6, 14.3, 16.8]);
    expect(points?.metric.measure).toBe("average");
    const progress = points ? summarizeDeclaredProgress(points) : null;
    expect(progress?.absoluteChange).toBe(9);
    expect(progress?.relativeChangePercent).toBeCloseTo(115.38, 2);
    expect(series("assists")?.points.map((point) => point.value))
      .toEqual([2.4, 3.8, 4.6, 5.2]);
    expect(series("rebounds")?.points.map((point) => point.value))
      .toEqual([3.1, 4.2, 5, 5.7]);
    expect(series("minutes")?.points.map((point) => point.value))
      .toEqual([18.6, 24.5, 28.2, 31.4]);
    expect(series("turnovers")?.points.map((point) => point.value))
      .toEqual([1.7, 2.1, 2.3, 2]);
    expect(series("games")?.metric.measure).toBe("total");
    expect(allSeries.some((item) => (
      item.metric.baseId === "games" && item.metric.measure === "average"
    ))).toBe(false);

    const freeThrows = allSeries.find((item) => item.metric.baseId === "free_throws");
    expect(freeThrows?.metric.measure).toBe("percentage");
    expect(freeThrows?.points.map((point) => point.value)).toEqual([72, 78, 81.5, 84]);
    expect(JSON.stringify(lucasSeasons)).toBe(snapshot);

    const lucasPassport = {
      ...passport(),
      athleteName: "Lucas Mercier",
      declaredSeasons: lucasSeasons,
    };
    const evolution = buildDeclaredPassportPages(lucasPassport)
      .find((page) => page.kind === "evolution");
    await act(async () => {
      root.render(evolution
        ? <AthletePassportDeclaredPage data={lucasPassport} page={evolution} />
        : null);
    });
    expect(container.textContent).toContain("+9");
    expect(container.textContent).toContain("+115,38 %");
  });

  it("deduplicates equivalent labels and omits unfilled preset rows from presentation", () => {
    const rows = declaredSeasonMetricRows(lucasSeasons[0], "Basketball");

    expect(rows.filter((row) => row.label === "Points / match")).toEqual([
      { label: "Points / match", value: "7,8" },
    ]);
    expect(rows.some((row) => row.label.includes("Efficacité"))).toBe(false);
    expect(rows.some((row) => row.label === "Pertes de balle / match")).toBe(true);

    const performance = buildDeclaredPassportPages({
      ...passport(),
      declaredSeasons: lucasSeasons,
    })
      .find((page) => page.kind === "performance");
    expect(performance?.metricOrder.filter((metric) => metric.baseId === "points"))
      .toHaveLength(1);
    expect(performance?.metricOrder.some((metric) => (
      metric.baseId.startsWith("custom-efficacite")
    ))).toBe(false);
  });

  it("compares all seasons chronologically without mixing competitions", () => {
    const otherCompetition = {
      ...seasons[0],
      id: "season-cup",
      competition: "Coupe",
      metrics: seasons[0].metrics.map((metric) => ({ ...metric, id: `${metric.id}-cup` })),
    };
    const allSeries = buildDeclaredPerformanceSeries([...seasons, otherCompetition]);
    const pointsSeries = allSeries
      .find((series) => series.metric.baseId === "points");

    expect(pointsSeries?.competition).toBe("Ligue nationale");
    expect(pointsSeries?.points.map((point) => point.season))
      .toEqual(["2022–2023", "2023–2024", "2024–2025", "2025–2026"]);
    expect(pointsSeries?.points).toHaveLength(4);
    expect(new Set(allSeries
      .filter((series) => series.competition === "Ligue nationale")
      .map((series) => series.metric.key)).size).toBe(12);
    const progress = pointsSeries ? summarizeDeclaredProgress(pointsSeries) : null;
    expect(progress).toMatchObject({
      first: { season: "2022–2023", value: 14 },
      last: { season: "2025–2026", value: 16 },
      absoluteChange: 2,
    });
    expect(progress?.relativeChangePercent).toBeCloseTo(14.29, 1);
    expect(pointsSeries && summarizeDeclaredProgress({
      ...pointsSeries,
      points: pointsSeries.points.map((point, index) => ({
        ...point,
        value: index === 0 ? 0 : point.value,
      })),
    })?.relativeChangePercent).toBeNull();
    const withMissingBoundary = pointsSeries && summarizeDeclaredProgress({
      ...pointsSeries,
      points: pointsSeries.points.map((point, index) => ({
        ...point,
        value: index === 0 ? null : point.value,
      })),
    });
    expect(withMissingBoundary?.first.season).toBe("2023–2024");
    expect(withMissingBoundary?.last.season).toBe("2025–2026");
  });

  it("creates one dedicated evolution page independently of season pagination", () => {
    const pages = buildDeclaredPassportPages(passport());
    const performancePages = pages.filter((page) => page.kind === "performance");
    expect(performancePages).toHaveLength(2);
    expect(performancePages[0]?.seasons.map((season) => season.season))
      .toEqual(["2025–2026", "2024–2025"]);
    const evolution = pages.find((page) => page.kind === "evolution");
    expect(evolution?.seasons.map((season) => season.season))
      .toEqual(["2022–2023", "2023–2024", "2024–2025", "2025–2026"]);
    const viewer = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={passport()}
        statistics={[]}
        initialSection="performance"
        initialPage={2}
        allowExport={false}
        crmReference={{
          objective: "",
          longTerm: "",
          desiredAreas: "",
          heightWeight: "",
          birthDate: "",
        }}
      />,
    );
    expect(viewer).toContain("Évolution");
    expect(viewer).toContain("Évolution de Points / match");
  });

  it("renders a selectable premium chart and omits evolution for incomplete profiles", async () => {
    const data = passport();
    const page = buildDeclaredPassportPages(data)
      .find((candidate) => candidate.kind === "evolution");
    expect(page).toBeDefined();
    await act(async () => {
      root.render(page ? <AthletePassportDeclaredPage data={data} page={page} /> : null);
    });

    expect(container.querySelector('svg[role="img"]')).not.toBeNull();
    expect(container.textContent).toContain("Ligue nationale");
    expect(container.textContent).toContain("Progression");
    expect(container.textContent).not.toContain("interpolation");
    expect(container.querySelector("svg")?.textContent).toContain("2025–2026");
    const assists = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent?.includes("Passes décisives"));
    await act(async () => assists?.click());
    expect(container.querySelector("svg")?.getAttribute("aria-label"))
      .toContain("Passes décisives");

    const percentageOption = Array.from(
      container.querySelectorAll<HTMLOptionElement>("option"),
    ).find((option) => option.textContent?.includes("Réussite à 2 pts"));
    const selector = container.querySelector<HTMLSelectElement>("select");
    await act(async () => {
      if (!selector || !percentageOption) return;
      selector.value = percentageOption.value;
      selector.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("points de pourcentage");

    const incomplete = passport([{
      ...seasons[0],
      metrics: seasons[0].metrics.slice(0, 1),
    }]);
    expect(buildDeclaredPassportPages(incomplete)
      .some((candidate) => candidate.kind === "evolution")).toBe(false);
  });
});
