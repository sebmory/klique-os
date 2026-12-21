import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { createExternalConsentChallenge } from "@/lib/agents/repository";
import { getExternalConsentDeliveryStatus } from "@/lib/agents/external-consent-delivery";
import { scheduleExternalConsentDeliveryAfterResponse } from "@/lib/agents/external-consent-after-response";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ mandateId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_manage");
    const { mandateId } = await params;
    return NextResponse.json({
      ok: true,
      delivery: await getExternalConsentDeliveryStatus(
        context.agency.workspaceId,
        context.agency.id,
        mandateId,
      ),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Consent delivery status failed." },
      { status: agentErrorStatus(error) },
    );
  }
}

const appOrigin = (request: Request): string => {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return new URL(request.url).origin;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ mandateId: string }> },
) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const { mandateId } = await params;
    const body = await request.json() as { email?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const consentUrl = `${appOrigin(request)}/agent/consent?token=${encodeURIComponent(token)}`;
    const challengeId = await createExternalConsentChallenge(context, clerkUserId, {
      mandateId,
      email,
      tokenHash,
      consentUrl,
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    });
    scheduleExternalConsentDeliveryAfterResponse();
    return NextResponse.json({
      ok: true,
      challengeId,
      deliveryStatus: "pending",
      ...(process.env.NODE_ENV === "production" ? {} : { consentUrl }),
    }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "External consent challenge failed.";
    const status = message === "Invalid external consent challenge" ? 400
      : message === "External mandate not found" ? 404
        : message === "Fixtures are read-only" ? 409
          : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status });
  }
}
