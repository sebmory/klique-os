import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createAgentInvitationToken } from "@/lib/agents/invitation-tokens";
import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import {
  createAdminOwnerInvitationIntent,
  finalizeAdminOwnerInvitation,
  revokeAdminOwnerInvitation,
} from "@/lib/agents/repository";
import { sendTransactionalEmail } from "@/lib/transactional-email/service";
import { buildAgentOwnerInvitationEmail } from "@/lib/transactional-email/templates/agent-owner-invitation";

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
    if (!email.includes("@")) {
      return NextResponse.json({ ok: false, message: "Invalid invitation" }, { status: 400 });
    }
    const client = await clerkClient();
    const existingUsers = await client.users.getUserList({
      emailAddress: [email],
      limit: 10,
    });
    const exactUsers = existingUsers.data.filter((user) =>
      user.emailAddresses.some((address) =>
        address.emailAddress.trim().toLowerCase() === email));
    if (exactUsers.length > 1) {
      throw new Error("Ambiguous existing Clerk user");
    }

    const origin = (process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, "");
    const existingUser = exactUsers[0];
    if (existingUser) {
      const hasVerifiedEmail = existingUser.emailAddresses.some((address) =>
        address.emailAddress.trim().toLowerCase() === email
        && address.verification?.status === "verified");
      if (!hasVerifiedEmail) {
        throw new Error("Existing Clerk email is not verified");
      }
      const { token, tokenHash } = createAgentInvitationToken();
      const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
      const intent = await createAdminOwnerInvitationIntent(
        profile.userAccess.workspaceId,
        agencyId,
        profile.clerkUser.id,
        email,
        { acceptanceTokenHash: tokenHash, expiresAt },
      );
      invitationId = intent.invitationId;
      const acceptanceUrl = `${origin}/agent/activate?token=${encodeURIComponent(token)}`;
      await sendTransactionalEmail(buildAgentOwnerInvitationEmail({
        recipientEmail: email,
        agencyName: intent.agencyName,
        acceptanceUrl,
        expiresAt,
        idempotencyKey: invitationId,
      }));
      return NextResponse.json({ ok: true, invitationId }, { status: 201 });
    }

    const intent = await createAdminOwnerInvitationIntent(
      profile.userAccess.workspaceId,
      agencyId,
      profile.clerkUser.id,
      email,
    );
    invitationId = intent.invitationId;
    const invitation = await client.invitations.createInvitation({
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
      intent.invitationId,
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
