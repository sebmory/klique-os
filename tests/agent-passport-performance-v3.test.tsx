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
