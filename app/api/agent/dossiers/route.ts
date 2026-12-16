import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { parseRecruitmentDossierDraftInput } from "@/lib/agents/recruitment-domain";
import {
  createRecruitmentDossier,
  fixtureRecruitmentDossierToken,
  listRecruitmentDossiers,
} from "@/lib/agents/recruitment-dossiers";
import { isAgentFixturesEnabled } from "@/lib/agents/fixtures";
import { listAgentPortfolio } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    const [dossiers, athletes] = await Promise.all([
      listRecruitmentDossiers(context),
      listAgentPortfolio(context),
    ]);
    return NextResponse.json(
      {
        ok: true,
        agency: context.agency,
        dossiers,
        athletes,
        ...(isAgentFixturesEnabled()
          ? {
              fixtureShareUrl: `/dossier/${fixtureRecruitmentDossierToken}`,
              fixturesReadOnly: true,
            }
          : {}),
      },
      { headers: noStore },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Dossiers indisponibles." },
      { status: agentErrorStatus(error), headers: noStore },
    );
  }
}

export async function POST(request: Request) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const body = await request.json() as Record<string, unknown>;
    const dossier = await createRecruitmentDossier(
      context,
      clerkUserId,
      parseRecruitmentDossierDraftInput(body),
    );
    return NextResponse.json({ ok: true, dossier }, { status: 201, headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Création du dossier impossible.";
    const status = message === "Invalid recruitment dossier" ? 400
      : message === "Recruitment athlete unavailable" || message === "Fixtures are read-only" ? 409
        : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status, headers: noStore });
  }
}
