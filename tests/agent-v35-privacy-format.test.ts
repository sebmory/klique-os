import { describe, expect, it } from "vitest";
import { filterAgentFootballData } from "@/lib/agents/passports";
import { emptyAthletePassportFootballData } from "@/lib/athlete-passports/football-history-repository";
import { formatStatisticNumber, formatStatisticValue } from "@/lib/athlete-passports/statistic-format";

describe("Agent V3.5 privacy and statistic formatting", () => {
  it("applies football media and availability permissions independently", () => {
    const data = {
      ...emptyAthletePassportFootballData(),
      availability: {
        contractStatus: "free_agent" as const,
        availableFrom: "2027-07-01",
        openToTrials: true,
        contactAuthorized: true,
        soughtLevel: "",
        mobility: "",
        soughtRegions: [],
        soughtCountries: [],
        representation: "",
      },
      highlights: [{
        id: "local",
        label: "Vidéo privée",
        url: "http://localhost/video",
        eventDate: null,
        opponent: "",
        competition: "",
      }],
    };
    const restricted = filterAgentFootballData(data, ["profile", "statistics"]);
    expect(restricted.highlights).toEqual([]);
    expect(restricted.availability).toBeNull();
    expect(filterAgentFootballData(data, ["profile", "statistics", "media"]).highlights)
      .toEqual(data.highlights);
    expect(filterAgentFootballData(data, ["profile", "statistics", "media"]).availability)
      .toBeNull();
    expect(filterAgentFootballData(data, ["profile", "statistics", "availability"]).availability)
      .toEqual(data.availability);
    expect(filterAgentFootballData(data, ["profile", "statistics", "availability"]).highlights)
      .toEqual([]);
    expect(data.highlights).toHaveLength(1);
    expect(data.availability).not.toBeNull();
  });

  it("formats values without changing source precision", () => {
    const source = "1,4000000000000001";
    expect(formatStatisticValue(source, "average")).toBe("1,4");
    expect(source).toBe("1,4000000000000001");
    expect(formatStatisticValue("4,1000000000000005", "average")).toBe("4,1");
    expect(formatStatisticValue("115,384615 %", "percentage")).toBe("115,38 %");
    expect(formatStatisticValue("18", "total")).toBe("18");
    expect(formatStatisticValue("indisponible", "value")).toBe("indisponible");
    expect(formatStatisticNumber(115.384615, { signed: true })).toBe("+115,38");
  });
});
