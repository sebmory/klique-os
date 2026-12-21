import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import {
  createAgentAgencyForAdmin,
  getAgentAdminOverview,
  listAgentAgenciesForAdmin,
  listAgentIdentityIncidents,
  listAgentMandatesForAdmin,
  listAgentCollaboratorsForAdmin,
} from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (profile.userAccess?.role !== "admin" || profile.userAccess.status !== "active") {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  const [agencies, overview, incidents, mandates, collaborators] = await Promise.all([
    listAgentAgenciesForAdmin(profile.userAccess.workspaceId),
    getAgentAdminOverview(profile.userAccess.workspaceId),
    listAgentIdentityIncidents(profile.userAccess.workspaceId),
    listAgentMandatesForAdmin(profile.userAccess.workspaceId),
    listAgentCollaboratorsForAdmin(profile.userAccess.workspaceId),
  ]);
  return NextResponse.json({ ok: true, agencies, overview, incidents, mandates, collaborators });
}

export async function POST(request: Request) {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile) return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  if (profile.userAccess?.role !== "admin" || profile.userAccess.status !== "active") {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  try {
    const body = await request.json() as Record<string, unknown>;
    const agency = await createAgentAgencyForAdmin(
      profile.userAccess.workspaceId,
      profile.clerkUser.id,
      {
        displayName: String(body.displayName ?? ""),
        legalName: String(body.legalName ?? ""),
        agencyKind: body.agencyKind === "independent" ? "independent" : "structured",
        contactEmail: String(body.contactEmail ?? ""),
        sports: Array.isArray(body.sports) ? body.sports.map(String) : [],
        countries: Array.isArray(body.countries) ? body.countries.map(String) : [],
        athleteQuota: typeof body.athleteQuota === "number" ? body.athleteQuota : null,
        externalAthleteQuota: typeof body.externalAthleteQuota === "number" ? body.externalAthleteQuota : null,
        directoryVisibility: body.directoryVisibility === "private" ? "private" : "public",
      },
    );
    return NextResponse.json({ ok: true, agency }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agency creation failed";
    return NextResponse.json({ ok: false, message }, { status: message === "Invalid agency profile" ? 400 : 500 });
  }
}
