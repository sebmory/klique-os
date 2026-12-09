import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AthletePassportBasketballPreview,
  basketballPassportCurrentCompetitions,
  basketballPassportDocumentedMetric,
  basketballPassportDocumentedScoring,
  basketballPassportIsCurrentSeason,
  basketballPassportMetricChartData,
  basketballPassportPointsChartData,
  basketballPassportSeasonLabel,
  basketballPositionLabel,
} from "@/components/crm/AthletePassportBasketballPreview";
import {
  aggregateVerifiedBasketballStats,
  parseVerifiedBasketballPerformance,
  type VerifiedBasketballPerformance,
} from "@/lib/athlete-passports/basketball-stats";
import {
  nationalityFlagSvg,
  parseConfirmedNationalities,
} from "@/lib/athlete-passports/nationalities";
import type {
  AthletePassportBasketballStats,
  AthletePassportData,
} from "@/types/athlete-passport";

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

describe("basketball Passport seasons", () => {
  it("normalizes multiple confirmed nationalities and exposes vector flags", () => {
    expect(parseConfirmedNationalities("Suisse / Mauricienne / Suisse")).toEqual([
      { countryCode: "CH", countryName: "Suisse" },
      { countryCode: "MU", countryName: "Maurice" },
    ]);
    expect(nationalityFlagSvg("MU")).toContain("<svg");
    expect(nationalityFlagSvg(null)).toBeNull();
  });

  it("orders established games and keeps ties, zero and missing points distinct", () => {
    const summary: AthletePassportBasketballStats = {
      season: "2026/2027",
      club: "KLIQUE BC",
      competition: "NLB Women",
      coverage: "official_season",
      coverageLabel: "4 matchs officiels",
      summary: "",
      stats: [],
      career: {
        games: 4,
        minutes: null,
        points: { total: "24", average: "6" },
        rebounds: null,
        assists: null,
        steals: null,
        blocks: null,
        fieldGoals: null,
      },
      gameDetails: {
        establishedParticipationCount: 4,
        namedWithoutEstablishedParticipationCount: 0,
        games: [{
          gameId: "missing",
          date: "2026-10-20",
          opponent: "Club D",
          side: "away",
          points: null,
        }, {
          gameId: "tie-two",
          date: "2026-10-15",
          opponent: "Club C",
          side: "home",
          points: 12,
        }, {
          gameId: "zero",
          date: "2026-10-01",
          opponent: "Club A",
          side: "home",
          points: 0,
        }, {
          gameId: "tie-one",
          date: "2026-10-08",
          opponent: "Club B",
          side: "away",
          points: 12,
        }],
      },
    };

    expect(basketballPassportDocumentedScoring(summary)).toMatchObject({
      games: [
        { gameId: "zero", points: 0 },
        { gameId: "tie-one", points: 12 },
        { gameId: "tie-two", points: 12 },
        { gameId: "missing", points: null },
      ],
      documentedCount: 3,
      bestPoints: 12,
      bestGames: [{ gameId: "tie-one" }, { gameId: "tie-two" }],
    });
  });

  it("keeps metric coverage separate from zero and aggregates documented shooting", () => {
      const summary: AthletePassportBasketballStats = {
        season: "2026/2027",
        club: "KLIQUE BC",
        competition: "SB League Women",
        coverage: "official_season",
        coverageLabel: "3 matchs officiels",
        summary: "",
        stats: [],
        career: {
          games: 3,
          minutes: { total: "42 min", average: "14 min" },
          points: null,
          rebounds: null,
          assists: null,
          steals: null,
          blocks: null,
          fieldGoals: { total: "5/10", average: "50 %" },
          twoPoints: { total: "5/7", average: "71,4 %" },
          threePoints: { total: "0/3", average: "0 %" },
          freeThrows: { total: "0/0", average: null },
        },
        gameDetails: {
          establishedParticipationCount: 3,
          namedWithoutEstablishedParticipationCount: 0,
          games: [{
            gameId: "one",
            date: "2026-10-01",
            opponent: "Club A",
            side: "home",
            minutes: 12,
            points: null,
            rebounds: 0,
            fieldGoalsMade: 2,
            fieldGoalsAttempted: 4,
            twoPointsMade: 2,
            twoPointsAttempted: 3,
            threePointsMade: 0,
            threePointsAttempted: 1,
            freeThrowsMade: 0,
            freeThrowsAttempted: 0,
          }, {
            gameId: "two",
            date: "2026-10-08",
            opponent: "Club B",
            side: "away",
            minutes: null,
            points: null,
            rebounds: null,
            fieldGoalsMade: 3,
            fieldGoalsAttempted: 6,
            twoPointsMade: 3,
            twoPointsAttempted: 4,
            threePointsMade: 0,
            threePointsAttempted: 2,
            freeThrowsMade: null,
            freeThrowsAttempted: null,
          }, {
            gameId: "three",
            date: "2026-10-15",
            opponent: "Club C",
            side: "away",
            minutes: 0,
            points: null,
            rebounds: 5,
            fieldGoalsMade: 0,
            fieldGoalsAttempted: 0,
            twoPointsMade: 0,
            twoPointsAttempted: 0,
            threePointsMade: 0,
            threePointsAttempted: 0,
            freeThrowsMade: 0,
            freeThrowsAttempted: 0,
          }],
        },
      };

      expect(basketballPassportDocumentedMetric(summary, "minutes")).toMatchObject({
        documentedCount: 2,
        bestValue: 12,
      });
      expect(basketballPassportDocumentedMetric(summary, "rebounds")).toMatchObject({
        documentedCount: 2,
        bestValue: 5,
      });
      expect(basketballPassportDocumentedMetric(summary, "fieldGoals")).toMatchObject({
        documentedCount: 3,
        bestValue: null,
        bestGames: [],
        shootingMade: 5,
        shootingAttempted: 10,
        shootingPercentage: 50,
      });
      expect(basketballPassportDocumentedMetric(summary, "twoPoints")).toMatchObject({
        documentedCount: 3,
        shootingMade: 5,
        shootingAttempted: 7,
        shootingPercentage: 500 / 7,
      });
      expect(basketballPassportDocumentedMetric(summary, "threePoints")).toMatchObject({
        documentedCount: 3,
        shootingMade: 0,
        shootingAttempted: 3,
        shootingPercentage: 0,
      });
      expect(basketballPassportDocumentedMetric(summary, "freeThrows")).toMatchObject({
        documentedCount: 2,
        bestValue: null,
        shootingMade: 0,
        shootingAttempted: 0,
        shootingPercentage: null,
      });
      expect(basketballPassportMetricChartData(
        [summary],
        "SB League Women",
        "fieldGoals",
        new Date("2026-12-08T12:00:00.000Z"),
      )).toMatchObject([{
        average: 50,
        averageLabel: "50,0 %",
        totalLabel: "5/10",
        available: true,
      }]);
  });

  it("normalizes official season separators and marks only the active season", () => {
    expect(basketballPassportSeasonLabel("2026/2027")).toBe("2026–2027");
    expect(basketballPassportIsCurrentSeason(
      "2026/2027",
      new Date("2026-12-08T12:00:00.000Z"),
    )).toBe(true);
    expect(basketballPassportIsCurrentSeason(
      "2025/2026",
      new Date("2026-12-08T12:00:00.000Z"),
    )).toBe(false);
  });

  it("builds separate chronological points charts from existing Career averages", () => {
    const statistic = (
      season: string,
      competition: string,
      games: number,
      average: string | null,
    ) => ({
      season,
      club: "KLIQUE BC",
      competition,
      coverage: "official_season" as const,
      coverageLabel: `${games} matchs officiels`,
      summary: "",
      stats: [],
      career: {
        games,
        minutes: null,
        points: average === null ? null : { total: "0", average },
        rebounds: null,
        assists: null,
        steals: null,
        blocks: null,
        fieldGoals: null,
      },
    });
    const statistics = [
      statistic("2026/2027", "NLB Women", 5, "11,6"),
      statistic("2026/2027", "SB League Women", 8, "2,6"),
      statistic("2025/2026", "NLB Women", 26, "8,8"),
      statistic("2024/2025", "NLB Women", 22, "8,0"),
      statistic("2023/2024", "NLB Women", 21, "7,2"),
    ];

    expect(basketballPassportPointsChartData(
      statistics,
      "NLB Women",
      new Date("2026-12-08T12:00:00.000Z"),
    )).toEqual([
      {
        season: "2023/2024",
        average: 7.2,
        averageLabel: "7,2",
        totalLabel: "0",
        games: 21,
        current: false,
        available: true,
      },
      {
        season: "2024/2025",
        average: 8,
        averageLabel: "8,0",
        totalLabel: "0",
        games: 22,
        current: false,
        available: true,
      },
      {
        season: "2025/2026",
        average: 8.8,
        averageLabel: "8,8",
        totalLabel: "0",
        games: 26,
        current: false,
        available: true,
      },
      {
        season: "2026/2027",
        average: 11.6,
        averageLabel: "11,6",
        totalLabel: "0",
        games: 5,
        current: true,
        available: true,
      },
    ]);
    expect(basketballPassportPointsChartData(
      statistics.map((summary) => ({
        ...summary,
        officialLeagueId: summary.competition === "NLB Women" ? "7" : "6",
      })),
      "official:7",
      new Date("2026-12-08T12:00:00.000Z"),
    )).toHaveLength(4);
    expect(basketballPassportPointsChartData([
      statistic("2024/2025", "Test League", 4, null),
      statistic("2023/2024", "Test League", 3, "0,0"),
    ], "Test League")).toEqual([
      {
        season: "2023/2024",
        average: 0,
        averageLabel: "0,0",
        totalLabel: "0",
        games: 3,
        current: false,
        available: true,
      },
      {
        season: "2024/2025",
        average: null,
        averageLabel: null,
        totalLabel: null,
        games: 4,
        current: false,
        available: false,
      },
    ]);
  });

  it("builds and deduplicates current official competition links from league identifiers", () => {
    const statistic = (
      officialLeagueId: string,
      competition: string,
      club: string,
    ) => ({
      season: "2026/2027",
      club,
      competition,
      officialSeasonId: "31",
      officialLeagueId,
      officialTeamId: club,
      coverage: "official_season" as const,
      coverageLabel: "1 match officiel",
      summary: "",
      stats: [],
      career: {
        games: 1,
        minutes: null,
        points: { total: "1", average: "1,0" },
        rebounds: null,
        assists: null,
        steals: null,
        blocks: null,
        fieldGoals: null,
      },
    });

    expect(basketballPassportCurrentCompetitions([
      statistic("7", "NLB Women", "11"),
      statistic("6", "SB League Women", "10"),
      statistic("6", "SB League Women", "12"),
      {
        ...statistic("7", "NLB Women", "11"),
        season: "2025/2026",
        officialSeasonId: "30",
      },
    ], new Date("2026-12-08T12:00:00.000Z"))).toEqual([
      {
        season: "2026/2027",
        officialSeasonId: "31",
        officialLeagueId: "6",
        shortLabel: "LNA",
        competition: "SB League Women",
      },
      {
        season: "2026/2027",
        officialSeasonId: "31",
        officialLeagueId: "7",
        shortLabel: "LNB",
        competition: "NLB Women",
      },
    ]);
  });
});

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
  twoPointsMade: null,
  twoPointsAttempted: null,
  threePointsMade: null,
  threePointsAttempted: null,
  freeThrowsMade: null,
  freeThrowsAttempted: null,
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
        fieldGoals: { total: "6/15", average: "40 %" },
        twoPoints: null,
        threePoints: null,
        freeThrows: null,
      },
      gameDetails: null,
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
        twoPoints: null,
        threePoints: null,
        freeThrows: null,
      },
      gameDetails: null,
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
      <AthletePassportBasketballPreview
        data={savedBasketballPassport}
        statistics={[]}
        crmReference={{
          objective: "",
          longTerm: "",
          desiredAreas: "",
          heightWeight: "",
          birthDate: "",
          nationalities: [
            { countryCode: "CH", countryName: "Suisse" },
            { countryCode: "MU", countryName: "Maurice" },
          ],
        }}
      />,
    );
    expect(withoutStatistics).toContain("Alex Exemple");
    expect(withoutStatistics).toContain("KLIQUE BC");
    expect(withoutStatistics).toContain("Postes 3 · 4 · 5");
    expect(withoutStatistics).toContain("Nationalités confirmées");
    expect(withoutStatistics).toContain("Maurice");
    expect(withoutStatistics).toContain("<svg");
    expect(withoutStatistics).not.toContain("Stats clés");

    const withStatistics = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={savedBasketballPassport}
        initialSection="career"
        initialPage={1}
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
          gameDetails: {
            establishedParticipationCount: 2,
            namedWithoutEstablishedParticipationCount: 1,
            games: [{
              gameId: "game-zero",
              date: "2026-10-10",
              opponent: "Club Zéro",
              side: "home",
              points: 0,
            }, {
              gameId: "game-null",
              date: "2026-10-18",
              opponent: "Club Inconnu",
              side: "away",
              points: null,
            }],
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
    expect(withStatistics).toContain("Explorer les performances");
    expect(withStatistics).not.toContain("Matchs de la saison");
    expect(withStatistics).not.toContain("2 participations confirmées sur 2 matchs officiels");
    expect(withStatistics).not.toContain("Club Zéro");
    expect(withStatistics).not.toContain(">Passes<");
  });

  it("features a single match once and keeps its other reliable statistics", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={savedBasketballPassport}
        initialSection="career"
        initialPage={1}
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
    expect(markup).not.toContain("Matchs de la saison");
  });

  it("starts Career with a documented path and discloses partial coverage", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={savedBasketballPassport}
        initialSection="career"
        statistics={[{
          season: "2025-2026",
          club: "KLIQUE BC U18",
          competition: "U18M CSJC",
          sourceCoverage: "verified",
          coverage: "official_season",
          coverageLabel: "8 matchs officiels",
          summary: "",
          stats: [],
          career: {
            games: 8,
            minutes: null,
            points: null,
            rebounds: null,
            assists: null,
            steals: null,
            blocks: null,
            fieldGoals: null,
          },
        }, {
          season: "2026-2027",
          club: "KLIQUE BC U18",
          competition: "Coupe Suisse U18",
          sourceCoverage: "partial",
          coverage: "official_season",
          coverageLabel: "couverture officielle partielle",
          summary: "",
          stats: [],
          career: {
            games: 1,
            minutes: null,
            points: null,
            rebounds: null,
            assists: null,
            steals: null,
            blocks: null,
            fieldGoals: null,
          },
        }]}
      />,
    );

    expect(markup).toContain(">Parcours<");
    expect(markup).toContain("2025–2027");
    expect(markup).toContain("KLIQUE BC U18");
    expect(markup).toContain("U18M CSJC · Coupe Suisse U18");
    expect(markup).toContain("Historique documenté, non exhaustif");
    expect(markup).toContain("Ouvrir le bilan détaillé");
  });
});
