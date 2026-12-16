import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  acceptExternalConsent,
  getExternalConsentSummary,
} from "@/lib/agents/repository";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "@/lib/agents/domain";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const tokenHash = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  if (!token) return NextResponse.json({ ok: false, message: "Invalid token." }, { status: 400 });
  const summary = await getExternalConsentSummary(tokenHash(token));
  if (!summary) {
    return NextResponse.json({ ok: false, message: "Consent link invalid or expired." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, summary });
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;
    const token = String(body.token ?? "").trim();
    const permissions = Array.isArray(body.permissions)
      ? body.permissions.filter((permission): permission is AgentMandatePermission =>
          typeof permission === "string"
          && agentMandatePermissions.includes(permission as AgentMandatePermission))
      : [];
    if (!token) {
      return NextResponse.json({ ok: false, message: "Invalid token." }, { status: 400 });
    }
    const result = await acceptExternalConsent(tokenHash(token), {
      signerName: String(body.signerName ?? ""),
      permissions,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "External consent failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Invalid external consent" ? 400 : 409 },
    );
  }
}
