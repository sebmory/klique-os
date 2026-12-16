import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { transitionAgentMandate } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ mandateId: string }> },
) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const { mandateId } = await params;
    const body = await request.json() as { status?: unknown };
    if (!["active", "suspended", "revoked"].includes(String(body.status))) {
      return NextResponse.json({ ok: false, message: "Invalid mandate transition." }, { status: 400 });
    }
    await transitionAgentMandate(
      context,
      clerkUserId,
      mandateId,
      body.status as "active" | "suspended" | "revoked",
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mandate transition failed.";
    const status = message.startsWith("Mandate activation denied")
      || message === "Invalid mandate transition"
      || message === "Mandate transition conflict"
      ? 409
      : message === "Fixtures are read-only" ? 409 : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status });
  }
}
