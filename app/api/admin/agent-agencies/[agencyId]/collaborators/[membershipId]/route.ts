import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { agentRoles, type AgentCollaborator } from "@/lib/agents/domain";
import { updateAgentCollaboratorForAdmin } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ agencyId: string; membershipId: string }> },
) {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile || profile.userAccess?.role !== "admin" || profile.userAccess.status !== "active") {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  try {
    const { agencyId, membershipId } = await params;
    const body = await request.json() as Record<string, unknown>;
    if (!agentRoles.includes(body.role as (typeof agentRoles)[number]) || !["active", "suspended", "revoked"].includes(String(body.status))) {
      return NextResponse.json({ ok: false, message: "Invalid collaborator update" }, { status: 400 });
    }
    const collaborator = await updateAgentCollaboratorForAdmin(
      profile.userAccess.workspaceId,
      agencyId,
      membershipId,
      {
        role: body.role as (typeof agentRoles)[number],
        status: body.status as AgentCollaborator["status"],
      },
    );
    return NextResponse.json({ ok: true, collaborator });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Collaborator update failed";
    return NextResponse.json({ ok: false, message }, { status: message === "Last active owner cannot be changed" ? 409 : 500 });
  }
}
