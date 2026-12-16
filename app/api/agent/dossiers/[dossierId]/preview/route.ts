import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { parseRecruitmentDossierDraftInput } from "@/lib/agents/recruitment-domain";
import {
  previewRecruitmentDossier,
  previewRecruitmentDossierInput,
} from "@/lib/agents/recruitment-dossiers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ dossierId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    const { dossierId } = await params;
    return NextResponse.json(
      { ok: true, projection: await previewRecruitmentDossier(context, dossierId) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Prévisualisation indisponible.";
    return NextResponse.json(
      { ok: false, message },
      {
        status: message === "Recruitment dossier not found" ? 404 : agentErrorStatus(error),
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ dossierId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    const { dossierId } = await params;
    const body = await request.json() as Record<string, unknown>;
    return NextResponse.json(
      {
        ok: true,
        projection: await previewRecruitmentDossierInput(
          context,
          dossierId,
          parseRecruitmentDossierDraftInput(body),
        ),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Prévisualisation indisponible.";
    const status = message === "Invalid recruitment dossier" ? 400
      : message === "Recruitment dossier not found" ? 404
        : agentErrorStatus(error);
    return NextResponse.json(
      { ok: false, message },
      { status, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
