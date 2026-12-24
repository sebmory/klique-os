import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "@/lib/agents/domain";
import { schedulePermissionExtensionDeliveryAfterResponse } from "@/lib/agents/permission-extension-after-response";
import {
  createPermissionExtensionRequest,
  listPermissionExtensionRequests,
} from "@/lib/agents/permission-extensions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const appOrigin = (request: Request): string => {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return new URL(request.url).origin;
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ mandateId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    const { mandateId } = await params;
    return NextResponse.json({
      ok: true,
      requests: await listPermissionExtensionRequests(context, mandateId),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Requests unavailable." },
      { status: agentErrorStatus(error) },
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ mandateId: string }> },
) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const { mandateId } = await params;
    const body = await request.json() as Record<string, unknown>;
    const permissions = Array.isArray(body.permissions)
      ? body.permissions.filter((permission): permission is AgentMandatePermission =>
        typeof permission === "string"
        && agentMandatePermissions.includes(permission as AgentMandatePermission))
      : [];
    if (!Array.isArray(body.permissions) || permissions.length !== body.permissions.length) {
      return NextResponse.json(
        { ok: false, message: "La sélection d’autorisations est invalide." },
        { status: 400 },
      );
    }
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 14 * 86_400_000).toISOString();
    const requestId = await createPermissionExtensionRequest(context, clerkUserId, {
      mandateId,
      permissions,
      message: String(body.message ?? ""),
      tokenHash: createHash("sha256").update(token).digest("hex"),
      requestUrl: `${appOrigin(request)}/agent/permission-request?token=${encodeURIComponent(token)}`,
      expiresAt,
    });
    schedulePermissionExtensionDeliveryAfterResponse();
    return NextResponse.json({
      ok: true,
      requestId,
      deliveryStatus: "pending",
    }, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Permission request failed.";
    return NextResponse.json({
      ok: false,
      message: message === "Permission extension unavailable"
        ? "Cette demande ne peut pas être créée. Vérifiez le mandat, les droits existants et l’adresse de consentement vérifiée."
        : message,
    }, {
      status: message === "Invalid permission extension request" ? 400
        : message === "Permission extension unavailable" ? 409
          : agentErrorStatus(error),
    });
  }
}
