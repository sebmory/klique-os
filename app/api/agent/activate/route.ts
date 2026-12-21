import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { acceptAgentInvitation } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const client = await clerkClient();
  const authResult = await client.authenticateRequest(request);
  if (!authResult.isAuthenticated) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const userId = authResult.toAuth().userId;
  if (!userId) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const user = await client.users.getUser(userId);
  const body = await request.json() as { token?: unknown };
  const acceptanceToken = typeof body.token === "string" ? body.token.trim() : "";
  const verifiedEmails = user.emailAddresses
    .filter((entry) => entry.verification?.status === "verified")
    .map((entry) => entry.emailAddress.trim().toLowerCase())
    .filter(Boolean);
  const context = await acceptAgentInvitation(
    userId,
    verifiedEmails,
    user.publicMetadata as Record<string, unknown>,
    acceptanceToken,
  );
  if (!context) {
    return NextResponse.json({ ok: false, message: "No matching Agent invitation." }, { status: 403 });
  }
  return NextResponse.json({ ok: true, agencyId: context.agency.id });
}
