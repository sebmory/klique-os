import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createChallenge: vi.fn(),
  scheduleDelivery: vi.fn(),
}));

vi.mock("@/lib/agents/access", () => ({
  agentErrorStatus: () => 500,
  requireAgentRequest: vi.fn(async () => ({
    clerkUserId: "user_agent_owner",
    context: {
      agency: {
        id: "11111111-1111-4111-8111-111111111111",
        workspaceId: "klique-os",
      },
    },
  })),
}));

vi.mock("@/lib/agents/repository", () => ({
  createExternalConsentChallenge: mocks.createChallenge,
}));

vi.mock("@/lib/agents/external-consent-delivery", () => ({
  getExternalConsentDeliveryStatus: vi.fn(),
}));

vi.mock("@/lib/agents/external-consent-after-response", () => ({
  scheduleExternalConsentDeliveryAfterResponse: mocks.scheduleDelivery,
}));

import { POST } from "@/app/api/agent/mandates/[mandateId]/external-consent/route";

const request = () => new Request(
  "https://app.klique.ch/api/agent/mandates/61111111-1111-4111-8111-111111111111/external-consent",
  {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "athlete@example.test" }),
  },
);

describe("Agent external consent route", () => {
  beforeEach(() => {
    mocks.createChallenge.mockReset();
    mocks.scheduleDelivery.mockReset();
  });

  it("schedules immediate delivery only after the challenge transaction succeeds", async () => {
    mocks.createChallenge.mockResolvedValue(
      "71111111-1111-4111-8111-111111111111",
    );

    const response = await POST(request(), {
      params: Promise.resolve({
        mandateId: "61111111-1111-4111-8111-111111111111",
      }),
    });

    expect(response.status).toBe(201);
    expect(mocks.createChallenge).toHaveBeenCalledOnce();
    expect(mocks.scheduleDelivery).toHaveBeenCalledOnce();
    expect(
      mocks.createChallenge.mock.invocationCallOrder[0],
    ).toBeLessThan(mocks.scheduleDelivery.mock.invocationCallOrder[0]);
  });

  it("does not schedule delivery when the transaction fails", async () => {
    mocks.createChallenge.mockRejectedValue(new Error("External mandate not found"));

    const response = await POST(request(), {
      params: Promise.resolve({
        mandateId: "61111111-1111-4111-8111-111111111111",
      }),
    });

    expect(response.status).toBe(404);
    expect(mocks.scheduleDelivery).not.toHaveBeenCalled();
  });
});
