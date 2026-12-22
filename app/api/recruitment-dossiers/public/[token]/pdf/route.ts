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

const unavailablePage = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Dossier privé indisponible | KLIQUE</title><meta name="robots" content="noindex,nofollow,noarchive">
<style>html{color-scheme:dark}body{min-height:100vh;margin:0;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:radial-gradient(circle at 85% 15%,#ffd5002f,transparent 30%),#0b0b0a;color:#f7f0db;font:16px/1.6 Arial,sans-serif}.card{max-width:640px;padding:clamp(28px,7vw,64px);border:1px solid #f7f0db25;border-radius:24px;background:#11110fe8}.mark{display:inline-block;padding-bottom:4px;border-bottom:4px solid #ffd500;font-weight:900;letter-spacing:.15em}h1{margin:36px 0 20px;font-size:clamp(42px,8vw,72px);line-height:.94;letter-spacing:-.055em}p{color:#cbc4b2}.label{color:#ffd500;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.1em}</style>
</head><body><main class="card"><span class="mark">KLIQUE</span><p class="label">Dossier privé</p><h1>Export indisponible.</h1><p>Le lien a expiré, a été interrompu ou les droits d’export ont été retirés. Aucune donnée confidentielle n’est affichée.</p><p>Contactez directement l’agence qui vous a transmis le dossier.</p></main></body></html>`;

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
    const status = message === "Recruitment share unavailable" ? 404
      : message === "Recruitment export unavailable" ? 403
        : 500;
    return new Response(unavailablePage, {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
}
