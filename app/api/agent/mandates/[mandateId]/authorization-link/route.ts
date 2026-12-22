import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { sendExternalAuthorizationManagementLink } from "@/lib/agents/external-authorization";
import { scheduleExternalAuthorizationDeliveryAfterResponse } from "@/lib/agents/external-authorization-after-response";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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
    const token = randomBytes(32).toString("base64url");
    const managementUrl = `${appOrigin(request)}/agent/authorizations?token=${encodeURIComponent(token)}`;
    const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    await sendExternalAuthorizationManagementLink(context, clerkUserId, {
      mandateId,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      managementUrl,
      expiresAt,
    });
    scheduleExternalAuthorizationDeliveryAfterResponse();
    return NextResponse.json({ ok: true, deliveryStatus: "pending" }, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Management link delivery failed.";
    const status = message === "Verified consent email required" ? 409
      : message === "Invalid external management link" ? 400
        : agentErrorStatus(error);
    return NextResponse.json({
      ok: false,
      code: message === "Verified consent email required" ? "verified_email_required" : undefined,
      message: message === "Verified consent email required"
        ? "Aucune adresse vérifiée lors du consentement n’est disponible. Relancez d’abord la procédure de consentement sécurisé."
        : message,
    }, { status });
  }
}
