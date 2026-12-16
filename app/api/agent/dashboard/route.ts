import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { getAgentDashboard } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "analytics_read");
    return NextResponse.json({
      ok: true,
      agency: context.agency,
      dashboard: await getAgentDashboard(context),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Agent dashboard failed." },
      { status: agentErrorStatus(error) },
    );
  }
}
