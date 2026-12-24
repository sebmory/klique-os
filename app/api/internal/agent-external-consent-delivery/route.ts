import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { processExternalConsentDeliveries } from "@/lib/agents/external-consent-delivery";
import { processExternalAuthorizationDeliveries } from "@/lib/agents/external-authorization-delivery";
import { processPermissionExtensionDeliveries } from "@/lib/agents/permission-extension-delivery";
import { isAgentAccessEnabled } from "@/lib/agents/fixtures";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const authorized = (request: Request): boolean => {
  const configured = process.env.CRON_SECRET?.trim() ?? "";
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const expectedBuffer = Buffer.from(configured);
  const suppliedBuffer = Buffer.from(supplied);
  return Boolean(configured)
    && expectedBuffer.length === suppliedBuffer.length
    && timingSafeEqual(expectedBuffer, suppliedBuffer);
};

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  if (!isAgentAccessEnabled()) return NextResponse.json({ ok: true, disabled: true });
  try {
    const [consent, authorization, permissionExtensions] = await Promise.all([
      processExternalConsentDeliveries(),
      processExternalAuthorizationDeliveries(),
      processPermissionExtensionDeliveries(),
    ]);
    return NextResponse.json({ ok: true, consent, authorization, permissionExtensions });
  } catch (error) {
    console.error("[agent_external_consent_delivery] failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ ok: false, message: "External consent delivery failed" }, { status: 500 });
  }
}
