import { NextResponse } from "next/server";
import { agentErrorStatus, requireAgentRequest } from "@/lib/agents/access";
import { listAgentNotifications, markAgentNotificationRead } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_read");
    return NextResponse.json({ ok: true, notifications: await listAgentNotifications(context, clerkUserId) });
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Notifications failed" }, { status: agentErrorStatus(error) });
  }
}

export async function PATCH(request: Request) {
  try {
    const { context, clerkUserId } = await requireAgentRequest(request, "portfolio_read");
    const body = await request.json() as { notificationId?: unknown };
    await markAgentNotificationRead(context, clerkUserId, String(body.notificationId ?? ""));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Notification update failed" }, { status: agentErrorStatus(error) });
  }
}
