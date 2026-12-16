import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { createAgentPrivateNote, listAgentPrivateNotes } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ athleteIdentityId: string }> },
) {
  try {
    const { context } = await requireAgentRequest(request, "notes_read");
    const { athleteIdentityId } = await params;
    return NextResponse.json({
      ok: true,
      notes: await listAgentPrivateNotes(context, athleteIdentityId),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Agent notes failed." },
      { status: agentErrorStatus(error) },
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ athleteIdentityId: string }> },
) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "notes_manage");
    const { athleteIdentityId } = await params;
    const body = await request.json() as { body?: unknown };
    const note = await createAgentPrivateNote(context, clerkUserId, athleteIdentityId, String(body.body ?? ""));
    return NextResponse.json({ ok: true, note }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent note creation failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Invalid note" ? 400 : message === "Portfolio athlete not found" ? 404 : message === "Fixtures are read-only" ? 409 : agentErrorStatus(error) },
    );
  }
}
