// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { downloadBasketballPerformanceChartsPng } from "@/lib/athlete-passports/basketball-performance-export";
import type {
  AthletePassportBasketballCareerValue,
  AthletePassportBasketballStats,
  AthletePassportData,
} from "@/types/athlete-passport";

vi.mock("@/lib/athlete-passports/basketball-performance-export", () => ({
  downloadBasketballPerformanceChartsPng: vi.fn().mockResolvedValue(undefined),
}));

const data: AthletePassportData = {
  athleteName: "Mila Benjak",
  sport: "Basketball",
  clubTeam: "Elfic Fribourg",
  positionDiscipline: "3,4,5",
  shortPresentation: "Profil test.",
  portraitUrl: "",
  honours: [],
  gallery: [],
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
};

const value = (
  total: string,
  average: string | null,
): AthletePassportBasketballCareerValue => ({
  total,
  average,
});

const statistic = ({
  season,
  seasonId,
  leagueId,
  competition,
  games,
  total,
  average,
}: {
  season: string;
  seasonId: string;
  leagueId: string;
  competition: string;
  games: number;
  total: string;
  average: string;
}): AthletePassportBasketballStats => ({
  season,
  club: leagueId === "6" ? "BCF Elfic Fribourg" : "Nyon Basket Féminin",
  competition,
  officialSeasonId: seasonId,
  officialLeagueId: leagueId,
  officialTeamId: leagueId === "6" ? "10" : "11",
  coverage: "official_season",
  coverageLabel: `${games} matchs officiels`,
  summary: "",
  stats: [],
  career: {
    games,
    minutes: leagueId === "6" ? value("100 min", "10 min") : null,
    points: value(total, average),
    rebounds: leagueId === "6" ? value("20", "2") : null,
    assists: leagueId === "6" ? value("10", "1") : null,
    steals: leagueId === "6" ? value("5", "0,5") : null,
    blocks: leagueId === "6" ? value("2", "0,2") : null,
    fieldGoals: leagueId === "6" ? value("10/20", null) : null,
    twoPoints: leagueId === "6" ? value("8/12", "66,7 %") : null,
    threePoints: leagueId === "6" ? value("2/8", "25 %") : null,
    freeThrows: leagueId === "6" ? value("5/8", "62,5 %") : null,
  },
  gameDetails: leagueId === "6" && seasonId === "31"
    ? {
      establishedParticipationCount: 1,
      namedWithoutEstablishedParticipationCount: 0,
      games: [{
        gameId: "lna-game-1",
        date: "2026-10-10",
        opponent: "BBC Troistorrents",
        side: "home",
        minutes: 14,
        points: 2,
        rebounds: 7,
        assists: 1,
        steals: 0,
        blocks: 0,
        fieldGoalsMade: 1,
        fieldGoalsAttempted: 3,
        twoPointsMade: 1,
        twoPointsAttempted: 2,
        threePointsMade: 0,
        threePointsAttempted: 1,
        freeThrowsMade: 0,
        freeThrowsAttempted: 0,
      }],
    }
    : leagueId === "7" && seasonId === "31"
    ? {
      establishedParticipationCount: 5,
      namedWithoutEstablishedParticipationCount: 0,
      games: [{
        gameId: "game-1",
        date: "2026-10-03",
        opponent: "Lionnes de Genève",
        side: "away",
        points: 18,
      }, {
        gameId: "game-2",
        date: "2026-10-25",
        opponent: "BC Arlesheim",
        side: "home",
        points: 16,
      }, {
        gameId: "game-3",
        date: "2026-11-01",
        opponent: "Riva Basket",
        side: "away",
        points: 12,
      }, {
        gameId: "game-4",
        date: "2026-11-14",
        opponent: "Villars Basket",
        side: "home",
        points: 2,
      }, {
        gameId: "game-5",
        date: "2026-11-29",
        opponent: "USY Bisonnes",
        side: "away",
        points: 10,
      }],
    }
    : null,
});

const statistics = [
  statistic({
    season: "2026/2027",
    seasonId: "31",
    leagueId: "6",
    competition: "SB League Women",
    games: 8,
    total: "21",
    average: "2,6",
  }),
  statistic({
    season: "2026/2027",
    seasonId: "31",
    leagueId: "7",
    competition: "NLB Women",
    games: 5,
    total: "58",
    average: "11,6",
  }),
  statistic({
    season: "2025/2026",
    seasonId: "30",
    leagueId: "6",
    competition: "SB League Women",
    games: 12,
    total: "27",
    average: "2,3",
  }),
  statistic({
    season: "2025/2026",
    seasonId: "30",
    leagueId: "7",
    competition: "NLB Women",
    games: 26,
    total: "229",
    average: "8,8",
  }),
];

