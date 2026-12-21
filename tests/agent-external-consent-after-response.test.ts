import { describe, expect, it, vi } from "vitest";
import { scheduleExternalConsentDeliveryAfterResponse } from "@/lib/agents/external-consent-after-response";

describe("Agent external consent delivery after response", () => {
  it("does not schedule work while Agent access is disabled", () => {
    const schedule = vi.fn();

    scheduleExternalConsentDeliveryAfterResponse({
      enabled: () => false,
      schedule,
      process: vi.fn(),
    });

    expect(schedule).not.toHaveBeenCalled();
  });

  it("rechecks activation and contains processor failures without logging details", async () => {
    let enabled = true;
    let task: (() => Promise<void>) | null = null;
    const process = vi.fn().mockRejectedValue(new Error("private delivery detail"));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    scheduleExternalConsentDeliveryAfterResponse({
      enabled: () => enabled,
      schedule: (scheduledTask) => {
        task = scheduledTask;
      },
      process,
    });

    expect(task).not.toBeNull();
    await expect(task!()).resolves.toBeUndefined();
    expect(warning).toHaveBeenCalledWith(
      "[agent_external_consent_delivery] source=after_response execution=failed",
    );
    expect(warning).not.toHaveBeenCalledWith(
      expect.stringContaining("private delivery detail"),
    );
    expect(process).toHaveBeenCalledWith({ batchSize: 1 });

    enabled = false;
    process.mockClear();
    await expect(task!()).resolves.toBeUndefined();
    expect(process).not.toHaveBeenCalled();

    warning.mockRestore();
  });
});
