// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import type {
  AthletePassportBasketballCareerValue,
  AthletePassportBasketballStats,
  AthletePassportData,
} from "@/types/athlete-passport";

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
  gameDetails: null,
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
    expect(sheet?.textContent).toContain("NLB Women");
    expect(sheet?.textContent).toContain("11,6");
    expect(sheet?.textContent).toContain("5");
    expect(container.querySelector('button[aria-label="Page précédente : LNA"]')).not.toBeNull();
    expect(container.querySelector(
      'button[aria-label="Page suivante : LNA · 2025–2026"]',
    )).not.toBeNull();
  });
});
