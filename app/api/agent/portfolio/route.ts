import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import {
  addKliqueAthleteConnectionRequest,
  createExternalAthlete,
  listAgentPortfolio,
} from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_read");
    const url = new URL(request.url);
    const athletes = await listAgentPortfolio(
      context,
      url.searchParams.get("q") ?? "",
      url.searchParams.get("sport") ?? "",
    );
    return NextResponse.json({ ok: true, agency: context.agency, athletes });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Agent portfolio failed." },
      { status: agentErrorStatus(error) },
    );
  }
}

export async function POST(request: Request) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_manage");
    const body = await request.json() as Record<string, unknown>;
    if (body.kind === "klique") {
      const created = await addKliqueAthleteConnectionRequest(
        context,
        clerkUserId,
        String(body.permanentAthleteId ?? ""),
      );
      return NextResponse.json({ ok: true, ...created }, { status: 201 });
    }
    const created = await createExternalAthlete(context, clerkUserId, {
      displayName: String(body.displayName ?? ""),
      sport: String(body.sport ?? ""),
      clubTeam: String(body.clubTeam ?? ""),
      positionDiscipline: String(body.positionDiscipline ?? ""),
      availability: String(body.availability ?? ""),
      shortPresentation: String(body.shortPresentation ?? ""),
      sourceLabel: String(body.sourceLabel ?? ""),
    });
    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "External athlete creation failed.";
    const status = message === "Invalid external athlete" || message === "Invalid KLIQUE athlete identifier" ? 400
      : message === "External athlete quota reached" ? 409
        : message === "External athlete duplicate candidate" ? 409
        : message === "KLIQUE athlete unavailable or already linked" ? 404
        : message === "Fixtures are read-only" ? 409
          : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status });
  }
}
