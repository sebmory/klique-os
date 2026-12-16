import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import {
  createAdminOwnerInvitationIntent,
  finalizeAdminOwnerInvitation,
  revokeAdminOwnerInvitation,
} from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ agencyId: string }> },
) {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile) return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  if (profile.userAccess?.role !== "admin" || profile.userAccess.status !== "active") {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  const { agencyId } = await params;
  let invitationId: string | null = null;
  try {
    const body = await request.json() as { email?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    invitationId = await createAdminOwnerInvitationIntent(
      profile.userAccess.workspaceId,
      agencyId,
      profile.clerkUser.id,
      email,
    );
    const origin = (process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, "");
    const invitation = await (await clerkClient()).invitations.createInvitation({
      emailAddress: email,
      publicMetadata: {
        agentAgencyId: agencyId,
        agentWorkspaceId: profile.userAccess.workspaceId,
        agentRole: "owner",
      },
      redirectUrl: `${origin}/agent/activate`,
      notify: true,
    });
    await finalizeAdminOwnerInvitation(
      profile.userAccess.workspaceId,
      agencyId,
      invitationId,
      invitation.id,
    );
    return NextResponse.json({ ok: true, invitationId }, { status: 201 });
  } catch (error) {
    if (invitationId) {
      await revokeAdminOwnerInvitation(profile.userAccess.workspaceId, agencyId, invitationId);
    }
    const message = error instanceof Error ? error.message : "Owner invitation failed";
    return NextResponse.json({ ok: false, message }, { status: message.includes("Invalid") ? 400 : 500 });
  }
}
