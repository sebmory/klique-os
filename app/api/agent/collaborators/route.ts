import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { listAgentCollaborators } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "members_manage");
    return NextResponse.json({
      ok: true,
      agency: context.agency,
      collaborators: await listAgentCollaborators(context),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Agent collaborators failed." },
      { status: agentErrorStatus(error) },
    );
  }
}
