import { requireEligiblePassportAthlete } from "@/lib/athlete-passports/access";
import { isAssociationFootballSport } from "@/lib/athlete-passports/football";
import {
  AthletePassportFootballHistoryRepository,
  isFootballHistorySchemaMissingError,
  type SaveFootballImportResult,
} from "@/lib/athlete-passports/football-history-repository";
import { buildFootballImportPreview } from "@/lib/athlete-passports/football-import";
import {
  athletePassportErrorResponse,
  athletePassportPrivateJson,
} from "@/lib/athlete-passports/http";
import { AthletePassportRepository } from "@/lib/athlete-passports/repository";
import { AthletePassportValidationError } from "@/lib/athlete-passports/validation";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import type {
  AthletePassportFootballImportPreview,
  AthletePassportRecord,
} from "@/types/athlete-passport";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ athleteId: string }>;
};

type Dependencies = {
  getAccess: (request: Request) => Promise<{
    clerkUserId?: string | null;
    role?: string | null;
    status?: string | null;
    workspaceId?: string | null;
  } | null>;
  requireEligibleAthlete: typeof requireEligiblePassportAthlete;
  getPassport: (
    workspaceId: string,
    athleteId: string,
  ) => Promise<AthletePassportRecord | null>;
  buildPreview: (payload: unknown) => AthletePassportFootballImportPreview;
  saveImport: (input: {
    workspaceId: string;
    athleteId: string;
    actorClerkUserId: string;
    preview: AthletePassportFootballImportPreview;
  }) => Promise<SaveFootballImportResult>;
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
  buildPreview: buildFootballImportPreview,
  saveImport: AthletePassportFootballHistoryRepository.saveConfirmedImport,
};

const authorize = async (request: Request, dependencies: Dependencies) => {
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

const errorResponse = (error: unknown): Response => {
  if (isFootballHistorySchemaMissingError(error)) {
    return athletePassportPrivateJson({
      ok: false,
      code: "ATHLETE_PASSPORT_FOOTBALL_SCHEMA_MISSING",
      error: "La migration additive football doit être appliquée avant la confirmation.",
    }, 503);
  }
  return athletePassportErrorResponse(error);
};

export const createFootballImportHandlers = (
  dependencies: Dependencies = defaultDependencies,
) => ({
  async POST(request: Request, context: RouteContext) {
    try {
      const access = await authorize(request, dependencies);
      if (access instanceof Response) return access;
      const athleteId = (await context.params).athleteId.trim();
      if (!athleteId) throw new SyntaxError("L’athleteId permanent est obligatoire.");
      const eligible = await dependencies.requireEligibleAthlete(
        access.workspaceId,
        athleteId,
      );
      if (!isAssociationFootballSport(eligible.athlete.sport)) {
        throw new AthletePassportValidationError(
          "L’import est réservé au football association, hors futsal et football américain.",
        );
      }
      const passport = await dependencies.getPassport(
        access.workspaceId,
        eligible.athleteId,
      );
      if (!passport || !isAssociationFootballSport(passport.data.sport)) {
        throw new AthletePassportValidationError(
          "Créez d’abord le brouillon privé du Player Passport football.",
        );
      }
      const body = await request.json() as Record<string, unknown>;
      if (body.action !== "preview" && body.action !== "confirm") {
        throw new AthletePassportValidationError("Action d’import football invalide.");
      }
      const preview = dependencies.buildPreview(body.payload);
      if (body.action === "preview") {
        return athletePassportPrivateJson({ ok: true, preview });
      }
      if (
        typeof body.confirmedFingerprint !== "string"
        || body.confirmedFingerprint !== preview.fingerprint
      ) {
        throw new AthletePassportValidationError(
          "Le lot a changé depuis sa prévisualisation. Prévisualisez-le à nouveau.",
        );
      }
      const result = await dependencies.saveImport({
        workspaceId: access.workspaceId,
        athleteId: eligible.athleteId,
        actorClerkUserId: access.clerkUserId,
        preview,
      });
      return athletePassportPrivateJson({ ok: true, preview, result, saved: true });
    } catch (error) {
      return errorResponse(error);
    }
  },
});

const handlers = createFootballImportHandlers();
export const POST = handlers.POST;
