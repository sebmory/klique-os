import { requireEligiblePassportAthlete } from "@/lib/athlete-passports/access";
import {
  AthletePassportBasketballHistoryRepository,
  isBasketballHistorySchemaMissingError,
} from "@/lib/athlete-passports/basketball-history-repository";
import {
  collectSwissBasketballHistoricalPreview,
  SwissBasketballHistoryError,
} from "@/lib/athlete-passports/swiss-basketball-history";
import {
  athletePassportErrorResponse,
  athletePassportPrivateJson,
} from "@/lib/athlete-passports/http";
import { AthletePassportRepository } from "@/lib/athlete-passports/repository";
import { AthletePassportValidationError } from "@/lib/athlete-passports/validation";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { PostgresSportsWatchRepository } from "@/lib/sports-watch/repository";
import type {
  AthletePassportBasketballHistoricalPreview,
  AthletePassportBasketballOfficialBinding,
  AthletePassportRecord,
} from "@/types/athlete-passport";
import type { SwissBasketballBinding } from "@/types/sports-watch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type RouteContext = {
  params: Promise<{ athleteId: string }>;
};

type AdminAccess = {
  clerkUserId: string;
  workspaceId: string;
};

type Dependencies = {
  getAccess: (request: Request) => Promise<{
    clerkUserId?: string | null;
    role?: string | null;
    status?: string | null;
    workspaceId?: string | null;
  } | null>;
  requireEligibleAthlete: typeof requireEligiblePassportAthlete;
  getPassport: (workspaceId: string, athleteId: string) => Promise<AthletePassportRecord | null>;
  getConfirmedBindings: (
    workspaceId: string,
    athleteId: string,
  ) => Promise<SwissBasketballBinding[]>;
  collectPreview: (officialPersonId: string) => Promise<AthletePassportBasketballHistoricalPreview>;
  saveImport: typeof AthletePassportBasketballHistoryRepository.saveConfirmedImport;
};

const defaultDependencies: Dependencies = {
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
  getConfirmedBindings: PostgresSportsWatchRepository.getActiveSwissBasketballBindings,
  collectPreview: collectSwissBasketballHistoricalPreview,
  saveImport: AthletePassportBasketballHistoryRepository.saveConfirmedImport,
};

const authorize = async (
  request: Request,
  dependencies: Dependencies,
): Promise<AdminAccess | Response> => {
  const access = await dependencies.getAccess(request);
  const clerkUserId = access?.clerkUserId?.trim() ?? "";
  const workspaceId = access?.workspaceId?.trim() ?? "";
  if (!clerkUserId) {
    return athletePassportPrivateJson({ ok: false, error: "Authentification requise." }, 401);
  }
  if (access?.role !== "admin" || access.status !== "active" || !workspaceId) {
    return athletePassportPrivateJson({ ok: false, error: "Accès refusé." }, 403);
  }
  return { clerkUserId, workspaceId };
};

const athleteIdFrom = async (context: RouteContext): Promise<string> => {
  const value = (await context.params).athleteId.trim();
  if (!value) throw new SyntaxError("L’athleteId permanent est obligatoire.");
  return value;
};

const requireBasketballPassport = async (
  dependencies: Dependencies,
  workspaceId: string,
  athleteId: string,
): Promise<void> => {
  const passport = await dependencies.getPassport(workspaceId, athleteId);
  if (!passport || !/\bbasket(?:ball)?\b/i.test(passport.data.sport)) {
    throw new AthletePassportValidationError(
      "Créez d’abord le brouillon privé du Player Passport basket.",
    );
  }
};

