import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { verifyAgentMandateAgeStatus } from "@/lib/agents/repository";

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
    if (body.minorStatus !== "adult" && body.minorStatus !== "minor") {
      return NextResponse.json({ ok: false, message: "Invalid age status." }, { status: 400 });
    }
    await verifyAgentMandateAgeStatus(
      profile.userAccess.workspaceId,
      profile.clerkUser.id,
      mandateId,
      body.minorStatus,
      String(body.evidenceReferenceHash ?? ""),
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Age verification failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Invalid age verification" ? 400 : 409 },
    );
  }
}
