import { describe, expect, it } from "vitest";
import {
  buildBasketballPassportExportPages,
  selectBasketballPassportExportPages,
} from "@/lib/athlete-passports/basketball-passport-export";
import type {
  AthletePassportBasketballStats,
  AthletePassportData,
} from "@/types/athlete-passport";

const repeatedPresentation = "Une présentation visible et suffisamment longue pour nécessiter une continuation. ";

const data: AthletePassportData = {
  athleteName: "Mila Exemple",
  sport: "Basketball",
  clubTeam: "Nyon Basket Féminin",
  positionDiscipline: "3,4",
  shortPresentation: repeatedPresentation.repeat(30),
  portraitUrl: "https://assets.example.test/portrait.jpg",
  honours: [{
    id: "honour-1",
    kind: "team_title",
    period: "2026-2027",
    teamSelection: "Nyon Basket Féminin",
    category: "Senior",
    competition: "Coupe Suisse",
    fact: "Titre collectif visible.",
    source: "SOURCE INTERNE ADMIN À EXCLURE",
    status: "validated",
    selectionParticipation: null,
    confirmedSelectionCount: null,
    sourceDistinctionId: null,
  }],
  gallery: [{
    visualId: "visual-1",
    url: "https://assets.example.test/gallery.jpg",
    caption: "Finale",
    credit: "Photographe Exemple",
  }],
  sportingProject: {
    availability: "Disponible",
    soughtProjects: "Projet compétitif",
    education: "Formation",
    diploma: "Diplôme",
    languages: "Français",
    source: "AUTRE SOURCE INTERNE À EXCLURE",
    confirmedAt: "2026-12-08T10:00:00.000Z",
  },
  wingspanCm: 182,
  standingReachCm: 229,
};

const careerSummary = (
  competition: string,
  detailed: boolean,
): AthletePassportBasketballStats => ({
  season: "2026/2027",
  club: "KLIQUE BC",
  competition,
  coverage: "official_season",
  coverageLabel: "5 matchs officiels",
  summary: "",
  stats: [],
  career: {
    games: 5,
    minutes: detailed ? { total: "100 min", average: "20 min" } : null,
    points: { total: "50", average: "10" },
    rebounds: detailed ? { total: "20", average: "4" } : null,
    assists: detailed ? { total: "10", average: "2" } : null,
    steals: detailed ? { total: "5", average: "1" } : null,
    blocks: detailed ? { total: "2", average: "0,4" } : null,
    fieldGoals: detailed ? { total: "20/40", average: null } : null,
  },
});

describe("Basketball Passport exports", () => {
  it("builds complete continuation pages without internal Admin sources", () => {
    const pages = buildBasketballPassportExportPages({
      data,
      statistics: [],
      crmReference: {
        objective: "",
        longTerm: "",
        desiredAreas: "",
        heightWeight: "178 cm / 68 kg",
        birthDate: "2008-03-13",
        nationalities: [
          { countryCode: "CH", countryName: "Suisse" },
          { countryCode: "MU", countryName: "Maurice" },
        ],
      },
      exportedAt: new Date("2026-12-08T10:00:00.000Z"),
    });
    const serialized = JSON.stringify(pages);
    const profileMainPages = selectBasketballPassportExportPages(pages, {
      section: "profile",
      pageIndex: 0,
    });

    expect(profileMainPages.length).toBeGreaterThan(1);
    expect(profileMainPages.at(-1)).toMatchObject({
      kind: "profile-continuation",
      exportedAtLabel: "08.12.2026",
    });
    expect(serialized).toContain("Photographe Exemple");
    expect(serialized).toContain("https://assets.example.test/gallery.jpg");
    expect(serialized).toContain('"countryName":"Maurice"');
    expect(serialized).not.toContain("SOURCE INTERNE ADMIN À EXCLURE");
    expect(serialized).not.toContain("AUTRE SOURCE INTERNE À EXCLURE");
  });

  it("selects only the open logical sheet and all of its continuations", () => {
    const pages = buildBasketballPassportExportPages({
      data,
      statistics: [],
      crmReference: {
        objective: "",
        longTerm: "",
        desiredAreas: "",
        heightWeight: "",
        birthDate: "",
      },
    });

    expect(selectBasketballPassportExportPages(pages, {
      section: "profile",
      pageIndex: 0,
    }).every((page) => page.section === "profile" && page.sourcePageIndex === 0)).toBe(true);
    expect(selectBasketballPassportExportPages(pages, {
      section: "gallery",
      pageIndex: 0,
    })).toHaveLength(1);
  });

  it("uses the same compact Career grouping as the reader", () => {
    const pages = buildBasketballPassportExportPages({
      data,
      statistics: [
        careerSummary("SB League Women", true),
        careerSummary("NLB Women", false),
        careerSummary("Coupe Suisse", true),
      ],
      crmReference: {
        objective: "",
        longTerm: "",
        desiredAreas: "",
        heightWeight: "",
        birthDate: "",
      },
    });
    const pathPages = pages.filter((page) => page.kind === "career-path");
    const careerPages = pages.filter((page) => page.kind === "career");

    expect(pathPages).toHaveLength(1);
    expect(pathPages[0]).toMatchObject({
      sourcePageIndex: 0,
      stages: [{
        team: "KLIQUE BC",
        seasonLabel: "2026–2027",
        competitions: ["Coupe Suisse", "NLB Women", "SB League Women"],
      }],
    });
    expect(careerPages).toHaveLength(2);
    expect(careerPages[0]).toMatchObject({
      sourcePageIndex: 1,
      summaries: [
        { competition: "SB League Women" },
        { competition: "NLB Women" },
      ],
    });
    expect(careerPages[1]).toMatchObject({
      sourcePageIndex: 2,
      continuation: true,
      summaries: [{ competition: "Coupe Suisse" }],
    });
  });
});