const clickButton = async (container: HTMLElement, label: string) => {
  const button = [...container.querySelectorAll("button")]
    .find((candidate) => candidate.textContent?.includes(label));
  expect(button).toBeInstanceOf(HTMLButtonElement);
  await act(async () => {
    (button as HTMLButtonElement).click();
  });
};

describe("basketball Passport competition navigation", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00.000Z"));
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it("opens the active LNB page from Profile after an older LNA page was selected", async () => {
    await act(async () => {
      root.render(
        <AthletePassportBasketballPreview
          data={data}
          statistics={statistics}
          initialSection="career"
          initialPage={2}
        />,
      );
    });

    expect(container.textContent).toContain("2025–2026");
    expect(container.textContent).toContain("SB League Women");

    await clickButton(container, "Profil");
    expect(container.textContent).toContain("Compétitions · 2026–2027");
    expect(container.textContent).toContain("LNA");
    expect(container.textContent).toContain("LNB");

    await clickButton(container, "LNB");

    const sheet = container.querySelector('[data-passport-sheet="career"]');
    expect(sheet?.textContent).toContain("2026–2027");
    expect(sheet?.querySelector('[data-count="2"]')).not.toBeNull();
    expect(sheet?.textContent).toContain("SB League Women");
    expect(sheet?.textContent).toContain("NLB Women");
    expect(sheet?.textContent).toContain("11,6");
    expect(sheet?.textContent).toContain("5");
    expect((
      container.querySelector('button[aria-label="Page précédente"]') as HTMLButtonElement
    ).disabled).toBe(true);
    expect(container.querySelector(
      'button[aria-label="Page suivante : 2025–2026"]',
    )).not.toBeNull();

    const lnbExplorer = container.querySelector(
      'button[aria-label="Explorer les performances · LNB · 2026–2027"]',
    );
    expect(lnbExplorer).toBeInstanceOf(HTMLButtonElement);
    await act(async () => {
      (lnbExplorer as HTMLButtonElement).click();
    });

    expect(container.querySelector('[data-passport-sheet="career"]')).toBeNull();
    expect(container.querySelectorAll(
      'figure[aria-label^="Évolution · Points par match"]',
    )).toHaveLength(1);
    expect(container.querySelector(
      'button[aria-label*="11,6"][aria-label*="Points par match"][aria-pressed="true"]',
    )).not.toBeNull();
    expect(container.textContent).toContain("Matchs de la saison");
    expect(container.textContent).toContain("Lionnes de Genève");
    expect(container.textContent).toContain("58 pts · 5 matchs");
    expect(container.textContent).toContain("PNG de la fiche Carrière");
    expect(container.textContent).toContain("Exporter les graphiques en PNG");
    expect(container.textContent).toContain(
      "Indisponible pour LNB : Minutes, Rebonds, Passes, Interceptions, Contres, Tirs de champ (2 + 3 pts, hors LF), 2 points, 3 points, Lancers francs.",
    );
    const metricSelect = container.querySelectorAll("select")[2] as HTMLSelectElement;
    expect(metricSelect.value).toBe("points");
    expect([
      ...metricSelect.querySelectorAll("option:disabled"),
    ].map((option) => option.textContent)).toEqual([
      "Minutes · Indisponible",
      "Rebonds · Indisponible",
      "Passes · Indisponible",
      "Interceptions · Indisponible",
      "Contres · Indisponible",
      "Tirs de champ (2 + 3 pts, hors LF) · Indisponible",
      "2 points · Indisponible",
      "3 points · Indisponible",
      "Lancers francs · Indisponible",
    ]);
    expect(container.querySelectorAll(
      'figure[aria-label^="Points match par match"] button',
    )).toHaveLength(5);
    expect(container.textContent).toContain("Meilleure marque documentée");
    const pointsReference = [...container.querySelectorAll("aside")].find((aside) =>
      aside.querySelector("p")?.textContent?.includes("Meilleure marque documentée"));
    expect(pointsReference?.querySelector("strong")?.textContent).toBe("18");
    expect(pointsReference?.querySelector("strong + span")?.textContent).toBe("points");
    expect(container.textContent).toContain(
      "Repère documenté, pas un record de carrière complet.",
    );

    const rivaMatch = container.querySelector(
      'button[aria-label*="Riva Basket"][aria-label*="12 points"]',
    );
    expect(rivaMatch).toBeInstanceOf(HTMLButtonElement);
    await act(async () => {
      (rivaMatch as HTMLButtonElement).click();
    });
    expect(container.querySelector(
      'li[data-game-id="game-3"][data-selected="true"]',
    )).not.toBeNull();
    expect(rivaMatch?.getAttribute("aria-pressed")).toBe("true");

    await clickButton(container, "Exporter les graphiques en PNG");
    expect(downloadBasketballPerformanceChartsPng).toHaveBeenCalledWith(
      expect.objectContaining({
        athleteName: "Mila Benjak",
        competition: "NLB Women",
        season: "2026–2027",
        currentSeason: true,
        metric: expect.objectContaining({
          key: "points",
          label: "Points",
        }),
        coverageLabel: "2 saisons renseignées sur 2",
        establishedParticipationCount: 5,
        documentedValueCount: 5,
        evolution: expect.arrayContaining([
          expect.objectContaining({ season: "2026–2027", selected: true }),
          expect.objectContaining({ season: "2025–2026", selected: false }),
        ]),
        matches: expect.arrayContaining([
          expect.objectContaining({
            gameId: "game-1",
            opponent: "Lionnes de Genève",
            value: 18,
            valueLabel: "18",
          }),
        ]),
      }),
    );

    const competitionSelect = container.querySelectorAll("select")[0] as HTMLSelectElement;
    await act(async () => {
      competitionSelect.value = "official:6";
      competitionSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(metricSelect.querySelector('option[value="rebounds"]')?.hasAttribute("disabled"))
      .toBe(false);
    await act(async () => {
      metricSelect.value = "rebounds";
      metricSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector(
      'figure[aria-label^="Évolution · Rebonds par match"]',
    )).not.toBeNull();
    expect(container.querySelector(
      'figure[aria-label^="Rebonds match par match"]',
    )).not.toBeNull();
    expect(container.textContent).toContain("Rebonds : bilan disponible");
    const reboundReference = [...container.querySelectorAll("aside")].find((aside) =>
      aside.querySelector("p")?.textContent?.includes("Rebonds"));
    expect(reboundReference?.querySelector("strong")?.textContent).toBe("7");
    expect(reboundReference?.querySelector("strong + span")?.textContent).toBe("rebonds");
    await clickButton(container, "Exporter les graphiques en PNG");
    expect(downloadBasketballPerformanceChartsPng).toHaveBeenLastCalledWith(
      expect.objectContaining({
        metric: expect.objectContaining({ key: "rebounds" }),
        documentedValueCount: 1,
        matches: [
          expect.objectContaining({
            gameId: "lna-game-1",
            opponent: "BBC Troistorrents",
            value: 7,
            valueLabel: "7",
          }),
        ],
      }),
    );

    await act(async () => {
      metricSelect.value = "fieldGoals";
      metricSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain(
      "Réussite documentée · Tirs de champ (2 + 3 pts, hors LF)",
    );
    const shootingReference = [...container.querySelectorAll("aside")].find((aside) =>
      aside.querySelector("p")?.textContent?.includes("Tirs de champ (2 + 3 pts, hors LF)"));
    expect(shootingReference?.querySelector("strong")?.textContent).toBe("33,3");
    expect(shootingReference?.querySelector("strong + span")?.textContent).toBe("%");
    expect(shootingReference?.textContent).toContain(
      "Pourcentage cumulé sur les tirs documentés",
    );

    await act(async () => {
      competitionSelect.value = "official:7";
      competitionSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(metricSelect.value).toBe("points");

    const seasonSelect = container.querySelectorAll("select")[1] as HTMLSelectElement;
    await act(async () => {
      seasonSelect.value = "2025/2026";
      seasonSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector(
      'button[aria-label*="8,8"][aria-label*="Points par match"][aria-pressed="true"]',
    )).not.toBeNull();
    expect(container.textContent).toContain(
      "Le détail officiel des rencontres n’a pas encore été importé pour cette saison.",
    );
    expect(container.textContent).not.toContain("0 participation confirmée");

    await clickButton(container, "Retour à la fiche Carrière");

    const restoredSheet = container.querySelector('[data-passport-sheet="career"]');
    expect(restoredSheet?.textContent).toContain("2026–2027");
    expect(restoredSheet?.textContent).toContain("NLB Women");
    expect(restoredSheet?.textContent).not.toContain("Matchs de la saison");
  });
});
