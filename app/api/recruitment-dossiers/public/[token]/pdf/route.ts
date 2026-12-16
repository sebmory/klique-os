import { buildRecruitmentDossierPdf } from "@/lib/agents/recruitment-pdf";
import { loadPublicRecruitmentDossier } from "@/lib/agents/recruitment-dossiers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const slug = (value: string): string => value
  .normalize("NFKD")
  .replace(/\p{Diacritic}/gu, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "")
  || "dossier-recrutement";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const projection = await loadPublicRecruitmentDossier(token, "download");
    const bytes = await buildRecruitmentDossierPdf(projection, request.url.replace(/\/api\/recruitment-dossiers\/public\/.+$/, `/dossier/${encodeURIComponent(token)}`));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${slug(projection.title)}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Export indisponible.";
    return Response.json(
      { ok: false, message },
      {
        status: message === "Recruitment share unavailable" ? 404 : message === "Recruitment export unavailable" ? 403 : 500,
        headers: {
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex, nofollow, noarchive",
        },
      },
    );
  }
}
