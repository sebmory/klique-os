import { requireEligiblePassportAthlete } from "@/lib/athlete-passports/access";
import {
  athletePassportErrorResponse,
  athletePassportPrivateJson,
} from "@/lib/athlete-passports/http";
import {
  AthletePassportRepository,
  toAthletePassportPrivateDto,
} from "@/lib/athlete-passports/repository";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import type { AthletePassportRecord } from "@/types/athlete-passport";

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
};

const defaultDependencies: HandlerDependencies = {
  async getAccess(request) {
    const profile = await getCurrentUserAccessProfile(request);
    return profile?.userAccess ?? null;
  },
  requireEligibleAthlete: requireEligiblePassportAthlete,
  getPassport: AthletePassportRepository.get,
};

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
      return athletePassportPrivateJson({
        ok: true,
        passport: passport ? toAthletePassportPrivateDto(passport) : null,
      });
    } catch (error) {
      return athletePassportErrorResponse(error);
    }
  },
});

const handlers = createAthletePassportHandlers();
export const GET = handlers.GET;
