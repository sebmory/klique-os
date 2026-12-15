import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  createAdminAthletePassportHandlers,
} from "@/app/api/admin/athletes/[athleteId]/passport/route";
import { createAthletePassportHandlers } from "@/app/api/athlete/passport/route";
import { AthletePassportAccessError } from "@/lib/athlete-passports/access";
import { isAthleteAllowedRoute, isPartnerAllowedApi } from "@/proxy";
import type { AthletePassportRecord } from "@/types/athlete-passport";

const passport: AthletePassportRecord = {
  id: "22222222-2222-4222-8222-222222222222",
  workspaceId: "workspace-session",
  athleteId: "athlete-session",
  status: "draft",
  visibility: "private",
  data: {
    athleteName: "Alex Exemple",
    sport: "Basketball",
    clubTeam: "KLIQUE BC",
    positionDiscipline: "Meneur",
    shortPresentation: "Présentation privée.",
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
  },
  version: 1,
  createdByClerkUserId: "admin-session",
  updatedByClerkUserId: "admin-session",
  createdAt: "2026-12-07T12:00:00.000Z",
  updatedAt: "2026-12-07T12:00:00.000Z",
};

const eligible = {
  status: "found" as const,
  athleteId: "athlete-session",
  athleteIndex: 2,
  athlete: {
    key: "athlete-session",
    athleteId: "athlete-session",
    name: "Alex Exemple",
    sport: "Basketball",
    club: "KLIQUE BC",
    position: "Meneur",
    objective: "Intégrer un projet compétitif.",
    longTerm: "Évoluer au niveau professionnel.",
    desiredAreas: "Projet universitaire",
    heightWeight: "178 cm / 68 kg",
    birthDate: "2008-03-13",
    nationality: "Suisse / Mauricienne",
    profilePortraitUrl: "https://example.test/portrait.jpg",
    adhesionDate: "2026-01-01",
    palmares: "",
  },
  membership: {
    origin: "neon" as const,
    membership: null,
    status: "active" as const,
    isActive: true,
    startsAt: "2026-01-01T00:00:00.000Z",
    endsAt: null,
  },
};

const adminContext = {
  params: Promise.resolve({ athleteId: "athlete-session" }),
};

const adminDependencies = (overrides: Record<string, unknown> = {}) => ({
  getAccess: vi.fn().mockResolvedValue({
    clerkUserId: "admin-session",
    role: "admin",
    status: "active",
    workspaceId: "workspace-session",
  }),
  requireEligibleAthlete: vi.fn().mockResolvedValue(eligible),
  getPassport: vi.fn().mockResolvedValue(passport),
  getBasketballStats: vi.fn().mockResolvedValue([]),
  getExistingDistinctions: vi.fn().mockResolvedValue([]),
  getAvailableVisuals: vi.fn().mockResolvedValue([]),
  savePassport: vi.fn().mockResolvedValue({ status: "updated", passport }),
  ...overrides,
});

