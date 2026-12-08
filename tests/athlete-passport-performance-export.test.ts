import { describe, expect, it } from "vitest";
import {
  buildBasketballPerformanceChartPages,
  type BasketballPerformanceChartsExportInput,
} from "@/lib/athlete-passports/basketball-performance-export";

const input = (
  matchCount: number,
): BasketballPerformanceChartsExportInput => ({
  athleteName: "Mila Benjak",
  competition: "NLB Women",
  season: "2026–2027",
  currentSeason: true,
  metric: {
    key: "points",
    label: "Points",
    chartLabel: "Points par match",
    matchLabel: "Points match par match",
    unit: "point",
    supportsBest: true,
  },
  coverageLabel: "5 matchs officiels",
  establishedParticipationCount: matchCount,
  documentedValueCount: matchCount,
  evolution: [{
    season: "2025–2026",
    average: 8.8,
    averageLabel: "8,8",
    totalLabel: "229",
    games: 26,
    current: false,
    selected: false,
  }, {
    season: "2026–2027",
    average: 11.6,
    averageLabel: "11,6",
    totalLabel: "58",
    games: 5,
    current: true,
    selected: true,
  }],
  matches: Array.from({ length: matchCount }, (_, index) => ({
    gameId: `game-${index + 1}`,
    dateLabel: `${index + 1}.10.2026`,
    shortDateLabel: `${index + 1}.10`,
    opponent: `Club ${index + 1}`,
    value: index,
    valueLabel: String(index),
  })),
});

describe("Basketball performance chart exports", () => {
  it("keeps the complete evolution and numbers every match chunk", () => {
    const pages = buildBasketballPerformanceChartPages(input(25));

    expect(pages).toHaveLength(4);
    expect(pages[0]).toMatchObject({
      kind: "evolution",
      pageNumber: 1,
      pageCount: 4,
      points: [
        { season: "2025–2026", selected: false },
        { season: "2026–2027", selected: true, current: true },
      ],
    });
    expect(pages.slice(1).map((page) => page.kind === "matches" ? {
      kind: page.kind,
      pageNumber: page.pageNumber,
      chunkNumber: page.chunkNumber,
      startMatchNumber: page.startMatchNumber,
      endMatchNumber: page.endMatchNumber,
      totalMatchCount: page.totalMatchCount,
    } : page)).toEqual([
      {
        kind: "matches",
        pageNumber: 2,
        chunkNumber: 1,
        startMatchNumber: 1,
        endMatchNumber: 12,
        totalMatchCount: 25,
      },
      {
        kind: "matches",
        pageNumber: 3,
        chunkNumber: 2,
        startMatchNumber: 13,
        endMatchNumber: 24,
        totalMatchCount: 25,
      },
      {
        kind: "matches",
        pageNumber: 4,
        chunkNumber: 3,
        startMatchNumber: 25,
        endMatchNumber: 25,
        totalMatchCount: 25,
      },
    ]);
    expect(pages[1].kind === "matches" ? pages[1].matches.map(({ gameId }) => gameId) : [])
      .toEqual(["game-1", "game-2", "game-3", "game-4", "game-5", "game-6", "game-7", "game-8", "game-9", "game-10", "game-11", "game-12"]);
    expect(pages[2].kind === "matches" ? pages[2].matches.map(({ gameId }) => gameId) : [])
      .toEqual(["game-13", "game-14", "game-15", "game-16", "game-17", "game-18", "game-19", "game-20", "game-21", "game-22", "game-23", "game-24"]);
    expect(pages[3].kind === "matches" ? pages[3].matches.map(({ gameId }) => gameId) : [])
      .toEqual(["game-25"]);
  });

  it("keeps an explicit match chart page when details are unavailable", () => {
    const pages = buildBasketballPerformanceChartPages(input(0));

    expect(pages).toHaveLength(2);
    expect(pages[1]).toMatchObject({
      kind: "matches",
      pageNumber: 2,
      pageCount: 2,
      startMatchNumber: 0,
      endMatchNumber: 0,
      totalMatchCount: 0,
      matches: [],
    });
  });
});
