import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { listDiscoverableAgentAgenciesForAthlete } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const profile = await getCurrentUserAccessProfile(request);
  const access = profile?.userAccess;
  if (access?.role !== "athlete" || access.status !== "active") {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  const agencies = (await listDiscoverableAgentAgenciesForAthlete(access.workspaceId))
    .map((agency) => ({
      id: agency.id,
      displayName: agency.displayName,
      sports: agency.sports,
      countries: agency.countries,
    }));
  return NextResponse.json({ ok: true, agencies });
}
