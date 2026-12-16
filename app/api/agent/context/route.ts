import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    return NextResponse.json({ ok: true, context });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Agent access failed." },
      { status: agentErrorStatus(error) },
    );
  }
}
