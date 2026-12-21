import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  acceptInvitation: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: vi.fn(async () => ({
    authenticateRequest: vi.fn(async () => ({
      isAuthenticated: true,
      toAuth: () => ({ userId: "existing-user" }),
    })),
    users: { getUser: mocks.getUser },
  })),
}));

vi.mock("@/lib/agents/repository", () => ({
  acceptAgentInvitation: mocks.acceptInvitation,
}));

import { POST } from "@/app/api/agent/activate/route";

describe("Agent Owner activation route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      emailAddresses: [
        {
          emailAddress: "owner@example.test",
          verification: { status: "verified" },
        },
        {
          emailAddress: "other@example.test",
          verification: { status: "unverified" },
        },
      ],
      publicMetadata: { existingRole: "admin" },
    });
    mocks.acceptInvitation.mockResolvedValue({
      agency: { id: "11111111-1111-4111-8111-111111111111" },
    });
  });

  it("requires a POST token and forwards only verified Clerk emails", async () => {
    const response = await POST(new Request("https://app.klique.ch/api/agent/activate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "acceptance-token" }),
    }));

    expect(response.status).toBe(200);
    expect(mocks.acceptInvitation).toHaveBeenCalledWith(
      "existing-user",
      ["owner@example.test"],
      { existingRole: "admin" },
      "acceptance-token",
    );
  });
});
