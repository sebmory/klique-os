import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getConsentSummary: vi.fn(),
  acceptConsent: vi.fn(),
  refuseConsent: vi.fn(),
  getAuthorizationSummary: vi.fn(),
  withdrawAuthorization: vi.fn(),
  requestAuthorizationLink: vi.fn(),
  sendManagementLink: vi.fn(),
  scheduleDelivery: vi.fn(),
}));

vi.mock("@/lib/agents/repository", () => ({
  getExternalConsentSummary: mocks.getConsentSummary,
  acceptExternalConsent: mocks.acceptConsent,
}));

vi.mock("@/lib/agents/external-authorization", () => ({
  refuseExternalConsent: mocks.refuseConsent,
  getExternalAuthorizationSummary: mocks.getAuthorizationSummary,
  withdrawExternalAuthorization: mocks.withdrawAuthorization,
  requestExternalAuthorizationLink: mocks.requestAuthorizationLink,
  sendExternalAuthorizationManagementLink: mocks.sendManagementLink,
}));

vi.mock("@/lib/agents/external-authorization-after-response", () => ({
  scheduleExternalAuthorizationDeliveryAfterResponse: mocks.scheduleDelivery,
}));

import {
  GET as getConsent,
  POST as decideConsent,
} from "@/app/api/public/agent-consent/route";
import {
  GET as getAuthorizations,
  PATCH as withdrawAuthorizations,
  POST as renewAuthorizations,
} from "@/app/api/public/agent-authorizations/route";
import { POST as sendAgencyManagementLink } from "@/app/api/agent/mandates/[mandateId]/authorization-link/route";

vi.mock("@/lib/agents/access", () => ({
  agentErrorStatus: () => 403,
  requireAgentRequest: vi.fn().mockResolvedValue({
    clerkUserId: "user_agent",
    context: {
      agency: { id: "agency-1", workspaceId: "klique-os" },
      membership: { permissions: ["portfolio_manage"] },
    },
  }),
}));

const summary = (minorStatus: "adult" | "minor") => ({
  mandateId: "61111111-1111-4111-8111-111111111111",
  athleteName: "Camille Exemple",
  agencyName: "Horizon Agency",
  agencyLegalName: "Horizon Agency SA",
  agencyPresentation: "Accompagnement sportif.",
  agencyContactEmail: "contact@example.test",
  agencyPhone: "+41 00 000 00 00",
  agencyWebsite: "https://agency.example",
  agencyLogoUrl: null,
  sportScope: ["Basketball"],
  territoryScope: ["Suisse"],
  permissions: ["profile", "statistics"] as const,
  minorStatus,
  startsOn: "2026-12-22",
  endsOn: "2027-06-30",
  expiresAt: "2026-12-29T12:00:00.000Z",
});

