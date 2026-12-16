import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportBadmintonPreview } from "@/components/crm/AthletePassportBadmintonPreview";
import { AthletePassportFootballPreview } from "@/components/crm/AthletePassportFootballPreview";
import type {
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportFootballData,
} from "@/types/athlete-passport";

const data: AthletePassportData = {
  athleteName: "Athlète fictive",
  sport: "Basketball",
  clubTeam: "Club fictif",
  positionDiscipline: "Meneuse",
  shortPresentation: "Profil fictif.",
  portraitUrl: null,
  honours: [],
  gallery: [],
  sportingProject: {
    availability: "",
    soughtProjects: "",
    education: "",
    diploma: "",
    languages: "",
    source: "Fixture",
    confirmedAt: null,
  },
  wingspanCm: null,
  standingReachCm: null,
};

const reference: AthletePassportCrmProjectReference = {
  objective: "",
  longTerm: "",
  desiredAreas: "",
  heightWeight: "",
  birthDate: "",
  nationalities: [],
};

const football: AthletePassportFootballData = {
  source: null,
  profile: null,
  availability: null,
  career: [],
  seasons: [],
  matches: [],
  documentedHonours: [],
  highlights: [],
  version: null,
};

describe("Agent Passport export permissions", () => {
  it("removes basketball export actions when the mandate excludes exports", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={data}
        statistics={[]}
        crmReference={reference}
        allowExport={false}
      />,
    );
    expect(markup).not.toContain("PDF complet");
    expect(markup).not.toContain("PNG de cette fiche");
  });

  it("removes badminton export actions when the mandate excludes exports", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportBadmintonPreview
        data={{ ...data, sport: "Badminton" }}
        tournaments={[]}
        badmintonData={{ rankings: [], interclubs: [], documentedHonours: [] }}
        crmReference={reference}
        allowExport={false}
      />,
    );
    expect(markup).not.toContain(">PDF<");
    expect(markup).not.toContain(">PNG<");
  });

  it("removes football Passport and chart export actions without permission", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportFootballPreview
        data={{ ...data, sport: "Football" }}
        footballData={football}
        crmReference={reference}
        allowExport={false}
        onClose={() => undefined}
      />,
    );
    expect(markup).not.toContain("PDF complet");
    expect(markup).not.toContain("PNG de la fiche");
    expect(markup).not.toContain("Exporter ce graphique");
  });
});
