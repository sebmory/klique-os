import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { updateAgentAgencyForAdmin } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ agencyId: string }> },
) {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile) return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  if (profile.userAccess?.role !== "admin" || profile.userAccess.status !== "active") {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  try {
    const { agencyId } = await params;
    const body = await request.json() as Record<string, unknown>;
    const status = String(body.status);
    if (!["draft", "active", "suspended"].includes(status)) {
      return NextResponse.json({ ok: false, message: "Invalid agency status" }, { status: 400 });
    }
    const agency = await updateAgentAgencyForAdmin(profile.userAccess.workspaceId, agencyId, {
      status: status as "draft" | "active" | "suspended",
      athleteQuota: typeof body.athleteQuota === "number" ? body.athleteQuota : null,
      externalAthleteQuota: typeof body.externalAthleteQuota === "number" ? body.externalAthleteQuota : null,
    });
    return NextResponse.json({ ok: true, agency });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agency update failed";
    const status = message === "Agency not found" ? 404
      : message === "Agency activation requires an active owner" ? 409
        : 500;
    return NextResponse.json({ ok: false, message }, { status });
  }
}
