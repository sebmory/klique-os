import { requireEligiblePassportAthlete } from "@/lib/athlete-passports/access";
import {
  athletePassportErrorResponse,
  athletePassportPrivateJson,
} from "@/lib/athlete-passports/http";
import {
  AthletePassportRepository,
  toAthletePassportPrivateDto,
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
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import type {
  AthletePassportBasketballStats,
  AthletePassportBadmintonData,
  AthletePassportBadmintonTournament,
  AthletePassportFootballData,
  AthletePassportRecord,
} from "@/types/athlete-passport";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type AthleteAccess = {
  role?: string | null;
  status?: string | null;
  workspaceId?: string | null;
  athleteId?: string | null;
};

type HandlerDependencies = {
  getAccess: (request: Request) => Promise<AthleteAccess | null>;
  requireEligibleAthlete: typeof requireEligiblePassportAthlete;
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
};

const defaultDependencies: HandlerDependencies = {
  async getAccess(request) {
    const profile = await getCurrentUserAccessProfile(request);
    return profile?.userAccess ?? null;
  },
  requireEligibleAthlete: requireEligiblePassportAthlete,
  getPassport: AthletePassportRepository.get,
  getBasketballStats: AthletePassportBasketballStatsRepository.list,
  getBadmintonTournaments: loadAthletePassportBadmintonTournaments,
  getBadmintonData: loadAthletePassportBadmintonData,
  getFootballData: loadAthletePassportFootballData,
};

const isBasketballPassport = (passport: AthletePassportRecord | null): boolean =>
  Boolean(passport && /\bbasket(?:ball)?\b/i.test(passport.data.sport));

const isBadmintonPassport = (passport: AthletePassportRecord | null): boolean =>
  Boolean(passport && /\bbadminton\b/i.test(passport.data.sport));

const isFootballPassport = (passport: AthletePassportRecord | null): boolean =>
  Boolean(passport && isAssociationFootballSport(passport.data.sport));

export const createAthletePassportHandlers = (
  dependencies: HandlerDependencies = defaultDependencies,
) => ({
  async GET(request: Request) {
    try {
      const access = await dependencies.getAccess(request);
      if (!access) {
        return athletePassportPrivateJson({ ok: false, error: "Authentification requise." }, 401);
      }
      const workspaceId = access.workspaceId?.trim() ?? "";
      const athleteId = access.athleteId?.trim() ?? "";
      if (access.role !== "athlete" || access.status !== "active" || !workspaceId || !athleteId) {
        return athletePassportPrivateJson({ ok: false, error: "Accès refusé." }, 403);
      }

      const eligible = await dependencies.requireEligibleAthlete(workspaceId, athleteId);
      const passport = await dependencies.getPassport(workspaceId, eligible.athleteId);
      const basketballStats = isBasketballPassport(passport)
        ? await dependencies.getBasketballStats(workspaceId, eligible.athleteId)
        : [];
      const [badmintonTournaments, badmintonData] = isBadmintonPassport(passport)
        ? await Promise.all([
            (dependencies.getBadmintonTournaments
              ?? defaultDependencies.getBadmintonTournaments!)(workspaceId, eligible.athleteId),
            (dependencies.getBadmintonData
              ?? defaultDependencies.getBadmintonData!)(workspaceId, eligible.athleteId),
          ])
        : [[], { rankings: [], interclubs: [], documentedHonours: [] }];
      const footballData = isFootballPassport(passport)
        ? await (dependencies.getFootballData
          ?? defaultDependencies.getFootballData!)(workspaceId, eligible.athleteId)
        : null;
      return athletePassportPrivateJson({
        ok: true,
        passport: passport ? toAthletePassportPrivateDto(passport) : null,
        basketballStats,
        badmintonTournaments,
        badmintonData,
        footballData,
        projectReference: {
          objective: String(eligible.athlete.objective ?? "").trim(),
          longTerm: String(eligible.athlete.longTerm ?? "").trim(),
          desiredAreas: String(eligible.athlete.desiredAreas ?? "").trim(),
          heightWeight: String(eligible.athlete.heightWeight ?? "").trim(),
          birthDate: String(eligible.athlete.birthDate ?? "").trim(),
          nationalities: parseConfirmedNationalities(eligible.athlete.nationality),
        },
      });
    } catch (error) {
      return athletePassportErrorResponse(error);
    }
  },
});

const handlers = createAthletePassportHandlers();
export const GET = handlers.GET;
