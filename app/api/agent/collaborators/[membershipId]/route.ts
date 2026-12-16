import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { agentRoles, type AgentCollaborator } from "@/lib/agents/domain";
import { updateAgentCollaborator } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ membershipId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "members_manage");
    const { membershipId } = await params;
    const body = await request.json() as { role?: unknown; status?: unknown };
    if (
      !agentRoles.includes(body.role as (typeof agentRoles)[number])
      || !["active", "suspended", "revoked"].includes(String(body.status))
    ) {
      return NextResponse.json({ ok: false, message: "Invalid collaborator update." }, { status: 400 });
    }
    const collaborator = await updateAgentCollaborator(context, membershipId, {
      role: body.role as (typeof agentRoles)[number],
      status: body.status as AgentCollaborator["status"],
    });
    return NextResponse.json({ ok: true, collaborator });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Collaborator update failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Last active owner cannot be changed" ? 409 : message === "Fixtures are read-only" ? 409 : agentErrorStatus(error) },
    );
  }
}
