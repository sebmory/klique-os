import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { refreshExternalBasketballImports } from "@/lib/agents/external-basketball";
import { isAgentAccessEnabled } from "@/lib/agents/fixtures";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const authorized = (request: Request): boolean => {
  const configured = process.env.CRON_SECRET?.trim() ?? "";
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const left = Buffer.from(configured);
  const right = Buffer.from(supplied);
  return Boolean(configured) && left.length === right.length && timingSafeEqual(left, right);
};

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  if (!isAgentAccessEnabled()) return NextResponse.json({ ok: true, disabled: true });
  return NextResponse.json({ ok: true, ...(await refreshExternalBasketballImports()) });
}
