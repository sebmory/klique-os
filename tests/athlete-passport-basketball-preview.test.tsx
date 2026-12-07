import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import {
  aggregateVerifiedBasketballStats,
  parseVerifiedBasketballPerformance,
} from "@/lib/athlete-passports/basketball-stats";
import type { AthletePassportData } from "@/types/athlete-passport";

const savedBasketballPassport: AthletePassportData = {
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "Ailière",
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
      stats: [
        { key: "gamesPlayed", label: "Matchs joués", value: "2" },
        { key: "minutesPerGame", label: "Minutes / match", value: "18 min" },
        { key: "pointsPerGame", label: "Points / match", value: "8" },
        { key: "reboundsPerGame", label: "Rebonds / match", value: "5" },
      ],
    }]);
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
    expect(withoutStatistics).toContain("Ailière");
    expect(withoutStatistics).not.toContain("Stats clés");

    const withStatistics = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={savedBasketballPassport}
        statistics={[{
          season: "2026-2027",
          competition: "SB League Women",
          stats: [{ key: "gamesPlayed", label: "Matchs joués", value: "2" }],
        }]}
      />,
    );
    expect(withStatistics).toContain("Stats clés");
    expect(withStatistics).toContain("SB League Women");
    expect(withStatistics).toContain("2026-2027");
  });
});
