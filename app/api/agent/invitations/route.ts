import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { agentRoles, type AgentRole } from "@/lib/agents/domain";
import {
  createAgentInvitationIntent,
  finalizeAgentInvitation,
  listAgentInvitations,
  revokeAgentInvitation,
  revokeFailedAgentInvitation,
} from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const getAppOrigin = (request: Request): string => {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return new URL(request.url).origin;
};

export async function GET(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "members_manage");
    return NextResponse.json({ ok: true, invitations: await listAgentInvitations(context) });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Agent invitations failed." },
      { status: agentErrorStatus(error) },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { context } = await requireAgentRequest(request, "members_manage");
    const body = await request.json() as { invitationId?: unknown };
    const clerkInvitationId = await revokeAgentInvitation(context, String(body.invitationId ?? ""));
    if (clerkInvitationId) {
      await (await clerkClient()).invitations.revokeInvitation(clerkInvitationId);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invitation revocation failed.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "Invitation not found" ? 404 : agentErrorStatus(error) },
    );
  }
}

export async function POST(request: Request) {
  let invitationId: string | null = null;
  let invitationContext: Awaited<ReturnType<typeof requireAgentRequest>>["context"] | null = null;
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "members_manage");
    invitationContext = context;
    const body = await request.json() as { email?: unknown; role?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    const role = String(body.role ?? "") as AgentRole;
    if (!email || !agentRoles.includes(role)) {
      return NextResponse.json({ ok: false, message: "Invalid invitation." }, { status: 400 });
    }

    invitationId = await createAgentInvitationIntent(context, clerkUserId, email, role);
    const client = await clerkClient();
    const invitation = await client.invitations.createInvitation({
      emailAddress: email,
      publicMetadata: {
        agentAgencyId: context.agency.id,
        agentWorkspaceId: context.agency.workspaceId,
        agentRole: role,
      },
      redirectUrl: `${getAppOrigin(request)}/agent/activate`,
      notify: true,
    });
    await finalizeAgentInvitation(context, invitationId, invitation.id);
    return NextResponse.json({ ok: true, invitationId }, { status: 201 });
  } catch (error) {
    if (invitationId && invitationContext) {
      await revokeFailedAgentInvitation(invitationContext, invitationId);
    }
    const message = error instanceof Error ? error.message : "Agent invitation failed.";
    const status = message === "Invitation already exists" ? 409
      : message === "Fixtures are read-only" ? 409
        : agentErrorStatus(error);
    return NextResponse.json({ ok: false, message }, { status });
  }
}
