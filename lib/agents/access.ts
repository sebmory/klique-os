import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import type { AgentAccessContext, AgentPermission } from "./domain";
import { assertAgentPermission } from "./domain";
import { getAgentAccessContext } from "./repository";

export type AuthenticatedAgentRequest = {
  clerkUserId: string;
  context: AgentAccessContext;
};

export const requireAgentRequest = async (
  request: Request,
  permission: AgentPermission,
): Promise<AuthenticatedAgentRequest> => {
  const profile = await getCurrentUserAccessProfile(request);
  if (!profile) throw new Error("Unauthorized");
  const requestedAgencyId = request.headers.get("x-klique-agent-agency-id");
  const context = await getAgentAccessContext(profile.clerkUser.id, requestedAgencyId);
  if (!context) throw new Error("Forbidden");
  assertAgentPermission(context, permission);
  return { clerkUserId: profile.clerkUser.id, context };
};

export const agentErrorStatus = (error: unknown): number => {
  if (!(error instanceof Error)) return 500;
  if (error.message === "Unauthorized") return 401;
  if (error.message === "Forbidden") return 403;
  return 500;
};