const requireConfirmedBinding = async (
  dependencies: Dependencies,
  workspaceId: string,
  athleteId: string,
  officialPersonId?: string,
): Promise<AthletePassportBasketballOfficialBinding> => {
  const bindings = await dependencies.getConfirmedBindings(workspaceId, athleteId);
  if (bindings.length === 0) {
    throw new AthletePassportValidationError(
      "Aucun rattachement Swiss Basketball actif et confirmé n’existe pour cet athlète.",
    );
  }
  const personIds = new Set(bindings.map((binding) => binding.officialIdentity.playerId));
  if (personIds.size !== 1) {
    throw new AthletePassportValidationError(
      "Les rattachements Swiss Basketball actifs utilisent plusieurs identifiants joueur.",
    );
  }
  const binding = bindings[0];
  if (
    officialPersonId !== undefined
    && binding.officialIdentity.playerId !== officialPersonId
  ) {
    throw new AthletePassportValidationError(
      "L’identifiant saisi ne correspond pas au rattachement officiel confirmé de cet athlète.",
    );
  }
  return {
    officialPersonId: binding.officialIdentity.playerId,
    officialName: binding.officialIdentity.playerName,
    confirmedAt: binding.confirmedAt,
  };
};

const errorResponse = (error: unknown): Response => {
  if (error instanceof SwissBasketballHistoryError) {
    return athletePassportPrivateJson({
      ok: false,
      code: "SWISS_BASKETBALL_HISTORY_SOURCE_ERROR",
      error: error.message,
    }, 502);
  }
  if (isBasketballHistorySchemaMissingError(error)) {
    return athletePassportPrivateJson({
      ok: false,
      code: "ATHLETE_PASSPORT_BASKETBALL_HISTORY_SCHEMA_MISSING",
      error: "La migration de l’historique basket doit être appliquée avant l’enregistrement.",
    }, 503);
  }
  return athletePassportErrorResponse(error);
};

export const createBasketballHistoricalImportHandlers = (
  dependencies: Dependencies = defaultDependencies,
) => ({
  async GET(request: Request, context: RouteContext) {
    try {
      const access = await authorize(request, dependencies);
      if (access instanceof Response) return access;
      const athleteId = await athleteIdFrom(context);
      const eligible = await dependencies.requireEligibleAthlete(access.workspaceId, athleteId);
      await requireBasketballPassport(dependencies, access.workspaceId, eligible.athleteId);
      const binding = await requireConfirmedBinding(
        dependencies,
        access.workspaceId,
        eligible.athleteId,
      );
      return athletePassportPrivateJson({ ok: true, binding });
    } catch (error) {
      return errorResponse(error);
    }
  },

  async POST(request: Request, context: RouteContext) {
    try {
      const access = await authorize(request, dependencies);
      if (access instanceof Response) return access;
      const athleteId = await athleteIdFrom(context);
      const eligible = await dependencies.requireEligibleAthlete(access.workspaceId, athleteId);
      await requireBasketballPassport(dependencies, access.workspaceId, eligible.athleteId);
      const body = await request.json() as Record<string, unknown>;
      const action = body.action;
      if (action !== "preview" && action !== "save") {
        throw new AthletePassportValidationError("Action d’import historique invalide.");
      }
      const officialPersonId = typeof body.officialPersonId === "string"
        ? body.officialPersonId.trim()
        : "";
      if (!/^\d+$/.test(officialPersonId)) {
        throw new AthletePassportValidationError(
          "L’identifiant personne Swiss Basketball est obligatoire.",
        );
      }
      const confirmedBinding = await requireConfirmedBinding(
        dependencies,
        access.workspaceId,
        eligible.athleteId,
        officialPersonId,
      );
      const preview = await dependencies.collectPreview(officialPersonId);
      if (action === "preview") {
        return athletePassportPrivateJson({ ok: true, preview });
      }
      if (
        body.confirmedOfficialPersonId !== preview.officialPersonId
        || body.confirmedOfficialName !== preview.officialName
        || confirmedBinding.officialPersonId !== preview.officialPersonId
      ) {
        throw new AthletePassportValidationError(
          "La prévisualisation ne correspond plus au rattachement officiel confirmé.",
        );
      }
      await dependencies.saveImport({
        workspaceId: access.workspaceId,
        athleteId: eligible.athleteId,
        actorClerkUserId: access.clerkUserId,
        preview,
        confirmedBinding,
      });
      return athletePassportPrivateJson({ ok: true, preview, saved: true });
    } catch (error) {
      return errorResponse(error);
    }
  },
});

const handlers = createBasketballHistoricalImportHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
