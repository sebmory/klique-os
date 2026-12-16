import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { reconcileAgentAthleteIdentities } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (profile.userAccess?.role !== "admin" || profile.userAccess.status !== "active") {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  try {
    const body = await request.json() as Record<string, unknown>;
    const reconciliation = await reconcileAgentAthleteIdentities(
      profile.userAccess.workspaceId,
      profile.clerkUser.id,
      {
        sourceIdentityId: String(body.sourceIdentityId ?? ""),
        targetIdentityId: String(body.targetIdentityId ?? ""),
        reason: String(body.reason ?? ""),
      },
    );
    return NextResponse.json({ ok: true, reconciliation });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Identity reconciliation failed.";
    const status = message === "Invalid identity reconciliation" ? 400
      : message === "Identity reconciliation conflict" ? 409
        : 500;
    return NextResponse.json({ ok: false, message }, { status });
  }
}
