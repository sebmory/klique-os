import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { verifyAgentMandateGuardian } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ mandateId: string }> },
) {
  const profile = await getCurrentUserAccessProfile(request);
  if (profile?.userAccess?.role !== "admin" || profile.userAccess.status !== "active") {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  try {
    const { mandateId } = await params;
    const body = await request.json() as Record<string, unknown>;
    await verifyAgentMandateGuardian(
      profile.userAccess.workspaceId,
      profile.clerkUser.id,
      mandateId,
      {
        representativeName: String(body.representativeName ?? ""),
        representativeEmail: String(body.representativeEmail ?? ""),
        relationshipToAthlete: String(body.relationshipToAthlete ?? ""),
        evidenceReferenceHash: String(body.evidenceReferenceHash ?? ""),
      },
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Guardian verification failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Invalid guardian verification" ? 400 : 409 },
    );
  }
}
