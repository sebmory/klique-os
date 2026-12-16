import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "@/lib/agents/domain";
import {
  createAgentMandateRequest,
  listAgentMandates,
} from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    return NextResponse.json({
      ok: true,
      mandates: await listAgentMandates(context),
      collaboratorPermissions: context.membership.permissions,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Mandates unavailable." },
      { status: agentErrorStatus(error) },
    );
  }
}

export async function POST(request: Request) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const body = await request.json() as Record<string, unknown>;
    const permissions = Array.isArray(body.permissions)
      ? body.permissions.filter((value): value is AgentMandatePermission =>
          typeof value === "string"
          && agentMandatePermissions.includes(value as AgentMandatePermission))
      : [];
    const mandateId = await createAgentMandateRequest(context, clerkUserId, {
      athleteIdentityId: String(body.athleteIdentityId ?? ""),
      startsOn: typeof body.startsOn === "string" && body.startsOn ? body.startsOn : null,
      endsOn: typeof body.endsOn === "string" && body.endsOn ? body.endsOn : null,
      sportScope: Array.isArray(body.sportScope) ? body.sportScope.map(String) : [],
      territoryScope: Array.isArray(body.territoryScope) ? body.territoryScope.map(String) : [],
      permissions,
      minorStatus: body.minorStatus === "minor" || body.minorStatus === "adult"
        ? body.minorStatus
        : "unknown",
    });
    return NextResponse.json({ ok: true, mandateId }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mandate request failed.";
    const status = message === "Invalid mandate request" ? 400
      : message === "Portfolio athlete not found" ? 404
        : message === "Fixtures are read-only" ? 409
          : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status });
  }
}
