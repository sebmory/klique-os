import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isAgentAccessEnabled } from "@/lib/agents/fixtures";
import { expireDueAgentMandates } from "@/lib/agents/repository";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const authorized = (request: Request): boolean => {
  const configured = process.env.CRON_SECRET?.trim() ?? "";
  const header = request.headers.get("authorization")?.trim() ?? "";
  if (!configured || !header.startsWith("Bearer ")) return false;
  const expected = Buffer.from(configured);
  const supplied = Buffer.from(header.slice("Bearer ".length));
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
};

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 401 });
  }
  if (!isAgentAccessEnabled()) {
    return NextResponse.json({ expiredCount: 0, disabled: true });
  }
  try {
    return NextResponse.json({ expiredCount: await expireDueAgentMandates() });
  } catch (error) {
    console.error("[agent_mandate_expiration] execution=failed", { error });
    return NextResponse.json({ error: "Expiration des mandats impossible." }, { status: 500 });
  }
}
