import { after } from "next/server";
import { isAgentAccessEnabled } from "./fixtures";
import { processPermissionExtensionDeliveries } from "./permission-extension-delivery";

export const schedulePermissionExtensionDeliveryAfterResponse = (
  dependencies: {
    enabled?: () => boolean;
    schedule?: (task: () => Promise<void>) => void;
    process?: typeof processPermissionExtensionDeliveries;
  } = {},
): void => {
  const enabled = dependencies.enabled ?? isAgentAccessEnabled;
  if (!enabled()) return;
  const schedule = dependencies.schedule ?? after;
  const processDeliveries = dependencies.process ?? processPermissionExtensionDeliveries;
  schedule(async () => {
    if (!enabled()) return;
    try {
      const result = await processDeliveries({ batchSize: 1 });
      console.info(
        `[agent_permission_extension_delivery] source=after_response claimed=${result.claimed} sent=${result.sent} failed=${result.failed}`,
      );
    } catch {
      console.warn("[agent_permission_extension_delivery] source=after_response execution=failed");
    }
  });
};
