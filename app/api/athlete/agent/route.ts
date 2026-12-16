import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "@/lib/agents/domain";
import {
  createAthleteMandateRequest,
  listAthleteAgentMandates,
  respondToAthleteMandate,
} from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const requireAthlete = async (request: Request) => {
  const profile = await getCurrentUserAccessProfile(request);
  const access = profile?.userAccess;
  if (
    !profile
    || access?.role !== "athlete"
    || access.status !== "active"
    || !access.athleteId?.trim()
  ) {
    return null;
  }
  return {
    workspaceId: access.workspaceId,
    athleteId: access.athleteId,
    clerkUserId: profile.clerkUser.id,
  };
};

const readPermissions = (value: unknown): AgentMandatePermission[] =>
  Array.isArray(value)
    ? value.filter((permission): permission is AgentMandatePermission =>
        typeof permission === "string"
        && agentMandatePermissions.includes(permission as AgentMandatePermission))
    : [];

export async function GET(request: Request) {
  const athlete = await requireAthlete(request);
  if (!athlete) return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  return NextResponse.json({
    ok: true,
    mandates: await listAthleteAgentMandates(athlete.workspaceId, athlete.athleteId),
  });
}

export async function POST(request: Request) {
  const athlete = await requireAthlete(request);
  if (!athlete) return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const mandateId = await createAthleteMandateRequest(
      athlete.workspaceId,
      athlete.athleteId,
      athlete.clerkUserId,
      String(body.agencyId ?? ""),
      {
        startsOn: typeof body.startsOn === "string" && body.startsOn ? body.startsOn : null,
        endsOn: typeof body.endsOn === "string" && body.endsOn ? body.endsOn : null,
        sportScope: Array.isArray(body.sportScope) ? body.sportScope.map(String) : [],
        territoryScope: Array.isArray(body.territoryScope) ? body.territoryScope.map(String) : [],
        permissions: readPermissions(body.permissions),
      },
    );
    return NextResponse.json({ ok: true, mandateId }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mandate request failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Invalid mandate request" ? 400 : message === "Fixtures are read-only" ? 409 : 404 },
    );
  }
}

export async function PATCH(request: Request) {
  const athlete = await requireAthlete(request);
  if (!athlete) return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const decision = String(body.decision);
    if (!["accept", "refuse", "revoke"].includes(decision)) {
      return NextResponse.json({ ok: false, message: "Invalid decision." }, { status: 400 });
    }
    await respondToAthleteMandate(
      athlete.workspaceId,
      athlete.athleteId,
      athlete.clerkUserId,
      String(body.mandateId ?? ""),
      decision as "accept" | "refuse" | "revoke",
      readPermissions(body.permissions),
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mandate response failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Invalid mandate consent" ? 400 : message === "Fixtures are read-only" ? 409 : 409 },
    );
  }
}
