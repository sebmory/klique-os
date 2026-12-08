import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AthletePassportBasketballPreview,
  basketballPositionLabel,
} from "@/components/crm/AthletePassportBasketballPreview";
import {
  aggregateVerifiedBasketballStats,
  parseVerifiedBasketballPerformance,
  type VerifiedBasketballPerformance,
} from "@/lib/athlete-passports/basketball-stats";
import type { AthletePassportData } from "@/types/athlete-passport";

const savedBasketballPassport: AthletePassportData = {
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "3,4,5",
  shortPresentation: "Une joueuse engagée, intense et tournée vers le collectif.",
  portraitUrl: "https://example.test/portrait.jpg",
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

const verifiedPerformance = (
  overrides: Partial<VerifiedBasketballPerformance>,
): VerifiedBasketballPerformance => ({
  club: "KLIQUE BC",
  competition: "SB League Women",
  season: "2026-2027",
  eventDate: "2026-11-02",
  minutes: null,
  points: null,
  rebounds: null,
  assists: null,
  steals: null,
  blocks: null,
  fieldGoalsMade: null,
  fieldGoalsAttempted: null,
  ...overrides,
});

describe("Athlete Passport basketball preview", () => {
  it("aggregates only complete verified values per competition and season", () => {
    const performances = [
      verifiedPerformance({
        minutes: 20,
        points: 10,
        rebounds: 4,
        steals: 3,
        blocks: 1,
        fieldGoalsMade: 4,
        fieldGoalsAttempted: 10,
      }),
      verifiedPerformance({
        eventDate: "2026-10-25",
        minutes: 16,
        points: 6,
        rebounds: 6,
        steals: 1,
        blocks: 0,
        fieldGoalsMade: 2,
        fieldGoalsAttempted: 5,
      }),
    ];

    expect(aggregateVerifiedBasketballStats(performances)).toEqual([{
      season: "2026-2027",
      club: "KLIQUE BC",
      competition: "SB League Women",
      coverage: "documented_matches",
      coverageLabel: "2 matchs documentés",
      summary: "2 matchs documentés · 8 points / match",
      stats: [
        { key: "gamesPlayed", label: "Matchs documentés", value: "2" },
        { key: "minutesPerGame", label: "Minutes / match", value: "18 min" },
        { key: "pointsPerGame", label: "Points / match", value: "8" },
        { key: "reboundsPerGame", label: "Rebonds / match", value: "5" },
      ],
      career: {
        games: 2,
        minutes: { total: "36 min", average: "18 min" },
        points: { total: "16", average: "8" },
        rebounds: { total: "10", average: "5" },
        assists: null,
        steals: { total: "4", average: "2" },
        blocks: { total: "1", average: "0,5" },
        fieldGoals: { total: "6/15 · 40 %", average: null },
      },
    }]);
  });

  it("describes a single documented match with its actual available value", () => {
    expect(aggregateVerifiedBasketballStats([verifiedPerformance({
      club: "Nyon Basket Féminin",
      competition: "NLB Women",
      eventDate: "2026-10-25",
      points: 16,
    })])).toEqual([{
      season: "2026-2027",
      club: "Nyon Basket Féminin",
      competition: "NLB Women",
      coverage: "documented_matches",
      coverageLabel: "1 match documenté",
      summary: "1 match documenté · 16 points",
      stats: [
        { key: "gamesPlayed", label: "Match documenté", value: "1" },
        { key: "pointsPerGame", label: "Points / match", value: "16" },
      ],
      career: {
        games: 1,
        minutes: null,
        points: { total: "16", average: null },
        rebounds: null,
        assists: null,
        steals: null,
        blocks: null,
        fieldGoals: null,
      },
    }]);
  });

  it("keeps every documented season and separates clubs and competitions", () => {
    const summaries = aggregateVerifiedBasketballStats([
      verifiedPerformance({
        club: "Club A",
        competition: "NLB Women",
        season: "2026-2027",
        eventDate: "2026-11-02",
        points: 12,
      }),
      verifiedPerformance({
        club: "Club B",
        competition: "Coupe Suisse",
        season: "2026-2027",
        eventDate: "2026-10-20",
        points: 9,
      }),
      verifiedPerformance({
        club: "Club C",
        competition: "NLB Women",
        season: "2025-2026",
        eventDate: "2026-03-10",
        points: 7,
      }),
      verifiedPerformance({
        club: "Club D",
        competition: "NL1 Women",
        season: "2024-2025",
        eventDate: "2025-02-12",
        points: 5,
      }),
    ]);

    expect(summaries).toHaveLength(4);
    expect(summaries.map(({ season, club, competition }) => (
      `${season} · ${club} · ${competition}`
    ))).toEqual([
      "2026-2027 · Club A · NLB Women",
      "2026-2027 · Club B · Coupe Suisse",
      "2025-2026 · Club C · NLB Women",
      "2024-2025 · Club D · NL1 Women",
    ]);
  });

  it("uses a feminine label only from explicit profile data and otherwise stays neutral", () => {
    const storedValue = "3,4,5";
    expect(basketballPositionLabel(storedValue, "feminine"))
      .toBe("Ailière · Ailière forte · Pivot");
    expect(basketballPositionLabel(storedValue)).toBe("Postes 3 · 4 · 5");
    expect(storedValue).toBe("3,4,5");
  });

  it("parses official Swiss Basketball facts without inferring absent statistics", () => {
    const performance = parseVerifiedBasketballPerformance({
      event_date_from: "2026-10-25",
      excerpt: [
        "Source : Swiss Basketball — source officielle.",
        "Compétition : SB League Women · 2026-2027.",
        "Équipe : BCF Elfic Fribourg.",
        "Match : BCF Elfic Fribourg 71–64 Nyon Basket Féminin.",
        "Date : 2026-10-25.",
        "Participation établie par une donnée individuelle explicite.",
        "Statistiques individuelles explicitement présentes : PTS 8 · MIN 18:30 · REB 6 · PD 4 · INT 2 · CTR 1 · TIRS 3/7.",
      ].join(" "),
    });

    expect(performance).toMatchObject({
      club: "BCF Elfic Fribourg",
      competition: "SB League Women",
      season: "2026-2027",
      points: 8,
      minutes: 18.5,
      rebounds: 6,
      assists: 4,
      steals: 2,
      blocks: 1,
      fieldGoalsMade: 3,
      fieldGoalsAttempted: 7,
    });
  });

  it("renders generic Passport data and hides statistics when none are reliable", () => {
    const withoutStatistics = renderToStaticMarkup(
      <AthletePassportBasketballPreview data={savedBasketballPassport} statistics={[]} />,
    );
    expect(withoutStatistics).toContain("Alex Exemple");
    expect(withoutStatistics).toContain("KLIQUE BC");
    expect(withoutStatistics).toContain("Postes 3 · 4 · 5");
    expect(withoutStatistics).not.toContain("Stats clés");

    const withStatistics = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={savedBasketballPassport}
        initialSection="career"
        statistics={[{
          season: "2026-2027",
          club: "KLIQUE BC",
          competition: "SB League Women",
          coverage: "documented_matches",
          coverageLabel: "2 matchs documentés",
          summary: "2 matchs documentés · 8 points / match",
          stats: [{ key: "gamesPlayed", label: "Matchs documentés", value: "2" }],
          career: {
            games: 2,
            minutes: null,
            points: { total: "16", average: "8" },
            rebounds: null,
            assists: null,
            steals: null,
            blocks: null,
            fieldGoals: null,
          },
        }]}
      />,
    );
    expect(withStatistics).toContain("Carrière");
    expect(withStatistics).toContain("SB League Women");
    expect(withStatistics).toContain("2026–2027");
    expect(withStatistics).toContain("2 matchs documentés");
    expect(withStatistics).toContain("KLIQUE BC");
    expect(withStatistics).toContain("<strong>16</strong><span>Moy. 8</span>");
    expect(withStatistics).not.toContain(">Passes<");
  });

  it("features a single match once and keeps its other reliable statistics", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={savedBasketballPassport}
        initialSection="career"
        statistics={[{
          season: "2026-2027",
          club: "Nyon Basket Féminin",
          competition: "NLB Women",
          coverage: "documented_matches",
          coverageLabel: "1 match documenté",
          summary: "1 match documenté · 16 points",
          stats: [
            { key: "gamesPlayed", label: "Match documenté", value: "1" },
            { key: "pointsPerGame", label: "Points / match", value: "16" },
            { key: "reboundsPerGame", label: "Rebonds / match", value: "7" },
          ],
          career: {
            games: 1,
            minutes: null,
            points: { total: "16", average: null },
            rebounds: { total: "7", average: null },
            assists: null,
            steals: null,
            blocks: null,
            fieldGoals: null,
          },
        }]}
      />,
    );

    expect(markup).toContain("<dt>Points</dt><dd><strong>16</strong></dd>");
    expect(markup).not.toContain("<strong>16 points</strong>");
    expect(markup).toContain("Nyon Basket Féminin");
    expect(markup).toContain("NLB Women");
    expect(markup).toContain("2026–2027");
    expect(markup).toContain("1 match documenté");
    expect(markup).toContain("<dt>Rebonds</dt><dd><strong>7</strong></dd>");
    expect(markup).toContain(">Rebonds</dt>");
    expect(markup).not.toContain("Points / match");
  });
});
