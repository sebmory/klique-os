import { NextResponse } from "next/server";
import {
  assignPermanentAthleteIdInGoogleSheets,
  inspectPermanentAthleteIdAssignment,
  PermanentAthleteIdAssignmentError,
  type PermanentAthleteIdAssignmentPlan,
} from "@/lib/google-sheets";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type AdminAccess = {
  clerkUserId?: string | null;
  role?: string | null;
  status?: string | null;
  workspaceId?: string | null;
};

type Dependencies = {
  getAccess: (request: Request) => Promise<AdminAccess | null>;
  inspectAssignment: (
    athleteName: string,
    athleteId: string,
  ) => Promise<PermanentAthleteIdAssignmentPlan>;
  assignAthleteId: typeof assignPermanentAthleteIdInGoogleSheets;
};

const defaultDependencies: Dependencies = {
  async getAccess(request) {
    const profile = await getCurrentUserAccessProfile(request);
    return profile?.userAccess
      ? {
        clerkUserId: profile.clerkUser.id,
        role: profile.userAccess.role,
        status: profile.userAccess.status,
        workspaceId: profile.userAccess.workspaceId,
      }
      : null;
  },
  inspectAssignment: inspectPermanentAthleteIdAssignment,
  assignAthleteId: assignPermanentAthleteIdInGoogleSheets,
};

const json = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

export const createPermanentAthleteIdHandler = (
  dependencies: Dependencies = defaultDependencies,
) => async (request: Request) => {
  try {
    const access = await dependencies.getAccess(request);
    if (!access?.clerkUserId) return json({ ok: false, error: "Authentification requise." }, 401);
    if (access.role !== "admin" || access.status !== "active" || !access.workspaceId) {
      return json({ ok: false, error: "Accès refusé." }, 403);
    }
    const body = await request.json() as Record<string, unknown>;
    const action = String(body.action ?? "").trim();
    const athleteName = String(body.athleteName ?? "").trim();
    const athleteId = String(body.athleteId ?? "").trim();
    if (action !== "preview" && action !== "assign") {
      return json({ ok: false, error: "L’action doit être preview ou assign." }, 400);
    }
    const result = action === "preview"
      ? await dependencies.inspectAssignment(athleteName, athleteId)
      : await dependencies.assignAthleteId(athleteName, athleteId);
    return json({ ok: true, result });
  } catch (error) {
    if (error instanceof PermanentAthleteIdAssignmentError) {
      return json({ ok: false, code: error.code, error: error.message }, 409);
    }
    if (error instanceof SyntaxError) {
      return json({ ok: false, error: "Le corps JSON est invalide." }, 400);
    }
    return json({
      ok: false,
      error: error instanceof Error ? error.message : "Impossible de gérer l’athleteId permanent.",
    }, 500);
  }
};

export const POST = createPermanentAthleteIdHandler();
