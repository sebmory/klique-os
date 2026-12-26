import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequest: vi.fn(),
  decideRequest: vi.fn(),
}));

vi.mock("@/lib/agents/permission-extensions", () => ({
  getPublicPermissionExtensionRequest: mocks.getRequest,
  decidePermissionExtensionRequest: mocks.decideRequest,
}));

import {
  GET,
  POST,
} from "@/app/api/public/agent-permission-extensions/route";

const token = "local-one-use-token";
const tokenHash = createHash("sha256").update(token).digest("hex");

describe("public permission extension flow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getRequest.mockResolvedValue({
      requestId: "11111111-1111-4111-8111-111111111111",
      athleteName: "Lucas Mercier",
      agencyName: "Pilot Agency",
      agencyLegalName: "",
      agencyContactEmail: "agency@example.test",
      agencyPhone: "",
      agencyWebsite: "",
      agencyLogoUrl: null,
      currentPermissions: ["profile"],
      requestedPermissions: ["exports"],
      message: "",
      minorStatus: "adult",
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    mocks.decideRequest.mockResolvedValue({
      status: "accepted",
      acceptedPermissions: ["exports"],
      refusedPermissions: [],
    });
  });

  it("verifies the hashed token without returning it", async () => {
    const response = await GET(new Request(
      `http://localhost/api/public/agent-permission-extensions?token=${token}`,
    ));

    expect(response.status).toBe(200);
    expect(mocks.getRequest).toHaveBeenCalledWith(tokenHash);
    const payload = await response.json();
    expect(payload.summary.requestedPermissions).toEqual(["exports"]);
    expect(JSON.stringify(payload)).not.toContain(token);
  });

  it("accepts exports through the same one-use token hash", async () => {
    const response = await POST(new Request(
      "http://localhost/api/public/agent-permission-extensions",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token,
          signerName: "Lucas Mercier",
          decisions: { exports: "accepted" },
        }),
      },
    ));

    expect(response.status).toBe(200);
    expect(mocks.decideRequest).toHaveBeenCalledWith(tokenHash, {
      signerName: "Lucas Mercier",
      decisions: { exports: "accepted" },
    });
    await expect(response.json()).resolves.toEqual({
      ok: true,
      status: "accepted",
      acceptedPermissions: ["exports"],
      refusedPermissions: [],
    });
  });
});
