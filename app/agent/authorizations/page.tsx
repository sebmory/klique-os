import { ExternalAuthorizationManager } from "@/components/agent/ExternalAuthorizationManager";

export default async function ExternalAuthorizationPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] ?? "" : params.token ?? "";
  return <ExternalAuthorizationManager token={token} />;
}
