import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import {
  getAgentPassportProjection,
  saveAgentFundedPassport,
} from "@/lib/agents/passports";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ athleteIdentityId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "passport_read");
    const { athleteIdentityId } = await params;
    return NextResponse.json({
      ok: true,
      ...(await getAgentPassportProjection(context, athleteIdentityId)),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent Passport unavailable.";
    const status = message === "Portfolio athlete not found" ? 404
      : message === "Mandate required" || message.startsWith("Mandate access denied") ? 403
        : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ athleteIdentityId: string }> },
) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const { athleteIdentityId } = await params;
    const body = await request.json() as Record<string, unknown>;
    const passport = await saveAgentFundedPassport(
      context,
      clerkUserId,
      athleteIdentityId,
      body.data,
      typeof body.expectedVersion === "number" ? body.expectedVersion : null,
    );
    return NextResponse.json({ ok: true, passport });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent Passport save failed.";
    const status = message === "Passport version conflict" ? 409
      : message === "External athlete required" || message === "Invalid Passport data" ? 400
        : message === "Fixtures are read-only" ? 409
          : message === "Mandate required" || message.startsWith("Mandate access denied") ? 403
            : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status });
  }
}
