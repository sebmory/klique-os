import {
  requireEligiblePassportAthlete,
  type EligiblePassportAthlete,
} from "@/lib/athlete-passports/access";
import {
  listAthleteDistinctions,
  type AthleteDistinctionRecord,
} from "@/lib/athlete-distinctions/service";
import {
  athletePassportErrorResponse,
  athletePassportPrivateJson,
} from "@/lib/athlete-passports/http";
import {
  AthletePassportRepository,
  toAthletePassportPrivateDto,
  type SaveAthletePassportResult,
} from "@/lib/athlete-passports/repository";
import { AthletePassportBasketballStatsRepository } from "@/lib/athlete-passports/basketball-stats";
import {
  loadAthletePassportBadmintonData,
  loadAthletePassportBadmintonTournaments,
} from "@/lib/athlete-passports/badminton";
import {
  isAssociationFootballSport,
  loadAthletePassportFootballData,
} from "@/lib/athlete-passports/football";
import { parseConfirmedNationalities } from "@/lib/athlete-passports/nationalities";
import { AthletePassportVisualsRepository } from "@/lib/athlete-passports/visuals";
import {
  AthletePassportValidationError,
  validateAthletePassportData,
  validateExpectedPassportVersion,
} from "@/lib/athlete-passports/validation";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import type {
  AthletePassportBasketballStats,
  AthletePassportBadmintonData,
  AthletePassportBadmintonTournament,
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportExistingDistinction,
  AthletePassportFootballData,
  AthletePassportRecord,
  AthletePassportVisualOption,
} from "@/types/athlete-passport";
import type { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type AdminAccess = {
  clerkUserId?: string | null;
  role?: string | null;
  status?: string | null;
  workspaceId?: string | null;
};

type RouteContext = {
  params: Promise<{ athleteId: string }>;
};

type HandlerDependencies = {
  getAccess: (request: Request) => Promise<AdminAccess | null>;
  requireEligibleAthlete: (workspaceId: string, athleteId: string) => Promise<EligiblePassportAthlete>;
  getPassport: (workspaceId: string, athleteId: string) => Promise<AthletePassportRecord | null>;
  getBasketballStats: (
    workspaceId: string,
    athleteId: string,
  ) => Promise<AthletePassportBasketballStats[]>;
  getBadmintonTournaments?: (
    workspaceId: string,
    athleteId: string,
  ) => Promise<AthletePassportBadmintonTournament[]>;
  getBadmintonData?: (
    workspaceId: string,
    athleteId: string,
  ) => Promise<AthletePassportBadmintonData>;
  getFootballData?: (
    workspaceId: string,
    athleteId: string,
  ) => Promise<AthletePassportFootballData>;
  getExistingDistinctions: (
    athleteId: string,
    workspaceId: string,
  ) => Promise<AthleteDistinctionRecord[]>;
  getAvailableVisuals: (
    workspaceId: string,
    athleteId: string,
    eligible: EligiblePassportAthlete,
  ) => Promise<AthletePassportVisualOption[]>;
  savePassport: (input: {
    workspaceId: string;
    athleteId: string;
    actorClerkUserId: string;
    expectedVersion: number | null;
    data: AthletePassportData;
  }) => Promise<SaveAthletePassportResult>;
};

const defaultDependencies: HandlerDependencies = {
  async getAccess(request) {
    const profile = await getCurrentUserAccessProfile(request);
    if (!profile) return null;
    return {
      clerkUserId: profile.clerkUser.id,
      role: profile.userAccess?.role,
      status: profile.userAccess?.status,
      workspaceId: profile.userAccess?.workspaceId,
    };
  },
  requireEligibleAthlete: requireEligiblePassportAthlete,
  getPassport: AthletePassportRepository.get,
  getBasketballStats: AthletePassportBasketballStatsRepository.list,
  getBadmintonTournaments: loadAthletePassportBadmintonTournaments,
  getBadmintonData: loadAthletePassportBadmintonData,
  getFootballData: loadAthletePassportFootballData,
  getExistingDistinctions: listAthleteDistinctions,
  getAvailableVisuals: (workspaceId, athleteId, eligible) =>
    AthletePassportVisualsRepository.list(workspaceId, athleteId, {
      profilePortraitUrl: eligible.athlete.profilePortraitUrl,
      kliqueArrivalVisualUrl: eligible.athlete.kliqueArrivalVisualUrl,
    }),
  savePassport: AthletePassportRepository.save,
};

type AdminAuthorization =
  | { allowed: false; response: NextResponse }
  | { allowed: true; access: { clerkUserId: string; workspaceId: string } };

const authorizeAdmin = async (
  request: Request,
  dependencies: HandlerDependencies,
): Promise<AdminAuthorization> => {
  const access = await dependencies.getAccess(request);
  const clerkUserId = access?.clerkUserId?.trim() ?? "";
  if (!clerkUserId) {
    return {
      allowed: false,
      response: athletePassportPrivateJson({ ok: false, error: "Authentification requise." }, 401),
    };
  }
  const workspaceId = access?.workspaceId?.trim() ?? "";
  if (access?.role !== "admin" || access.status !== "active" || !workspaceId) {
    return {
      allowed: false,
      response: athletePassportPrivateJson({ ok: false, error: "Accès refusé." }, 403),
    };
  }
  return { allowed: true, access: { clerkUserId, workspaceId } };
};

const readAthleteId = async (context: RouteContext): Promise<string> => {
  const { athleteId } = await context.params;
  const value = athleteId.trim();
  if (!value) throw new SyntaxError("L’athleteId permanent est obligatoire.");
  return value;
};

const buildPrefill = (eligible: EligiblePassportAthlete): AthletePassportData => ({
  athleteName: eligible.athlete.name.trim(),
  sport: eligible.athlete.sport.trim(),
  clubTeam: eligible.athlete.club.trim(),
  positionDiscipline: eligible.athlete.position.trim(),
  shortPresentation: "",
  portraitUrl: eligible.athlete.profilePortraitUrl?.trim() || null,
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
});

const buildCrmProjectReference = (
  eligible: EligiblePassportAthlete,
): AthletePassportCrmProjectReference => ({
  objective: String(eligible.athlete.objective ?? "").trim(),
  longTerm: String(eligible.athlete.longTerm ?? "").trim(),
  desiredAreas: String(eligible.athlete.desiredAreas ?? "").trim(),
  heightWeight: String(eligible.athlete.heightWeight ?? "").trim(),
  birthDate: String(eligible.athlete.birthDate ?? "").trim(),
  nationalities: parseConfirmedNationalities(eligible.athlete.nationality),
});

const toExistingDistinction = (
  distinction: AthleteDistinctionRecord,
): AthletePassportExistingDistinction => ({
  id: distinction.id,
  type: distinction.type,
  awardMonth: distinction.awardMonth,
  awardYear: distinction.awardYear,
  description: distinction.description,
});

const isBasketballPassport = (data: AthletePassportData): boolean =>
  /\bbasket(?:ball)?\b/i.test(data.sport.normalize("NFKD").replace(/\p{Diacritic}/gu, ""));

const isBadmintonPassport = (data: AthletePassportData): boolean =>
  /\bbadminton\b/i.test(data.sport.normalize("NFKD").replace(/\p{Diacritic}/gu, ""));

const isFootballPassport = (data: AthletePassportData): boolean =>
  isAssociationFootballSport(data.sport);

export const createAdminAthletePassportHandlers = (
  dependencies: HandlerDependencies = defaultDependencies,
) => ({
  async GET(request: Request, context: RouteContext) {
    try {
      const authorization = await authorizeAdmin(request, dependencies);
      if (!authorization.allowed) return authorization.response;
      const athleteId = await readAthleteId(context);
      const eligible = await dependencies.requireEligibleAthlete(
        authorization.access.workspaceId,
        athleteId,
      );
      const [passport, existingDistinctions, availableVisuals] = await Promise.all([
        dependencies.getPassport(
          authorization.access.workspaceId,
          eligible.athleteId,
        ),
        dependencies.getExistingDistinctions(
          eligible.athleteId,
          authorization.access.workspaceId,
        ),
        dependencies.getAvailableVisuals(
          authorization.access.workspaceId,
          eligible.athleteId,
          eligible,
        ),
      ]);
      const prefill = buildPrefill(eligible);
      const displayedData = passport?.data ?? prefill;
      const basketballStats = passport && isBasketballPassport(passport.data)
        ? await dependencies.getBasketballStats(
            authorization.access.workspaceId,
            eligible.athleteId,
          )
        : [];
      const [badmintonTournaments, badmintonData] = isBadmintonPassport(displayedData)
        ? await Promise.all([
            (dependencies.getBadmintonTournaments
              ?? defaultDependencies.getBadmintonTournaments!)(
              authorization.access.workspaceId,
              eligible.athleteId,
            ),
            (dependencies.getBadmintonData ?? defaultDependencies.getBadmintonData!)(
              authorization.access.workspaceId,
              eligible.athleteId,
            ),
          ])
        : [[], { rankings: [], interclubs: [], documentedHonours: [] }];
      const footballData = isFootballPassport(displayedData)
        ? await (dependencies.getFootballData ?? defaultDependencies.getFootballData!)(
            authorization.access.workspaceId,
            eligible.athleteId,
          )
        : null;
      return athletePassportPrivateJson({
        ok: true,
        passport: passport ? toAthletePassportPrivateDto(passport) : null,
        prefill,
        basketballStats,
        badmintonTournaments,
        badmintonData,
        footballData,
        existingDistinctions: existingDistinctions.map(toExistingDistinction),
        existingPalmares: eligible.athlete.palmares.trim(),
        availableVisuals,
        projectReference: buildCrmProjectReference(eligible),
      });
    } catch (error) {
      return athletePassportErrorResponse(error);
    }
  },

  async PUT(request: Request, context: RouteContext) {
    try {
      const authorization = await authorizeAdmin(request, dependencies);
      if (!authorization.allowed) return authorization.response;
      const athleteId = await readAthleteId(context);
      const eligible = await dependencies.requireEligibleAthlete(
        authorization.access.workspaceId,
        athleteId,
      );
      const body = await request.json() as Record<string, unknown>;
      const submittedData = validateAthletePassportData(body.data);
      const sourceDistinctionIds = submittedData.honours.flatMap((honour) =>
        honour.sourceDistinctionId ? [honour.sourceDistinctionId] : []);
      if (sourceDistinctionIds.length > 0) {
        const existingDistinctions = await dependencies.getExistingDistinctions(
          eligible.athleteId,
          authorization.access.workspaceId,
        );
        const allowedIds = new Set(existingDistinctions.map((distinction) => distinction.id));
        if (sourceDistinctionIds.some((id) => !allowedIds.has(id))) {
          throw new AthletePassportValidationError(
            "Une distinction réutilisée n’appartient pas à cet athlète dans ce workspace.",
          );
        }
      }
      let gallery = submittedData.gallery;
      if (gallery.length > 0) {
        const availableVisuals = await dependencies.getAvailableVisuals(
          authorization.access.workspaceId,
          eligible.athleteId,
          eligible,
        );
        const visualsById = new Map(availableVisuals.map((visual) => [visual.id, visual]));
        gallery = gallery.map((item) => {
          const visual = visualsById.get(item.visualId);
          if (!visual) {
            throw new AthletePassportValidationError(
              "Une photo sélectionnée n’appartient pas à cet athlète dans ce workspace.",
            );
          }
          return { ...item, url: visual.url };
        });
      }
      const data: AthletePassportData = {
        ...submittedData,
        portraitUrl: eligible.athlete.profilePortraitUrl?.trim() || null,
        gallery,
      };
      const result = await dependencies.savePassport({
        workspaceId: authorization.access.workspaceId,
        athleteId: eligible.athleteId,
        actorClerkUserId: authorization.access.clerkUserId,
        expectedVersion: validateExpectedPassportVersion(body.expectedVersion),
        data,
      });
      if (result.status === "version_conflict") {
        return athletePassportPrivateJson({
          ok: false,
          code: "ATHLETE_PASSPORT_VERSION_CONFLICT",
          error: "Une version plus récente du Player Passport existe. Rechargez la fiche avant de sauvegarder.",
          currentVersion: result.currentVersion,
        }, 409);
      }
      const basketballStats = isBasketballPassport(result.passport.data)
        ? await dependencies.getBasketballStats(
            authorization.access.workspaceId,
            eligible.athleteId,
          )
        : [];
      const [badmintonTournaments, badmintonData] = isBadmintonPassport(result.passport.data)
        ? await Promise.all([
            (dependencies.getBadmintonTournaments
              ?? defaultDependencies.getBadmintonTournaments!)(
              authorization.access.workspaceId,
              eligible.athleteId,
            ),
            (dependencies.getBadmintonData ?? defaultDependencies.getBadmintonData!)(
              authorization.access.workspaceId,
              eligible.athleteId,
            ),
          ])
        : [[], { rankings: [], interclubs: [], documentedHonours: [] }];
      const footballData = isFootballPassport(result.passport.data)
        ? await (dependencies.getFootballData ?? defaultDependencies.getFootballData!)(
            authorization.access.workspaceId,
            eligible.athleteId,
          )
        : null;
      return athletePassportPrivateJson({
        ok: true,
        passport: toAthletePassportPrivateDto(result.passport),
        basketballStats,
        badmintonTournaments,
        badmintonData,
        footballData,
      }, result.status === "created" ? 201 : 200);
    } catch (error) {
      return athletePassportErrorResponse(error);
    }
  },
});

const handlers = createAdminAthletePassportHandlers();
export const GET = handlers.GET;
export const PUT = handlers.PUT;
