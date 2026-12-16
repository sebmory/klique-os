import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { isAgentFixturesEnabled } from "@/lib/agents/fixtures";
import {
  AthleteVisualValidationError,
  uploadValidatedVisual,
} from "@/lib/athlete-visuals/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const safePathSegment = (value: string): string =>
  value.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");

export async function POST(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "portfolio_manage");
    if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, message: "Le fichier image est obligatoire." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const visual = await uploadValidatedVisual({
      file,
      pathnamePrefix: [
        "agencies",
        safePathSegment(context.agency.workspaceId),
        safePathSegment(context.agency.id),
        "recruitment-covers",
      ].join("/"),
    });
    return NextResponse.json(
      { ok: true, visual },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import impossible.";
    const status = error instanceof AthleteVisualValidationError ? 400
      : message === "Fixtures are read-only" ? 409
        : agentErrorStatus(error);
    return NextResponse.json(
      { ok: false, message },
      { status, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
