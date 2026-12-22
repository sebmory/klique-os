import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "@/lib/agents/domain";
import {
  getExternalAuthorizationSummary,
  requestExternalAuthorizationLink,
  withdrawExternalAuthorization,
} from "@/lib/agents/external-authorization";
import { scheduleExternalAuthorizationDeliveryAfterResponse } from "@/lib/agents/external-authorization-after-response";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const hash = (value: string): string =>
  createHash("sha256").update(value).digest("hex");

const appOrigin = (request: Request): string => {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return new URL(request.url).origin;
};

const parsePermissions = (value: unknown): AgentMandatePermission[] =>
  Array.isArray(value)
    ? value.filter((permission): permission is AgentMandatePermission =>
      typeof permission === "string"
      && agentMandatePermissions.includes(permission as AgentMandatePermission))
    : [];

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  if (!token) {
    return NextResponse.json({ ok: false, message: "Lien invalide." }, { status: 400 });
  }
  const summary = await getExternalAuthorizationSummary(hash(token));
  if (!summary) {
    return NextResponse.json(
      { ok: false, message: "Ce lien est expiré, déjà utilisé ou révoqué." },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, summary });
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;
    const token = String(body.token ?? "").trim();
    if (!token) {
      return NextResponse.json({ ok: false, message: "Lien invalide." }, { status: 400 });
    }
    const remainingPermissions = parsePermissions(body.remainingPermissions);
    if (
      !Array.isArray(body.remainingPermissions)
      || body.remainingPermissions.length !== remainingPermissions.length
    ) {
      return NextResponse.json(
        { ok: false, message: "La sélection d’autorisations est invalide." },
        { status: 400 },
      );
    }
    const replacementToken = remainingPermissions.length
      ? randomBytes(32).toString("base64url")
      : null;
    const replacementExpiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const replacement = replacementToken
      ? {
        tokenHash: hash(replacementToken),
        managementUrl: `${appOrigin(request)}/agent/authorizations?token=${encodeURIComponent(replacementToken)}`,
        expiresAt: replacementExpiresAt,
      }
      : undefined;
    const result = await withdrawExternalAuthorization(
      hash(token),
      remainingPermissions,
      replacement,
    );
    scheduleExternalAuthorizationDeliveryAfterResponse();
    return NextResponse.json({
      ok: true,
      ...result,
      managementUrl: replacement?.managementUrl ?? null,
      managementExpiresAt: replacement?.expiresAt ?? null,
    });
  } catch (error) {
    const invalid = error instanceof Error
      && error.message === "Invalid external authorization update";
    return NextResponse.json(
      {
        ok: false,
        message: invalid
          ? "La sélection d’autorisations est invalide."
          : "Ce lien a déjà été utilisé ou n’est plus valide.",
      },
      { status: invalid ? 400 : 409 },
    );
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const previousToken = String(body.token ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  if (previousToken && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
    try {
      await requestExternalAuthorizationLink({
        previousTokenHash: hash(previousToken),
        email,
        requestKeyHash: hash(`${email}\0${forwardedFor}`),
        tokenHash: hash(token),
        managementUrl: `${appOrigin(request)}/agent/authorizations?token=${encodeURIComponent(token)}`,
        expiresAt,
      });
      scheduleExternalAuthorizationDeliveryAfterResponse();
    } catch (error) {
      console.error(
        "[agent_external_authorization_link] request_failed",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }
  return NextResponse.json({
    ok: true,
    message: "Si ces informations correspondent, un nouveau lien sera envoyé.",
  }, { status: 202 });
}
