import { NextResponse } from "next/server";
import {
  listExternalPassportImportCandidates,
  previewExternalBasketballImport,
  saveExternalBasketballImport,
} from "@/lib/agents/external-basketball";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const authorize = async (request: Request) => {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile || profile.userAccess?.role !== "admin" || profile.userAccess.status !== "active") return null;
  return profile;
};

export async function GET(request: Request) {
  const profile = await authorize(request);
  if (!profile) return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  return NextResponse.json({ ok: true, candidates: await listExternalPassportImportCandidates(profile.userAccess!.workspaceId) });
}

export async function POST(request: Request) {
  const profile = await authorize(request);
  if (!profile) return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const athleteIdentityId = String(body.athleteIdentityId ?? "");
    const officialPersonId = String(body.officialPersonId ?? "");
    if (body.action === "preview") {
      return NextResponse.json({ ok: true, preview: await previewExternalBasketballImport(profile.userAccess!.workspaceId, athleteIdentityId, officialPersonId) });
    }
    if (body.action === "save") {
      const preview = await saveExternalBasketballImport(
        profile.userAccess!.workspaceId,
        athleteIdentityId,
        profile.clerkUser.id,
        officialPersonId,
        String(body.confirmedOfficialName ?? ""),
      );
      return NextResponse.json({ ok: true, saved: true, preview });
    }
    return NextResponse.json({ ok: false, message: "Invalid action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Import failed" }, { status: 400 });
  }
}
