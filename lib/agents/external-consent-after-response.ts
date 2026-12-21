import { after } from "next/server";
import { processExternalConsentDeliveries } from "./external-consent-delivery";
import { isAgentAccessEnabled } from "./fixtures";

type ExternalConsentAfterResponseDependencies = {
  enabled?: () => boolean;
  schedule?: (task: () => Promise<void>) => void;
  process?: typeof processExternalConsentDeliveries;
};

export const scheduleExternalConsentDeliveryAfterResponse = (
  dependencies: ExternalConsentAfterResponseDependencies = {},
): void => {
  const enabled = dependencies.enabled ?? isAgentAccessEnabled;
  if (!enabled()) return;
  const schedule = dependencies.schedule ?? after;
  const processDeliveries = dependencies.process ?? processExternalConsentDeliveries;

  schedule(async () => {
    if (!enabled()) return;
    try {
      const result = await processDeliveries({ batchSize: 1 });
      console.info(
        [
          "[agent_external_consent_delivery]",
          "source=after_response",
          `claimed=${result.claimed}`,
          `sent=${result.sent}`,
          `failed=${result.failed}`,
        ].join(" "),
      );
    } catch {
      console.warn(
        "[agent_external_consent_delivery] source=after_response execution=failed",
      );
    }
  });
};
