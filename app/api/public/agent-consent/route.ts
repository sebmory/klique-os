import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import {
  acceptExternalConsent,
  getExternalConsentSummary,
} from "@/lib/agents/repository";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "@/lib/agents/domain";
import { refuseExternalConsent } from "@/lib/agents/external-authorization";
import { scheduleExternalAuthorizationDeliveryAfterResponse } from "@/lib/agents/external-authorization-after-response";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const tokenHash = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

const appOrigin = (request: Request): string => {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return new URL(request.url).origin;
};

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
    const decision = body.decision === "refuse" ? "refuse" : "accept";
    const permissions = Array.isArray(body.permissions)
      ? body.permissions.filter((permission): permission is AgentMandatePermission =>
          typeof permission === "string"
          && agentMandatePermissions.includes(permission as AgentMandatePermission))
      : [];
    if (
      decision === "accept"
      && (
        !Array.isArray(body.permissions)
        || body.permissions.length !== permissions.length
      )
    ) {
      return NextResponse.json(
        { ok: false, message: "La sélection d’autorisations est invalide." },
        { status: 400 },
      );
    }
    if (!token) {
      return NextResponse.json({ ok: false, message: "Invalid token." }, { status: 400 });
    }
    if (decision === "refuse") {
      const result = await refuseExternalConsent(
        tokenHash(token),
        String(body.signerName ?? ""),
      );
      scheduleExternalAuthorizationDeliveryAfterResponse();
      return NextResponse.json({
        ok: true,
        decision,
        agencyName: result.agencyName,
      });
    }
    const summary = await getExternalConsentSummary(tokenHash(token));
    if (!summary) {
      return NextResponse.json(
        { ok: false, message: "Ce lien a déjà été utilisé ou n’est plus valide." },
        { status: 409 },
      );
    }
    if (summary.minorStatus === "minor" && body.parentalAuthorityDeclared !== true) {
      return NextResponse.json(
        {
          ok: false,
          message: "La déclaration d’autorité parentale est obligatoire pour une personne mineure.",
        },
        { status: 400 },
      );
    }
    const managementToken = randomBytes(32).toString("base64url");
    const managementUrl = `${appOrigin(request)}/agent/authorizations?token=${encodeURIComponent(managementToken)}`;
    const managementExpiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const result = await acceptExternalConsent(tokenHash(token), {
      signerName: String(body.signerName ?? ""),
      permissions,
      parentalAuthorityDeclared: body.parentalAuthorityDeclared === true,
      managementTokenHash: tokenHash(managementToken),
      managementUrl,
      managementExpiresAt,
    });
    scheduleExternalAuthorizationDeliveryAfterResponse();
    return NextResponse.json({
      ok: true,
      decision,
      ...result,
      permissions,
      managementUrl,
      managementExpiresAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "External consent failed.";
    const invalid = message === "Invalid external consent"
      || message === "Invalid external refusal"
      || message === "Parental authority declaration required";
    return NextResponse.json(
      {
        ok: false,
        message: invalid
          ? message === "Parental authority declaration required"
            ? "La déclaration d’autorité parentale est obligatoire pour une personne mineure."
            : "Les informations saisies sont incomplètes."
          : "Ce lien a déjà été utilisé ou n’est plus valide.",
      },
      { status: invalid ? 400 : 409 },
    );
  }
}
