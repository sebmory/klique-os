import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { parseRecruitmentDossierDraftInput } from "@/lib/agents/recruitment-domain";
import {
  archiveRecruitmentDossier,
  duplicateRecruitmentDossier,
  getRecruitmentDossier,
  revokeRecruitmentDossier,
  shareRecruitmentDossier,
  updateRecruitmentDossier,
} from "@/lib/agents/recruitment-dossiers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "private, no-store" };

const origin = (request: Request): string => {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ dossierId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    const { dossierId } = await params;
    return NextResponse.json(
      { ok: true, dossier: await getRecruitmentDossier(context, dossierId) },
      { headers: noStore },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Dossier indisponible.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Recruitment dossier not found" ? 404 : agentErrorStatus(error), headers: noStore },
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ dossierId: string }> },
) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const { dossierId } = await params;
    const body = await request.json() as Record<string, unknown>;
    const dossier = await updateRecruitmentDossier(
      context,
      clerkUserId,
      dossierId,
      parseRecruitmentDossierDraftInput(body),
    );
    return NextResponse.json({ ok: true, dossier }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Modification du dossier impossible.";
    const status = message === "Invalid recruitment dossier" ? 400
      : message === "Recruitment dossier not found" ? 404
        : message === "Recruitment athlete unavailable" || message === "Fixtures are read-only" ? 409
          : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status, headers: noStore });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ dossierId: string }> },
) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const { dossierId } = await params;
    const body = await request.json() as Record<string, unknown>;
    const action = String(body.action ?? "");
    if (action === "duplicate") {
      return NextResponse.json(
        { ok: true, dossier: await duplicateRecruitmentDossier(context, clerkUserId, dossierId) },
        { status: 201, headers: noStore },
      );
    }
    if (action === "archive") {
      return NextResponse.json(
        { ok: true, dossier: await archiveRecruitmentDossier(context, clerkUserId, dossierId) },
        { headers: noStore },
      );
    }
    if (action === "revoke") {
      return NextResponse.json(
        {
          ok: true,
          dossier: await revokeRecruitmentDossier(
            context,
            clerkUserId,
            dossierId,
            body.shareId ? String(body.shareId) : undefined,
          ),
        },
        { headers: noStore },
      );
    }
    if (action === "share") {
      const expiresAt = String(body.expiresAt ?? "");
      const shared = await shareRecruitmentDossier(context, clerkUserId, dossierId, expiresAt);
      const shareUrl = `${origin(request)}/dossier/${encodeURIComponent(shared.token)}`;
      const accompaniment = [
        `Bonjour${shared.dossier.recipientContact ? ` ${shared.dossier.recipientContact}` : ""},`,
        "",
        `Veuillez trouver notre dossier « ${shared.dossier.title} » pour ${shared.dossier.recipientClub}.`,
        shareUrl,
        "",
        `${context.agency.displayName} · ${context.agency.contactEmail}`,
      ].join("\n");
      return NextResponse.json(
        { ok: true, dossier: shared.dossier, shareUrl, accompaniment },
        { status: 201, headers: noStore },
      );
    }
    return NextResponse.json(
      { ok: false, message: "Action inconnue." },
      { status: 400, headers: noStore },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action impossible.";
    const status = message === "Invalid recruitment share expiration" ? 400
      : message === "Recruitment dossier not found" || message === "Recruitment share not found" ? 404
        : message === "No athlete authorized for sharing" || message === "Fixtures are read-only" ? 409
          : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status, headers: noStore });
  }
}
