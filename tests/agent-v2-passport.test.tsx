import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AthletePassportDeclaredPage,
  buildDeclaredPassportPages,
} from "@/components/crm/AthletePassportDeclaredPage";
import {
  AthletePassportValidationError,
  validateAthletePassportData,
} from "@/lib/athlete-passports/validation";
import { hasAgentPassportMediaChanges } from "@/lib/agents/passports";

const legacyPassport = {
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "2",
  shortPresentation: "",
  portraitUrl: null,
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

describe("Agent V2 external Passport", () => {
  it("keeps legacy Passport JSON compatible and adds empty declarative defaults", () => {
    expect(validateAthletePassportData(legacyPassport)).toMatchObject({
      athleteName: "Alex Exemple",
      team: "",
      competition: "",
      biography: "",
      strengths: [],
      nationalities: [],
      mediaLinks: [],
      declaredCareer: [],
      declaredSeasons: [],
    });
  });

  it("normalizes agency provenance and renders declared data separately", () => {
    const data = validateAthletePassportData({
      ...legacyPassport,
      biography: "Arrière formée en Suisse.",
      strengths: ["Lecture du jeu", "Leadership"],
      birthDate: "2004-05-12",
      nationalities: [{ countryCode: "ch", countryName: "Suisse" }],
      heightCm: 178,
      weightKg: 67.4,
      declaredCareer: [{
        id: "career-1",
        season: "2026–2027",
        club: "KLIQUE BC",
        team: "Équipe première",
        competition: "Ligue nationale",
        role: "Arrière",
        summary: "Capitaine.",
        provenance: "official_api",
      }],
      declaredSeasons: [{
        id: "season-1",
        season: "2026–2027",
        club: "KLIQUE BC",
        team: "Équipe première",
        competition: "Ligue nationale",
        metrics: [{ id: "metric-1", label: "Points / match", value: "14,2" }],
        source: "Déclaration de l’athlète",
        confirmedAt: "2026-12-20",
        provenance: "official_api",
      }],
      mediaLinks: [{
        id: "media-1",
        kind: "highlight",
        label: "Highlights 2026",
        url: "https://video.example.test/highlights",
        provenance: "official_api",
      }],
    });

    expect(data.declaredCareer?.[0].provenance).toBe("agency_declared");
    expect(data.declaredSeasons?.[0].provenance).toBe("agency_declared");
    expect(data.mediaLinks?.[0].provenance).toBe("agency_declared");
    const pages = buildDeclaredPassportPages(data);
    const markup = pages.map((page) =>
      renderToStaticMarkup(<AthletePassportDeclaredPage data={data} page={page} />))
      .join("");
    expect(markup).toContain("Données déclarées");
    expect(markup).toContain("distinctes des données officielles");
    expect(markup).toContain("Points / match");
    expect(markup).toContain("Highlights 2026");
  });

  it("rejects unsafe media links and invalid measurements", () => {
    expect(() => validateAthletePassportData({
      ...legacyPassport,
      mediaLinks: [{
        id: "media-1",
        kind: "video",
        label: "Vidéo",
        url: "javascript:alert(1)",
      }],
    })).toThrowError(AthletePassportValidationError);
    expect(() => validateAthletePassportData({
      ...legacyPassport,
      weightKg: 500,
    })).toThrowError("Le poids doit être compris entre 20 et 300 kg.");
  });

  it("detects only portrait, gallery and link changes as media changes", () => {
    const current = validateAthletePassportData(legacyPassport);
    expect(hasAgentPassportMediaChanges(current, {
      ...current,
      biography: "Nouvelle biographie",
    })).toBe(false);
    expect(hasAgentPassportMediaChanges(current, {
      ...current,
      portraitUrl: "https://assets.example.test/portrait.webp",
    })).toBe(true);
    expect(hasAgentPassportMediaChanges(current, {
      ...current,
      mediaLinks: [{
        id: "media-1",
        kind: "video",
        label: "Interview",
        url: "https://video.example.test/interview",
        provenance: "agency_declared",
      }],
    })).toBe(true);
  });

  it("keeps enriched V3 media backward compatible and exposes dynamic performance pages", () => {
    const data = validateAthletePassportData({
      ...legacyPassport,
      declaredSeasons: [{
        id: "season-1",
        season: "2026–2027",
        club: "KLIQUE BC",
        team: "Première",
        competition: "Ligue nationale",
        metrics: [{ id: "metric-1", label: "Points / match", value: "14,2" }],
        source: "Agence",
        confirmedAt: null,
      }],
      mediaLinks: [{
        id: "media-1",
        kind: "full_match",
        label: "Finale",
        url: "https://video.example.test/finale",
        description: "Match complet",
        eventDate: "2026-12-20",
        opponent: "Rivales BC",
        competition: "Coupe",
        thumbnailUrl: "https://assets.example.test/finale.webp",
        isPrimary: true,
      }],
    });

    expect(data.mediaLinks?.[0]).toMatchObject({
      kind: "full_match",
      opponent: "Rivales BC",
      isPrimary: true,
      provenance: "agency_declared",
    });
    expect(buildDeclaredPassportPages(data).map((page) => page.kind))
      .toEqual(["performance", "media"]);
  });

  it("rejects multiple primary videos", () => {
    expect(() => validateAthletePassportData({
      ...legacyPassport,
      mediaLinks: ["a", "b"].map((id) => ({
        id,
        kind: "highlight",
        label: id,
        url: `https://video.example.test/${id}`,
        isPrimary: true,
      })),
    })).toThrowError("Une seule vidéo peut être définie comme principale.");
  });
});
