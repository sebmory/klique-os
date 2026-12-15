import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AthletePassportBadmintonPreview } from "@/components/crm/AthletePassportBadmintonPreview";
import {
  buildAthletePassportBadmintonTournaments,
} from "@/lib/athlete-passports/badminton";
import {
  buildBadmintonPassportPages,
} from "@/lib/athlete-passports/badminton-passport-export";
import { badmintonPassportLocalFixture } from "@/lib/athlete-passports/badminton-local-fixture";
import type {
  AthletePassportData,
} from "@/types/athlete-passport";
import type { SportsWatchCandidate } from "@/types/sports-watch";

const data: AthletePassportData = {
  athleteName: "Yann Tercier",
  sport: "Badminton",
  clubTeam: "BC Yverdon-les-Bains",
  positionDiscipline: "-",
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

const candidate: SportsWatchCandidate = {
  id: "11111111-1111-4111-8111-111111111111",
  athleteId: "yann-tercier",
  athleteName: "Yann Tercier",
  sourceName: "Swiss Badminton / Tournamentsoftware",
  sourceUrl: "https://sb.tournamentsoftware.com/player-profile/official",
  articleUrl: "https://sb.tournamentsoftware.com/sport/draw.aspx?id=official&draw=85",
  title: "RT - Tournoi d'Yverdon-les-Bains — XD - Serie 2",
  excerpt: "RT - Tournoi d'Yverdon-les-Bains — XD - Serie 2 (mixte) — Finale. Équipe 1 officielle : Yann Tercier et Sabrina Roth. Équipe 2 officielle : Benjamin Dornois et Marie Roig-Pons. Équipe d’Yann Tercier : Yann Tercier et Sabrina Roth. Partenaire d’Yann Tercier : Sabrina Roth. Adversaires : Benjamin Dornois et Marie Roig-Pons. Équipe gagnante explicite : Yann Tercier et Sabrina Roth. Scores dans l’ordre officiel des équipes : 15-11, 14-16, 15-9. Scores du point de vue de l’équipe d’Yann Tercier : 15-11, 14-16, 15-9.",
  resultKind: "collective_result",
  publicationDate: null,
  eventDateFrom: "2026-12-05",
  eventDateTo: "2026-12-05",
  collectedAt: "2026-12-06T10:00:00.000Z",
  attributionStatus: "matched",
  attributionEvidence: ["Identifiant officiel 127071."],
  verificationStatus: "verified",
  adminStatus: "pending",
  supersedesCandidateId: null,
  version: 1,
};

const emptyBadmintonData = {
  rankings: [],
  interclubs: [],
  documentedHonours: [],
};

describe("badminton Player Passport", () => {
  it("builds career pages from collected matches without claiming complete coverage", () => {
    const tournaments = buildAthletePassportBadmintonTournaments([candidate]);
    const pages = buildBadmintonPassportPages({
      data,
      tournaments,
      badmintonData: emptyBadmintonData,
      crmReference: {
        objective: "",
        longTerm: "",
        desiredAreas: "",
        heightWeight: "",
        birthDate: "2007-06-28",
        nationalities: [{ countryCode: "CH", countryName: "Suisse" }],
      },
    });

    expect(tournaments).toEqual([
      expect.objectContaining({
        title: "RT - Tournoi d'Yverdon-les-Bains",
        coverage: "collected_matches",
        coverageNote: expect.stringContaining("parcours complet du tournoi n’est pas attesté"),
        disciplines: [
          expect.objectContaining({
            discipline: "mixte",
            matches: [
              expect.objectContaining({
                partner: "Sabrina Roth",
                opponents: "Benjamin Dornois et Marie Roig-Pons",
                athleteScore: "15-11, 14-16, 15-9",
              }),
            ],
          }),
        ],
      }),
    ]);
    expect(pages.map((page) => page.kind)).toEqual([
      "profile",
      "path",
      "explorer",
      "career",
    ]);
  });

  it("keeps only populated common sections and paginates compact content", () => {
    const pages = buildBadmintonPassportPages({
      data: {
        ...data,
        honours: Array.from({ length: 7 }, (_, index) => ({
          id: `honour-${index}`,
          kind: "individual_distinction" as const,
          period: `202${index}`,
          teamSelection: "",
          category: "",
          competition: "",
          fact: `Repère ${index}`,
          source: "",
          status: "draft" as const,
          selectionParticipation: null,
          confirmedSelectionCount: null,
          sourceDistinctionId: null,
        })),
        gallery: Array.from({ length: 5 }, (_, index) => ({
          visualId: `visual-${index}`,
          url: `https://example.test/${index}.jpg`,
          caption: `Visuel ${index}`,
          credit: "",
        })),
        sportingProject: {
          ...data.sportingProject,
          availability: "Disponible",
        },
      },
      tournaments: [],
      badmintonData: emptyBadmintonData,
      crmReference: {
        objective: "",
        longTerm: "",
        desiredAreas: "",
        heightWeight: "",
        birthDate: "2007-06-28",
        nationalities: [],
      },
    });

    expect(pages.map((page) => page.kind)).toEqual([
      "profile",
      "project",
      "path",
      "honours",
      "honours",
      "gallery",
      "gallery",
    ]);
  });

  it("renders the shared private profile without inventing honours or disciplines", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportBadmintonPreview
        data={data}
        tournaments={[]}
        badmintonData={emptyBadmintonData}
        crmReference={{
          objective: "",
          longTerm: "",
          desiredAreas: "",
          heightWeight: "",
          birthDate: "2007-06-28",
          nationalities: [{ countryCode: "CH", countryName: "Suisse" }],
        }}
      />,
    );

    expect(markup).toContain("Passport badminton de Yann Tercier");
    expect(markup).toContain("Profil badminton");
    expect(markup).toContain("BC Yverdon-les-Bains");
    expect(markup).toContain("Suisse");
    expect(markup).not.toContain("Résultat collectif");
    expect(markup).not.toContain("Objectif CRM");
    expect(markup).not.toContain("Club / équipe CRM");
    expect(markup).not.toContain("Non renseigné");
    expect(markup).not.toContain("en préparation");
  });

  it("adds rankings, interclubs, documented honours and the performance explorer", () => {
    const tournaments = buildAthletePassportBadmintonTournaments([candidate]);
    const pages = buildBadmintonPassportPages({
      data,
      tournaments,
      badmintonData: badmintonPassportLocalFixture,
      crmReference: {
        objective: "",
        longTerm: "",
        desiredAreas: "",
        heightWeight: "",
        birthDate: "2007-06-28",
        nationalities: [],
      },
    });
    const markup = renderToStaticMarkup(
      <AthletePassportBadmintonPreview
        data={data}
        tournaments={tournaments}
        badmintonData={badmintonPassportLocalFixture}
        crmReference={{
          objective: "",
          longTerm: "",
          desiredAreas: "",
          heightWeight: "",
          birthDate: "2007-06-28",
          nationalities: [],
        }}
      />,
    );

    expect(pages.map((page) => page.kind)).toEqual(expect.arrayContaining([
      "profile",
      "interclubs",
      "documented-honours",
      "explorer",
    ]));
    expect(markup).toContain("National");
    expect(markup).toContain("#154");
    expect(markup).toContain("Interclubs");
    expect(markup).toContain("Performance");
  });
});
