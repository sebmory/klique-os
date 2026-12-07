import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AthletePassportBasketballPreview,
  basketballPositionLabel,
} from "@/components/crm/AthletePassportBasketballPreview";
import {
  aggregateVerifiedBasketballStats,
  parseVerifiedBasketballPerformance,
} from "@/lib/athlete-passports/basketball-stats";
import type { AthletePassportData } from "@/types/athlete-passport";

const savedBasketballPassport: AthletePassportData = {
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "3,4,5",
  shortPresentation: "Une joueuse engagée, intense et tournée vers le collectif.",
  portraitUrl: "https://example.test/portrait.jpg",
};

describe("Athlete Passport basketball preview", () => {
  it("aggregates only complete verified values per competition and season", () => {
    const performances = [
      {
        competition: "SB League Women",
        season: "2026-2027",
        eventDate: "2026-11-02",
        minutes: 20,
        points: 10,
        rebounds: 4,
        assists: null,
      },
      {
        competition: "SB League Women",
        season: "2026-2027",
        eventDate: "2026-10-25",
        minutes: 16,
        points: 6,
        rebounds: 6,
        assists: null,
      },
    ];

    expect(aggregateVerifiedBasketballStats(performances)).toEqual([{
      season: "2026-2027",
      competition: "SB League Women",
      coverage: "documented_matches",
      summary: "2 matchs documentés · 8 points / match",
      stats: [
        { key: "gamesPlayed", label: "Matchs documentés", value: "2" },
        { key: "minutesPerGame", label: "Minutes / match", value: "18 min" },
        { key: "pointsPerGame", label: "Points / match", value: "8" },
        { key: "reboundsPerGame", label: "Rebonds / match", value: "5" },
      ],
    }]);
  });

  it("describes a single documented match with its actual available value", () => {
    expect(aggregateVerifiedBasketballStats([{
      competition: "NLB Women",
      season: "2026-2027",
      eventDate: "2026-10-25",
      minutes: null,
      points: 16,
      rebounds: null,
      assists: null,
    }])).toEqual([{
      season: "2026-2027",
      competition: "NLB Women",
      coverage: "documented_matches",
      summary: "1 match documenté · 16 points",
      stats: [
        { key: "gamesPlayed", label: "Match documenté", value: "1" },
        { key: "pointsPerGame", label: "Points / match", value: "16" },
      ],
    }]);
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
        "Statistiques individuelles explicitement présentes : PTS 8.",
      ].join(" "),
    });

    expect(performance).toMatchObject({
      competition: "SB League Women",
      season: "2026-2027",
      points: 8,
      minutes: null,
      rebounds: null,
      assists: null,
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
        statistics={[{
          season: "2026-2027",
          competition: "SB League Women",
          coverage: "documented_matches",
          summary: "2 matchs documentés · 8 points / match",
          stats: [{ key: "gamesPlayed", label: "Matchs documentés", value: "2" }],
        }]}
      />,
    );
    expect(withStatistics).toContain("Stats clés");
    expect(withStatistics).toContain("SB League Women");
    expect(withStatistics).toContain("2026–2027");
    expect(withStatistics).toContain("2 matchs documentés · 8 points / match");
  });

  it("features a single match once and keeps its other reliable statistics", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={savedBasketballPassport}
        statistics={[{
          season: "2026-2027",
          competition: "NLB Women",
          coverage: "documented_matches",
          summary: "1 match documenté · 16 points",
          stats: [
            { key: "gamesPlayed", label: "Match documenté", value: "1" },
            { key: "pointsPerGame", label: "Points / match", value: "16" },
            { key: "reboundsPerGame", label: "Rebonds / match", value: "7" },
          ],
        }]}
      />,
    );

    expect(markup.match(/>16</g)).toHaveLength(1);
    expect(markup).toContain("Sur 1 match documenté · NLB Women · 2026–2027");
    expect(markup).toContain(">7</strong><span");
    expect(markup).toContain(">Rebonds</span>");
    expect(markup).not.toContain("Points / match");
    expect(markup).not.toContain(">Match documenté</span>");
  });
});
