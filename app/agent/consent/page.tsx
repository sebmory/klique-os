import { ExternalAgentConsent } from "@/components/agent/ExternalAgentConsent";

export default async function ExternalAgentConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] ?? "" : params.token ?? "";
  return <ExternalAgentConsent token={token} />;
}
