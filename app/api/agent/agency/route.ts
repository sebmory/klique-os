import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import type { AgentAgency } from "@/lib/agents/domain";
import { updateAgentAgency } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    return NextResponse.json({ ok: true, agency: context.agency });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Agent profile failed." },
      { status: agentErrorStatus(error) },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "agency_manage");
    const body = await request.json() as Partial<AgentAgency>;
    const agency = await updateAgentAgency(context, {
      ...context.agency,
      ...body,
      id: context.agency.id,
      workspaceId: context.agency.workspaceId,
      status: context.agency.status,
    });
    return NextResponse.json({ ok: true, agency });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent profile update failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: ["Invalid agency profile", "Invalid agency URL"].includes(message) ? 400 : message === "Fixtures are read-only" ? 409 : agentErrorStatus(error) },
    );
  }
}
