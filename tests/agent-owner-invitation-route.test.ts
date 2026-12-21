import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createIntent: vi.fn(),
  createInvitation: vi.fn(),
  finalizeInvitation: vi.fn(),
  getUserList: vi.fn(),
  revokeInvitation: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: vi.fn(async () => ({
    users: { getUserList: mocks.getUserList },
    invitations: { createInvitation: mocks.createInvitation },
  })),
}));

vi.mock("@/lib/clerk-access/service", () => ({
  getCurrentUserAccessProfile: vi.fn(async () => ({
    clerkUser: { id: "admin-user" },
    userAccess: {
      role: "admin",
      status: "active",
      workspaceId: "klique-os",
    },
  })),
}));

vi.mock("@/lib/agents/invitation-tokens", () => ({
  createAgentInvitationToken: () => ({
    token: "acceptance-token",
    tokenHash: "hashed-acceptance-token",
  }),
}));

vi.mock("@/lib/agents/repository", () => ({
  createAdminOwnerInvitationIntent: mocks.createIntent,
  finalizeAdminOwnerInvitation: mocks.finalizeInvitation,
  revokeAdminOwnerInvitation: mocks.revokeInvitation,
}));

vi.mock("@/lib/transactional-email/service", () => ({
  sendTransactionalEmail: mocks.sendEmail,
}));

import { POST } from "@/app/api/admin/agent-agencies/[agencyId]/owner-invitation/route";

const agencyId = "11111111-1111-4111-8111-111111111111";
const request = () => new Request(
  `https://app.klique.ch/api/admin/agent-agencies/${agencyId}/owner-invitation`,
  {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.test" }),
  },
);

const params = { params: Promise.resolve({ agencyId }) };

describe("Admin Agent Owner invitation route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createIntent.mockResolvedValue({
      invitationId: "21111111-1111-4111-8111-111111111111",
      agencyName: "Pilot Agency",
    });
    mocks.sendEmail.mockResolvedValue({ provider: "brevo", messageId: "message-id" });
  });

  it("sends a tokenized explicit acceptance link to an existing verified Clerk user", async () => {
    mocks.getUserList.mockResolvedValue({
      data: [{
        id: "existing-user",
        emailAddresses: [{
          emailAddress: "owner@example.test",
          verification: { status: "verified" },
        }],
      }],
    });

    const response = await POST(request(), params);

    expect(response.status).toBe(201);
    expect(mocks.createIntent).toHaveBeenCalledWith(
      "klique-os",
      agencyId,
      "admin-user",
      "owner@example.test",
      expect.objectContaining({
        acceptanceTokenHash: "hashed-acceptance-token",
      }),
    );
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining("token=acceptance-token"),
    }));
    expect(mocks.createInvitation).not.toHaveBeenCalled();
    expect(mocks.finalizeInvitation).not.toHaveBeenCalled();
  });

  it("refuses an existing Clerk user whose matching email is not verified", async () => {
    mocks.getUserList.mockResolvedValue({
      data: [{
        id: "existing-user",
        emailAddresses: [{
          emailAddress: "owner@example.test",
          verification: { status: "unverified" },
        }],
      }],
    });

    const response = await POST(request(), params);

    expect(response.status).toBe(500);
    expect(mocks.createIntent).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.createInvitation).not.toHaveBeenCalled();
  });

  it("keeps the Clerk invitation flow for a new user", async () => {
    mocks.getUserList.mockResolvedValue({ data: [] });
    mocks.createInvitation.mockResolvedValue({ id: "clerk-invitation" });

    const response = await POST(request(), params);

    expect(response.status).toBe(201);
    expect(mocks.createIntent).toHaveBeenCalledWith(
      "klique-os",
      agencyId,
      "admin-user",
      "owner@example.test",
    );
    expect(mocks.createInvitation).toHaveBeenCalledOnce();
    expect(mocks.finalizeInvitation).toHaveBeenCalledOnce();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
