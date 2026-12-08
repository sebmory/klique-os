import { describe, expect, it } from "vitest";
import {
  buildBasketballPassportExportPages,
  selectBasketballPassportExportPages,
} from "@/lib/athlete-passports/basketball-passport-export";
import type { AthletePassportData } from "@/types/athlete-passport";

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
});