describe("external Agent authorization flow", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
  });

  it.each(["adult", "minor"] as const)(
    "returns the complete %s consent context",
    async (minorStatus) => {
      mocks.getConsentSummary.mockResolvedValue(summary(minorStatus));

      const response = await getConsent(new Request(
        "https://app.klique.ch/api/public/agent-consent?token=private-token",
      ));
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload.summary).toMatchObject({
        agencyLegalName: "Horizon Agency SA",
        minorStatus,
        startsOn: "2026-12-22",
        endsOn: "2027-06-30",
      });
    },
  );

  it("accepts only the explicitly selected permissions and issues a management link", async () => {
    mocks.getConsentSummary.mockResolvedValue(summary("adult"));
    mocks.acceptConsent.mockResolvedValue({ activated: true });

    const response = await decideConsent(new Request(
      "https://app.klique.ch/api/public/agent-consent",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: "private-token",
          signerName: "Camille Exemple",
          decision: "accept",
          permissions: ["profile"],
          parentalAuthorityDeclared: false,
        }),
      },
    ));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.permissions).toEqual(["profile"]);
    expect(payload.managementUrl).toContain("/agent/authorizations?token=");
    expect(mocks.acceptConsent).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        signerName: "Camille Exemple",
        permissions: ["profile"],
        parentalAuthorityDeclared: false,
        managementTokenHash: expect.any(String),
      }),
    );
    expect(mocks.scheduleDelivery).toHaveBeenCalledOnce();
  });

  it("transmits the explicit parental-authority declaration for a minor", async () => {
    mocks.getConsentSummary.mockResolvedValue(summary("minor"));
    mocks.acceptConsent.mockResolvedValue({ activated: false });

    const response = await decideConsent(new Request(
      "https://app.klique.ch/api/public/agent-consent",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: "private-token",
          signerName: "Parent Exemple",
          decision: "accept",
          permissions: ["profile"],
          parentalAuthorityDeclared: true,
        }),
      },
    ));

    expect(response.status).toBe(200);
    expect(mocks.acceptConsent).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ parentalAuthorityDeclared: true }),
    );
  });

  it("rejects a minor acceptance without a parental-authority declaration", async () => {
    mocks.getConsentSummary.mockResolvedValue(summary("minor"));

    const response = await decideConsent(new Request(
      "https://app.klique.ch/api/public/agent-consent",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: "private-token",
          signerName: "Parent Exemple",
          decision: "accept",
          permissions: ["profile"],
          parentalAuthorityDeclared: false,
        }),
      },
    ));

    expect(response.status).toBe(400);
    expect(mocks.acceptConsent).not.toHaveBeenCalled();
    expect(mocks.scheduleDelivery).not.toHaveBeenCalled();
  });

  it("queues an agency-requested management link without accepting an email", async () => {
    mocks.sendManagementLink.mockResolvedValue(undefined);

    const response = await sendAgencyManagementLink(
      new Request("https://app.klique.ch/api/agent/mandates/mandate-1/authorization-link", {
        method: "POST",
      }),
      { params: Promise.resolve({ mandateId: "mandate-1" }) },
    );

    expect(response.status).toBe(202);
    expect(mocks.sendManagementLink).toHaveBeenCalledWith(
      expect.any(Object),
      "user_agent",
      expect.objectContaining({
        mandateId: "mandate-1",
        tokenHash: expect.any(String),
      }),
    );
    expect(mocks.sendManagementLink.mock.calls[0]?.[2]).not.toHaveProperty("email");
    expect(mocks.scheduleDelivery).toHaveBeenCalledOnce();
  });

  it("records an explicit refusal without granting permissions", async () => {
    mocks.refuseConsent.mockResolvedValue({ agencyName: "Horizon Agency" });

    const response = await decideConsent(new Request(
      "https://app.klique.ch/api/public/agent-consent",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: "private-token",
          signerName: "Camille Exemple",
          decision: "refuse",
        }),
      },
    ));

    expect(response.status).toBe(200);
    expect(mocks.refuseConsent).toHaveBeenCalledOnce();
    expect(mocks.acceptConsent).not.toHaveBeenCalled();
    expect(mocks.scheduleDelivery).toHaveBeenCalledOnce();
  });

  it("rejects an expired management link", async () => {
    mocks.getAuthorizationSummary.mockResolvedValue(null);

    const response = await getAuthorizations(new Request(
      "https://app.klique.ch/api/public/agent-authorizations?token=expired-token",
    ));

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      message: expect.stringContaining("expiré"),
    });
  });

  it("withdraws selected permissions and rotates the single-use link", async () => {
    mocks.withdrawAuthorization.mockResolvedValue({
      agencyName: "Horizon Agency",
      removedPermissions: ["statistics"],
      remainingPermissions: ["profile"],
      fullyRevoked: false,
    });

    const response = await withdrawAuthorizations(new Request(
      "https://app.klique.ch/api/public/agent-authorizations",
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: "private-token",
          remainingPermissions: ["profile"],
        }),
      },
    ));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.managementUrl).toContain("/agent/authorizations?token=");
    expect(mocks.withdrawAuthorization).toHaveBeenCalledWith(
      expect.any(String),
      ["profile"],
      expect.objectContaining({ tokenHash: expect.any(String) }),
    );
  });

  it("withdraws every permission without issuing another link", async () => {
    mocks.withdrawAuthorization.mockResolvedValue({
      agencyName: "Horizon Agency",
      removedPermissions: ["profile", "statistics"],
      remainingPermissions: [],
      fullyRevoked: true,
    });

    const response = await withdrawAuthorizations(new Request(
      "https://app.klique.ch/api/public/agent-authorizations",
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "private-token", remainingPermissions: [] }),
      },
    ));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.managementUrl).toBeNull();
    expect(mocks.withdrawAuthorization).toHaveBeenCalledWith(
      expect.any(String),
      [],
      undefined,
    );
  });

  it("rejects double use of a consumed management link", async () => {
    mocks.withdrawAuthorization.mockRejectedValue(
      new Error("External authorization update conflict"),
    );

    const response = await withdrawAuthorizations(new Request(
      "https://app.klique.ch/api/public/agent-authorizations",
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "used-token", remainingPermissions: [] }),
      },
    ));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      message: expect.stringContaining("déjà été utilisé"),
    });
  });

  it("renews links without exposing whether the email matched", async () => {
    mocks.requestAuthorizationLink.mockResolvedValue(undefined);

    const response = await renewAuthorizations(new Request(
      "https://app.klique.ch/api/public/agent-authorizations",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "192.0.2.1",
        },
        body: JSON.stringify({
          token: "expired-token",
          email: "athlete@example.test",
        }),
      },
    ));

    expect(response.status).toBe(202);
    expect(mocks.requestAuthorizationLink).toHaveBeenCalledWith(
      expect.objectContaining({
        previousTokenHash: expect.any(String),
        requestKeyHash: expect.any(String),
        tokenHash: expect.any(String),
      }),
    );
  });
});
