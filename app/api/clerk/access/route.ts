import { NextResponse } from "next/server";
import { bootstrapCurrentUserAsAdmin, buildUserAccessPermissionContext, getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import { getAgentAccessContext } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile) {
    return NextResponse.json({ ok: false, message: "Utilisateur Clerk non connecte." }, { status: 401 });
  }

  const permissions = buildUserAccessPermissionContext(
    profile?.userAccess ?? null,
    profile?.creativeAccess ?? null,
  );
  const agentContext = await getAgentAccessContext(profile.clerkUser.id);
  const { creativeProfileId: _creativeProfileId, ...publicPermissions } = permissions;
  void _creativeProfileId;
  return NextResponse.json({
    ok: true,
    clerkUser: profile.clerkUser,
    userAccess: profile.userAccess,
    creativeAccess: profile.creativeAccess ? {
      status: profile.creativeAccess.status,
      creativeProfileStatus: profile.creativeAccess.creativeProfileStatus,
    } : null,
    agentAccess: agentContext ? {
      status: agentContext.membership.status,
      workspaceId: agentContext.membership.workspaceId,
      agencyId: agentContext.agency.id,
      agencyName: agentContext.agency.displayName,
      role: agentContext.membership.role,
      permissions: agentContext.membership.permissions,
    } : null,
    permissions: publicPermissions,
  });
}

export async function POST(request: Request) {
  try {
    const access = await bootstrapCurrentUserAsAdmin(request);
    if (!access) {
      return NextResponse.json({ ok: false, message: "Utilisateur Clerk non connecte." }, { status: 401 });
    }

    return NextResponse.json({ ok: true, userAccess: access });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Acces refuse.";
    return NextResponse.json({ ok: false, message }, { status: message === "Forbidden" ? 403 : 500 });
  }
}
