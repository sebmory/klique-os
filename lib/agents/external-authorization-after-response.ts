import { after } from "next/server";
import { isAgentAccessEnabled } from "./fixtures";
import { processExternalAuthorizationDeliveries } from "./external-authorization-delivery";

export const scheduleExternalAuthorizationDeliveryAfterResponse = (
  dependencies: {
    enabled?: () => boolean;
    schedule?: (task: () => Promise<void>) => void;
    process?: typeof processExternalAuthorizationDeliveries;
  } = {},
): void => {
  const enabled = dependencies.enabled ?? isAgentAccessEnabled;
  if (!enabled()) return;
  const schedule = dependencies.schedule ?? after;
  const processDeliveries = dependencies.process ?? processExternalAuthorizationDeliveries;
  schedule(async () => {
    if (!enabled()) return;
    try {
      const result = await processDeliveries({ batchSize: 3 });
      console.info(
        `[agent_external_authorization_delivery] source=after_response claimed=${result.claimed} sent=${result.sent} failed=${result.failed}`,
      );
    } catch {
      console.warn("[agent_external_authorization_delivery] source=after_response execution=failed");
    }
  });
};
