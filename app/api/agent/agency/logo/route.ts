import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { updateAgentAgency } from "@/lib/agents/repository";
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
    const { context } = await requireAgentRequest(request, "agency_manage");
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, message: "Le fichier image est obligatoire." }, { status: 400 });
    }

    const result = await uploadValidatedVisual({
      file,
      pathnamePrefix: [
        "agencies",
        safePathSegment(context.agency.workspaceId),
        safePathSegment(context.agency.id),
        "logo",
      ].join("/"),
    });
    const agency = await updateAgentAgency(context, {
      ...context.agency,
      logoUrl: result.url,
    });
    return NextResponse.json({ ok: true, agency, logo: result }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import du logo impossible.";
    const status = error instanceof AthleteVisualValidationError
      ? 400
      : message === "Fixtures are read-only"
        ? 409
        : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status });
  }
}
