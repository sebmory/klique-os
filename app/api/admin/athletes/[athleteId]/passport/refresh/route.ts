import {
  AthletePassportAutomaticRefresh,
  AthletePassportRefreshConflictError,
} from "@/lib/athlete-passports/automatic-refresh";
import { athletePassportErrorResponse, athletePassportPrivateJson } from "@/lib/athlete-passports/http";
import { AthletePassportRepository } from "@/lib/athlete-passports/repository";
import { AthletePassportValidationError } from "@/lib/athlete-passports/validation";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { SportsWatchError, SportsWatchService } from "@/lib/sports-watch/service";
import type { SportsWatchCollectionSourceKey } from "@/types/sports-watch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

type RouteContext = { params: Promise<{ athleteId: string }> };

const authorize = async (request: Request) => {
  const profile = await getCurrentUserAccessProfile(request);
  const clerkUserId = profile?.clerkUser.id.trim() ?? "";
  const workspaceId = profile?.userAccess?.workspaceId?.trim() ?? "";
  if (!clerkUserId) {
    return athletePassportPrivateJson({ ok: false, error: "Authentification requise." }, 401);
  }
  if (
    profile?.userAccess?.role !== "admin"
    || profile.userAccess.status !== "active"
    || !workspaceId
  ) {
    return athletePassportPrivateJson({ ok: false, error: "Accès refusé." }, 403);
  }
  return { clerkUserId, workspaceId };
};

const sourceForSport = (sport: string): SportsWatchCollectionSourceKey => {
  const normalized = sport.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  if (/\bbadminton\b/.test(normalized)) return "swiss-badminton";
  if (/\bbasket(?:ball)?\b/.test(normalized)) return "swiss-basketball";
  throw new AthletePassportValidationError(
    "L’actualisation automatique est disponible pour les Passports basket et badminton.",
  );
};

const contextData = async (request: Request, context: RouteContext) => {
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const athleteId = (await context.params).athleteId.trim();
  if (!athleteId) throw new SyntaxError("L’athleteId permanent est obligatoire.");
  const passport = await AthletePassportRepository.get(access.workspaceId, athleteId);
  if (!passport) {
    throw new AthletePassportValidationError("Créez d’abord le brouillon privé du Player Passport.");
  }
  return {
    ...access,
    athleteId,
    sourceKey: sourceForSport(passport.data.sport),
  };
};

const errorResponse = (error: unknown): Response => {
  if (error instanceof AthletePassportRefreshConflictError) {
    return athletePassportPrivateJson({
      ok: false,
      code: "ATHLETE_PASSPORT_REFRESH_CONFLICT",
      error: error.message,
    }, 409);
  }
  if (error instanceof SportsWatchError) {
    const status = error.code === "conflict"
      ? 409
      : error.code === "source"
        ? 502
        : error.code === "not_found"
          ? 404
          : 400;
    return athletePassportPrivateJson({
      ok: false,
      code: `SPORTS_WATCH_${error.code.toUpperCase()}`,
      error: error.message,
    }, status);
  }
  const candidate = error as { code?: unknown; message?: unknown };
  if (
    candidate?.code === "42P01"
    && typeof candidate.message === "string"
    && candidate.message.includes("athlete_passport_refresh_state")
  ) {
    return athletePassportPrivateJson({
      ok: false,
      code: "ATHLETE_PASSPORT_REFRESH_SCHEMA_MISSING",
      error: "La migration d’actualisation automatique des Passports doit être appliquée.",
    }, 503);
  }
  return athletePassportErrorResponse(error);
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const data = await contextData(request, context);
    if (data instanceof Response) return data;
    const states = await AthletePassportAutomaticRefresh.listStates(
      data.workspaceId,
      data.athleteId,
    );
    return athletePassportPrivateJson({
      ok: true,
      states: states.filter((state) => state.sourceKey === data.sourceKey),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const data = await contextData(request, context);
    if (data instanceof Response) return data;
    const identity = {
      workspaceId: data.workspaceId,
      clerkUserId: data.clerkUserId,
    };
    const refreshed = await AthletePassportAutomaticRefresh.run({
      workspaceId: data.workspaceId,
      athleteId: data.athleteId,
      sourceKey: data.sourceKey,
      actorClerkUserId: data.clerkUserId,
    }, () => SportsWatchService.run(data.sourceKey, data.athleteId, identity));
    const states = await AthletePassportAutomaticRefresh.listStates(
      data.workspaceId,
      data.athleteId,
    );
    return athletePassportPrivateJson({
      ok: true,
      result: refreshed,
      states: states.filter((state) => state.sourceKey === data.sourceKey),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
