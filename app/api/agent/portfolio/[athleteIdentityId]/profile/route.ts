import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { updateExternalAthleteProfile } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ athleteIdentityId: string }> },
) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const { athleteIdentityId } = await params;
    const body = await request.json() as Record<string, unknown>;
    const version = await updateExternalAthleteProfile(context, clerkUserId, athleteIdentityId, {
      clubTeam: String(body.clubTeam ?? ""),
      positionDiscipline: String(body.positionDiscipline ?? ""),
      availability: String(body.availability ?? ""),
      shortPresentation: String(body.shortPresentation ?? ""),
      sourceLabel: String(body.sourceLabel ?? "Mise à jour agence"),
    });
    return NextResponse.json({ ok: true, version });
  } catch (error) {
    const message = error instanceof Error ? error.message : "External profile update failed";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "External athlete not found" ? 404 : message === "Fixtures are read-only" ? 409 : agentErrorStatus(error) },
    );
  }
}
