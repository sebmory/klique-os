import { PermissionExtensionDecision } from "@/components/agent/PermissionExtensionDecision";

export default async function PermissionExtensionPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] ?? "" : params.token ?? "";
  return <PermissionExtensionDecision token={token} />;
}
