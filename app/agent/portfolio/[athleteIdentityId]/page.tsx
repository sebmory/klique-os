import { AgentWorkspace } from "@/components/agent/AgentWorkspace";

export default async function AgentAthletePage({
  params,
}: {
  params: Promise<{ athleteIdentityId: string }>;
}) {
  const { athleteIdentityId } = await params;
  return <AgentWorkspace mode="athlete" athleteIdentityId={athleteIdentityId} />;
}
