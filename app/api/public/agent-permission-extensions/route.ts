import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "@/lib/agents/domain";
import {
  decidePermissionExtensionRequest,
  getPublicPermissionExtensionRequest,
} from "@/lib/agents/permission-extensions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const hash = (value: string): string =>
  createHash("sha256").update(value).digest("hex");

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  if (!token) {
    return NextResponse.json({ ok: false, message: "Lien invalide." }, { status: 400 });
  }
  const summary = await getPublicPermissionExtensionRequest(hash(token));
  if (!summary) {
    return NextResponse.json(
      { ok: false, message: "Ce lien est expiré, déjà utilisé ou révoqué." },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, summary });
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;
    const token = String(body.token ?? "").trim();
    const signerName = String(body.signerName ?? "").trim();
    const rawDecisions = body.decisions;
    if (
      !token
      || !signerName
      || typeof rawDecisions !== "object"
      || rawDecisions === null
      || Array.isArray(rawDecisions)
    ) {
      return NextResponse.json(
        { ok: false, message: "La décision est incomplète." },
        { status: 400 },
      );
    }
    const decisions: Partial<Record<AgentMandatePermission, "accepted" | "refused">> = {};
    for (const [permission, decision] of Object.entries(rawDecisions)) {
      if (
        !agentMandatePermissions.includes(permission as AgentMandatePermission)
        || (decision !== "accepted" && decision !== "refused")
      ) {
        return NextResponse.json(
          { ok: false, message: "La décision est invalide." },
          { status: 400 },
        );
      }
      decisions[permission as AgentMandatePermission] = decision;
    }
    const result = await decidePermissionExtensionRequest(hash(token), {
      signerName,
      decisions,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const invalid = error instanceof Error
      && error.message === "Invalid permission extension decision";
    return NextResponse.json({
      ok: false,
      message: invalid
        ? "Chaque autorisation doit être acceptée ou refusée."
        : "Ce lien a déjà été utilisé ou n’est plus valide.",
    }, { status: invalid ? 400 : 409 });
  }
}
