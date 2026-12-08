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
  },
  gameDetails: leagueId === "7" && seasonId === "31"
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
      'figure[aria-label^="Évolution des points par match"]',
    )).toHaveLength(1);
    expect(container.querySelector(
      'button[aria-label*="11,6 points par match"][aria-pressed="true"]',
    )).not.toBeNull();
    expect(container.textContent).toContain("Matchs de la saison");
    expect(container.textContent).toContain("Lionnes de Genève");
    expect(container.textContent).toContain("58 pts · 5 matchs");
    expect(container.textContent).toContain("PNG de la fiche Carrière");
    expect(container.textContent).toContain("Exporter les graphiques en PNG");
    expect(container.querySelectorAll(
      'figure[aria-label^="Points match par match"] button',
    )).toHaveLength(5);
    expect(container.textContent).toContain("Meilleure marque documentée");
    expect(container.textContent).toContain("18 points");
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
        coverageLabel: "5 matchs officiels",
        establishedParticipationCount: 5,
        documentedScoringCount: 5,
        evolution: expect.arrayContaining([
          expect.objectContaining({ season: "2026–2027", selected: true }),
          expect.objectContaining({ season: "2025–2026", selected: false }),
        ]),
        matches: expect.arrayContaining([
          expect.objectContaining({
            gameId: "game-1",
            opponent: "Lionnes de Genève",
            points: 18,
          }),
        ]),
      }),
    );

    const seasonSelect = container.querySelectorAll("select")[1] as HTMLSelectElement;
    await act(async () => {
      seasonSelect.value = "2025/2026";
      seasonSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector(
      'button[aria-label*="8,8 points par match"][aria-pressed="true"]',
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
