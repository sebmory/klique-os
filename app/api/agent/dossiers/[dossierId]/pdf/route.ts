import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { getRecruitmentDossier, previewRecruitmentDossier } from "@/lib/agents/recruitment-dossiers";
import { buildRecruitmentDossierPdf } from "@/lib/agents/recruitment-pdf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ dossierId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    const { dossierId } = await params;
    const dossier = await getRecruitmentDossier(context, dossierId);
    const projection = await previewRecruitmentDossier(context, dossierId);
    if (
      !projection.athletes.length
      || projection.athletes.length !== dossier.items.length
      || projection.athletes.some((athlete) => !athlete.passport.canExport)
    ) {
      return NextResponse.json(
        { ok: false, message: "Vérifiez les droits de présentation et d’export de chaque athlète avant le téléchargement." },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const bytes = await buildRecruitmentDossierPdf(projection, "");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="dossier-recrutement.pdf"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const status = error instanceof Error && error.message === "Recruitment dossier not found"
      ? 404 : agentErrorStatus(error);
    return NextResponse.json(
      { ok: false, message: "Le téléchargement du dossier est indisponible." },
      { status, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