describe("Athlete Passport private routes", () => {
  it("returns verified basketball statistics only for a saved basketball Passport", async () => {
    const basketballStats = [{
      season: "2026-2027",
      club: "KLIQUE BC",
      competition: "SB League Women",
      coverage: "documented_matches" as const,
      coverageLabel: "4 matchs documentés",
      summary: "4 matchs documentés · 8,5 points / match",
      stats: [
        { key: "gamesPlayed" as const, label: "Matchs documentés", value: "4" },
        { key: "pointsPerGame" as const, label: "Points / match", value: "8,5" },
      ],
      career: {
        games: 4,
        minutes: null,
        points: { total: "34", average: "8,5" },
        rebounds: null,
        assists: null,
        steals: null,
        blocks: null,
        fieldGoals: null,
      },
    }];
    const mocks = adminDependencies({
      getBasketballStats: vi.fn().mockResolvedValue(basketballStats),
    });

    const response = await createAdminAthletePassportHandlers(mocks).GET(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport"),
      adminContext,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ basketballStats });
    expect(mocks.getBasketballStats).toHaveBeenCalledWith(
      "workspace-session",
      "athlete-session",
    );
  });

  it("returns reusable existing distinctions without exposing their workspace record", async () => {
    const existingDistinction = {
      id: "distinction-1",
      workspaceId: "workspace-session",
      athleteId: "athlete-session",
      type: "Athlète KLIQUE du mois",
      awardMonth: 10,
      awardYear: 2026,
      awardedAt: "2026-10-31T12:00:00.000Z",
      description: "Distinction validée.",
      createdAt: "2026-10-31T12:00:00.000Z",
      updatedAt: "2026-10-31T12:00:00.000Z",
    };
    const getExistingDistinctions = vi.fn().mockResolvedValue([existingDistinction]);
    const mocks = adminDependencies({
      requireEligibleAthlete: vi.fn().mockResolvedValue({
        ...eligible,
        athlete: { ...eligible.athlete, palmares: "Championne régionale." },
      }),
      getExistingDistinctions,
    });

    const response = await createAdminAthletePassportHandlers(mocks).GET(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport"),
      adminContext,
    );
    const body = await response.json();

    expect(body.existingDistinctions).toEqual([{
      id: "distinction-1",
      type: "Athlète KLIQUE du mois",
      awardMonth: 10,
      awardYear: 2026,
      description: "Distinction validée.",
    }]);
    expect(body.existingDistinctions[0]).not.toHaveProperty("workspaceId");
    expect(body.existingDistinctions[0]).not.toHaveProperty("athleteId");
    expect(body.existingPalmares).toBe("Championne régionale.");
    expect(getExistingDistinctions).toHaveBeenCalledWith(
      "athlete-session",
      "workspace-session",
    );
  });

  it("returns only the athlete visuals resolved inside the private Admin route", async () => {
    const availableVisuals = [{
      id: "story-studio:11111111-1111-4111-8111-111111111111",
      url: "https://assets.blob.vercel-storage.com/alex.jpg",
      label: "Photo Story Studio",
      source: "story_studio" as const,
      width: 1200,
      height: 1600,
    }];
    const getAvailableVisuals = vi.fn().mockResolvedValue(availableVisuals);
    const response = await createAdminAthletePassportHandlers(
      adminDependencies({ getAvailableVisuals }),
    ).GET(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport"),
      adminContext,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ availableVisuals });
    expect(getAvailableVisuals).toHaveBeenCalledWith(
      "workspace-session",
      "athlete-session",
      eligible,
    );
  });

  it("returns CRM project references without copying them into the Passport prefill", async () => {
    const response = await createAdminAthletePassportHandlers(
      adminDependencies({ getPassport: vi.fn().mockResolvedValue(null) }),
    ).GET(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport"),
      adminContext,
    );
    const body = await response.json();

    expect(body.projectReference).toEqual({
      objective: "Intégrer un projet compétitif.",
      longTerm: "Évoluer au niveau professionnel.",
      desiredAreas: "Projet universitaire",
      heightWeight: "178 cm / 68 kg",
      birthDate: "2008-03-13",
      nationalities: [
        { countryCode: "CH", countryName: "Suisse" },
        { countryCode: "MU", countryName: "Maurice" },
      ],
    });
    expect(body.prefill.sportingProject).toEqual({
      availability: "",
      soughtProjects: "",
      education: "",
      diploma: "",
      languages: "",
      source: "",
      confirmedAt: null,
    });
    expect(body.prefill.wingspanCm).toBeNull();
    expect(body.prefill.standingReachCm).toBeNull();
  });

  it("saves through the Admin route and returns a private DTO without author or workspace fields", async () => {
    const mocks = adminDependencies();
    const request = new Request("http://localhost/api/admin/athletes/athlete-session/passport", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ expectedVersion: 1, data: passport.data }),
    });

    const response = await createAdminAthletePassportHandlers(mocks).PUT(request, adminContext);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("private");
    expect(body.passport).toMatchObject({ visibility: "private", data: passport.data });
    expect(body.passport).not.toHaveProperty("workspaceId");
    expect(body.passport).not.toHaveProperty("athleteId");
    expect(body.passport).not.toHaveProperty("createdByClerkUserId");
    expect(body.passport).not.toHaveProperty("updatedByClerkUserId");
  });

  it("refuses an existing distinction reference outside the athlete workspace", async () => {
    const getExistingDistinctions = vi.fn().mockResolvedValue([]);
    const savePassport = vi.fn();
    const mocks = adminDependencies({ getExistingDistinctions, savePassport });
    const request = new Request("http://localhost/api/admin/athletes/athlete-session/passport", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedVersion: 1,
        data: {
          ...passport.data,
          honours: [{
            id: "honour-1",
            kind: "individual_distinction",
            period: "2026",
            teamSelection: "KLIQUE BC",
            category: "Senior",
            competition: "Distinctions KLIQUE",
            fact: "Distinction validée.",
            source: "Distinction KLIQUE existante",
            status: "validated",
            selectionParticipation: null,
            confirmedSelectionCount: null,
            sourceDistinctionId: "another-athlete-distinction",
          }],
        },
      }),
    });

    const response = await createAdminAthletePassportHandlers(mocks).PUT(
      request,
      adminContext,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "Une distinction réutilisée n’appartient pas à cet athlète dans ce workspace.",
    });
    expect(getExistingDistinctions).toHaveBeenCalledWith(
      "athlete-session",
      "workspace-session",
    );
    expect(savePassport).not.toHaveBeenCalled();
  });

  it("rejects gallery references outside the athlete workspace", async () => {
    const savePassport = vi.fn();
    const mocks = adminDependencies({
      getAvailableVisuals: vi.fn().mockResolvedValue([]),
      savePassport,
    });
    const request = new Request("http://localhost/api/admin/athletes/athlete-session/passport", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedVersion: 1,
        data: {
          ...passport.data,
          gallery: [{
            visualId: "story-studio:another-athlete-photo",
            url: "https://example.test/untrusted.jpg",
            caption: "",
            credit: "",
          }],
        },
      }),
    });

    const response = await createAdminAthletePassportHandlers(mocks).PUT(
      request,
      adminContext,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "Une photo sélectionnée n’appartient pas à cet athlète dans ce workspace.",
    });
    expect(savePassport).not.toHaveBeenCalled();
  });

  it("replaces submitted gallery URLs with the verified source URL before saving", async () => {
    const verifiedUrl = "https://assets.blob.vercel-storage.com/alex.jpg";
    const savePassport = vi.fn().mockImplementation(async (input) => ({
      status: "updated",
      passport: { ...passport, data: input.data },
    }));
    const mocks = adminDependencies({
      getAvailableVisuals: vi.fn().mockResolvedValue([{
        id: "story-studio:photo-1",
        url: verifiedUrl,
        label: "Photo Story Studio",
        source: "story_studio",
        width: 1200,
        height: 1600,
      }]),
      savePassport,
    });
    const response = await createAdminAthletePassportHandlers(mocks).PUT(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedVersion: 1,
          data: {
            ...passport.data,
            gallery: [{
              visualId: "story-studio:photo-1",
              url: "https://example.test/client-value.jpg",
              caption: "Avant-match",
              credit: "KLIQUE",
            }],
          },
        }),
      }),
      adminContext,
    );

    expect(response.status).toBe(200);
    expect(savePassport).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        gallery: [expect.objectContaining({ url: verifiedUrl })],
      }),
    }));
  });

  it.each([
    ["permanent_id_missing", "athleteId permanent"],
    ["permanent_id_duplicate", "plusieurs fiches Sheets"],
  ] as const)("refuses %s identity resolution before storage", async (code, message) => {
    const mocks = adminDependencies({
      requireEligibleAthlete: vi.fn().mockRejectedValue(new AthletePassportAccessError(code, message)),
    });
    const response = await createAdminAthletePassportHandlers(mocks).PUT(
      new Request("http://localhost/api/admin/athletes/athlete-session/passport", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedVersion: null, data: passport.data }),
      }),
      adminContext,
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code, error: message });
    expect(mocks.savePassport).not.toHaveBeenCalled();
  });

  it("resolves athlete ownership only from the active server session", async () => {
    const requireEligibleAthlete = vi.fn().mockResolvedValue(eligible);
    const getPassport = vi.fn().mockResolvedValue(passport);
    const getBasketballStats = vi.fn().mockResolvedValue([]);
    const handlers = createAthletePassportHandlers({
      getAccess: vi.fn().mockResolvedValue({
        role: "athlete",
        status: "active",
        workspaceId: "workspace-session",
        athleteId: "athlete-session",
      }),
      requireEligibleAthlete,
      getPassport,
      getBasketballStats,
    });

    const response = await handlers.GET(new Request(
      "http://localhost/api/athlete/passport?athleteId=another-athlete",
    ));

    expect(response.status).toBe(200);
    expect(requireEligibleAthlete).toHaveBeenCalledWith("workspace-session", "athlete-session");
    expect(getPassport).toHaveBeenCalledWith("workspace-session", "athlete-session");
    expect(getBasketballStats).toHaveBeenCalledWith("workspace-session", "athlete-session");
    expect(await response.json()).toMatchObject({
      basketballStats: [],
      projectReference: {
        objective: "Intégrer un projet compétitif.",
        longTerm: "Évoluer au niveau professionnel.",
        desiredAreas: "Projet universitaire",
        heightWeight: "178 cm / 68 kg",
        birthDate: "2008-03-13",
        nationalities: [
          { countryCode: "CH", countryName: "Suisse" },
          { countryCode: "MU", countryName: "Maurice" },
        ],
      },
    });
  });

  it("returns collected badminton tournaments only for the athlete Passport in session", async () => {
    const badmintonPassport: AthletePassportRecord = {
      ...passport,
      data: {
        ...passport.data,
        sport: "Badminton",
        clubTeam: "BC Yverdon-les-Bains",
        positionDiscipline: "-",
      },
    };
    const badmintonTournaments = [{
      id: "tournament-1",
      title: "Tournoi officiel",
      eventDateFrom: "2026-12-05",
      eventDateTo: "2026-12-05",
      sourceName: "Swiss Badminton / Tournamentsoftware",
      sourceUrl: "https://sb.tournamentsoftware.com/player-profile/official",
      coverage: "collected_matches" as const,
      coverageNote: "Matchs collectés uniquement ; le parcours complet du tournoi n’est pas attesté.",
      unstructuredResultCount: 0,
      disciplines: [],
    }];
    const getBadmintonTournaments = vi.fn().mockResolvedValue(badmintonTournaments);
    const badmintonData = { rankings: [], interclubs: [], documentedHonours: [] };
    const getBadmintonData = vi.fn().mockResolvedValue(badmintonData);
    const handlers = createAthletePassportHandlers({
      getAccess: vi.fn().mockResolvedValue({
        role: "athlete",
        status: "active",
        workspaceId: "workspace-session",
        athleteId: "athlete-session",
      }),
      requireEligibleAthlete: vi.fn().mockResolvedValue(eligible),
      getPassport: vi.fn().mockResolvedValue(badmintonPassport),
      getBasketballStats: vi.fn(),
      getBadmintonTournaments,
      getBadmintonData,
    });

    const response = await handlers.GET(new Request("http://localhost/api/athlete/passport"));

    expect(response.status).toBe(200);
    expect(getBadmintonTournaments).toHaveBeenCalledWith(
      "workspace-session",
      "athlete-session",
    );
    expect(getBadmintonData).toHaveBeenCalledWith(
      "workspace-session",
      "athlete-session",
    );
    expect(await response.json()).toMatchObject({ badmintonTournaments, badmintonData });
  });

  it("refuses partner access before reading any Passport", async () => {
    const getPassport = vi.fn();
    const response = await createAthletePassportHandlers({
      getAccess: vi.fn().mockResolvedValue({
        role: "partner_expert",
        status: "active",
        workspaceId: "workspace-session",
        athleteId: null,
      }),
      requireEligibleAthlete: vi.fn(),
      getPassport,
      getBasketballStats: vi.fn(),
    }).GET(new Request("http://localhost/api/athlete/passport"));

    expect(response.status).toBe(403);
    expect(getPassport).not.toHaveBeenCalled();
  });

  it("allows only athletes through the proxy for the private self route", () => {
    expect(isAthleteAllowedRoute("/api/athlete/passport", "GET")).toBe(true);
    expect(isAthleteAllowedRoute("/api/athlete/passport", "PUT")).toBe(false);
    expect(isPartnerAllowedApi("/api/athlete/passport", "GET")).toBe(false);
  });

  it("keeps Passport storage out of public and partner athlete routes", () => {
    const publicSource = readFileSync("lib/public-athletes-server.ts", "utf8");
    const partnerListSource = readFileSync("app/api/partner/athletes/route.ts", "utf8");
    const partnerDetailSource = readFileSync("app/api/partner/athletes/[athleteId]/route.ts", "utf8");

    for (const source of [publicSource, partnerListSource, partnerDetailSource]) {
      expect(source).not.toContain("athlete_passports");
      expect(source).not.toContain("AthletePassport");
      expect(source).not.toContain("athlete-passports");
    }
  });
});
