import type {
  AthletePassportFootballData,
  AthletePassportFootballImportPayload,
  AthletePassportFootballPosition,
} from "@/types/athlete-passport";

export type FootballFixtureKind =
  | "outfield"
  | "goalkeeper"
  | "free-agent"
  | "incomplete";

const positionFor = (kind: FootballFixtureKind): AthletePassportFootballPosition =>
  kind === "goalkeeper" ? "goalkeeper" : "central_midfielder";

export const buildAthletePassportFootballFixture = (
  kind: FootballFixtureKind,
): AthletePassportFootballData => {
  const isIncomplete = kind === "incomplete";
  const isGoalkeeper = kind === "goalkeeper";
  const isFreeAgent = kind === "free-agent";
  const payload: AthletePassportFootballImportPayload = {
    source: {
      sourceKind: "manual",
      sourceName: "Fixture locale Player Passport Football",
      sourceUrl: `https://fixtures.klique.test/football/${kind}`,
      observedAt: "2026-12-16T12:00:00.000Z",
      evidenceLevel: "declared",
      coverage: isIncomplete ? "unknown" : "partial",
      coverageNote: "Données fictives isolées, disponibles uniquement en développement.",
    },
    profile: {
      birthDate: isIncomplete ? null : "2002-06-14",
      nationalities: isIncomplete
        ? []
        : [{ countryCode: "CH", countryName: "Suisse" }],
      heightCm: isIncomplete ? null : isGoalkeeper ? 193 : 181,
      weightKg: isIncomplete ? null : isGoalkeeper ? 86 : 74,
      shirtNumber: isIncomplete ? null : isGoalkeeper ? 1 : 8,
      club: isFreeAgent ? "" : "KLIQUE FC Démo",
      team: isFreeAgent ? "" : "Première équipe",
      division: isFreeAgent ? "" : "Ligue Démo",
      strongFoot: isIncomplete ? null : "right",
      primaryPosition: isIncomplete ? null : positionFor(kind),
      secondaryPositions: isIncomplete || isGoalkeeper
        ? []
        : ["attacking_midfielder"],
      sportingPresentation: isIncomplete
        ? ""
        : "Profil fictif utilisé pour contrôler le lecteur local.",
      qualities: isIncomplete ? [] : ["Lecture du jeu", "Intensité", "Technique"],
      project: isIncomplete ? "" : "Poursuivre un projet sportif structuré.",
      languages: isIncomplete ? [] : ["Français", "Anglais"],
      education: isIncomplete ? "" : "Formation fictive.",
      videoLinks: isIncomplete
        ? []
        : [{ label: "Highlights fictifs", url: "https://fixtures.klique.test/video" }],
    },
    availability: {
      contractStatus: isFreeAgent ? "free_agent" : isIncomplete ? null : "under_contract",
      availableFrom: isFreeAgent ? "2027-01-01" : null,
      soughtLevel: isFreeAgent ? "Projet semi-professionnel ou professionnel" : "",
      mobility: isFreeAgent ? "Suisse et pays limitrophes" : "",
      soughtRegions: isFreeAgent ? ["Suisse romande"] : [],
      soughtCountries: isFreeAgent ? ["Suisse", "France"] : [],
      openToTrials: isFreeAgent ? true : null,
      representation: "",
      contactAuthorized: isFreeAgent ? true : null,
    },
    career: isIncomplete ? [] : [{
      id: "career-demo-2025",
      club: "KLIQUE FC Démo",
      team: "Première équipe",
      division: "Ligue Démo",
      from: "2025-07",
      to: null,
    }],
    seasons: isIncomplete ? [] : [{
      id: "season-demo-2025",
      season: "2025–2026",
      club: "KLIQUE FC Démo",
      team: "Première équipe",
      division: "Ligue Démo",
      competition: "Championnat Démo",
      competitionKind: "league",
      totals: {
        appearances: 18,
        starts: 14,
        minutes: 1320,
        goals: isGoalkeeper ? 0 : 6,
        assists: isGoalkeeper ? 0 : 5,
        yellowCards: 3,
        redCards: 0,
        goalsConceded: isGoalkeeper ? 17 : null,
        cleanSheets: isGoalkeeper ? 7 : null,
        saves: isGoalkeeper ? 68 : null,
        penaltiesSaved: isGoalkeeper ? 2 : null,
      },
      totalsCoverage: "complete",
      minutesCoverage: "complete",
    }],
    matches: isIncomplete ? [] : [{
      id: "match-demo-1",
      seasonId: "season-demo-2025",
      officialMatchId: null,
      eventDate: "2026-03-08",
      competition: "Championnat Démo",
      competitionKind: "league",
      team: "KLIQUE FC Démo",
      opponent: "Athletic Démo",
      score: "2–1",
      presenceStatus: "starter",
      starter: true,
      entryMinute: null,
      exitMinute: 90,
      minutes: 90,
      goals: isGoalkeeper ? 0 : 1,
      assists: isGoalkeeper ? 0 : 1,
      yellowCards: 0,
      redCards: 0,
      goalsConceded: isGoalkeeper ? 1 : null,
      cleanSheet: isGoalkeeper ? false : null,
      saves: isGoalkeeper ? 5 : null,
      penaltiesSaved: isGoalkeeper ? 1 : null,
    }, {
      id: "match-demo-unused",
      seasonId: "season-demo-2025",
      officialMatchId: null,
      eventDate: "2026-03-15",
      competition: "Championnat Démo",
      competitionKind: "league",
      team: "KLIQUE FC Démo",
      opponent: "United Démo",
      score: "0–0",
      presenceStatus: "unused_substitute",
      starter: false,
      entryMinute: null,
      exitMinute: null,
      minutes: null,
      goals: null,
      assists: null,
      yellowCards: null,
      redCards: null,
      goalsConceded: null,
      cleanSheet: null,
      saves: null,
      penaltiesSaved: null,
    }],
    documentedHonours: isIncomplete ? [] : [{
      id: "honour-demo",
      period: "2025–2026",
      kind: "promotion",
      competition: "Championnat Démo",
      team: "KLIQUE FC Démo",
      fact: "Promotion fictive documentée pour la prévisualisation locale.",
    }],
    highlights: isIncomplete ? [] : [{
      id: "highlight-demo",
      label: "Highlights de démonstration",
      url: "https://fixtures.klique.test/highlights",
    }],
  };
  return { ...payload, version: 1 };
};

export const loadConfiguredFootballFixture = (): AthletePassportFootballData | null => {
  if (process.env.NODE_ENV !== "development") return null;
  const kind = process.env.KLIQUE_FOOTBALL_PASSPORT_LOCAL_FIXTURE;
  if (
    kind !== "outfield"
    && kind !== "goalkeeper"
    && kind !== "free-agent"
    && kind !== "incomplete"
  ) {
    return null;
  }
  return buildAthletePassportFootballFixture(kind);
};
