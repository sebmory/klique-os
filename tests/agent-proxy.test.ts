import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  handleKliqueProxyRequest,
  isAgentAllowedRoute,
  isAgentFeatureRoute,
  isPublicPermissionExtensionRoute,
  isPublicRecruitmentDossierRoute,
  isScheduledAgentConsentDelivery,
  isScheduledAgentExternalPassportRefresh,
} from "@/proxy";

describe("Agent proxy allowlist", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows only Agent pages and Agent APIs for Agent-only access", () => {
    expect(isAgentAllowedRoute("/agent", "GET")).toBe(true);
    expect(isAgentAllowedRoute("/agent/portfolio/identity-a", "GET")).toBe(true);
    expect(isAgentAllowedRoute("/api/agent/portfolio", "POST")).toBe(true);
    expect(isAgentAllowedRoute("/api/agent/mandates/mandate-a/external-consent", "POST")).toBe(true);
    expect(isAgentAllowedRoute("/api/clerk/access", "GET")).toBe(true);
    expect(isAgentAllowedRoute("/crm/personnes", "GET")).toBe(false);
    expect(isAgentAllowedRoute("/api/admin/agent-agencies", "GET")).toBe(false);
    expect(isAgentAllowedRoute("/api/athlete/passport", "GET")).toBe(false);
  });

  it("exposes only the authenticated cron methods for delivery and refresh", () => {
    expect(isScheduledAgentConsentDelivery("/api/internal/agent-external-consent-delivery", "GET")).toBe(true);
    expect(isScheduledAgentConsentDelivery("/api/internal/agent-external-consent-delivery", "POST")).toBe(false);
    expect(isScheduledAgentExternalPassportRefresh("/api/internal/agent-external-passport-refresh", "GET")).toBe(true);
    expect(isScheduledAgentExternalPassportRefresh("/api/internal/agent-external-passport-refresh", "POST")).toBe(false);
  });

  it("allows only read-only private dossier recipient routes without an account", () => {
    expect(isPublicRecruitmentDossierRoute("/dossier/private-token", "GET")).toBe(true);
    expect(isPublicRecruitmentDossierRoute("/api/recruitment-dossiers/public/private-token/pdf", "GET")).toBe(true);
    expect(isPublicRecruitmentDossierRoute("/api/recruitment-dossiers/public/private-token/pdf", "POST")).toBe(false);
    expect(isPublicRecruitmentDossierRoute("/api/agent/dossiers", "GET")).toBe(false);
  });

  it("exposes only the permission decision page and its GET/POST API publicly", () => {
    expect(isPublicPermissionExtensionRoute("/agent/permission-request", "GET")).toBe(true);
    expect(isPublicPermissionExtensionRoute("/agent/permission-request", "POST")).toBe(false);
    expect(isPublicPermissionExtensionRoute(
      "/api/public/agent-permission-extensions",
      "GET",
    )).toBe(true);
    expect(isPublicPermissionExtensionRoute(
      "/api/public/agent-permission-extensions",
      "POST",
    )).toBe(true);
    expect(isPublicPermissionExtensionRoute(
      "/api/public/agent-permission-extensions",
      "DELETE",
    )).toBe(false);
    expect(isPublicPermissionExtensionRoute(
      "/api/public/agent-permission-extensions/other",
      "GET",
    )).toBe(false);
  });

  it("blocks every Agent surface before authentication while the feature is disabled", async () => {
    vi.stubEnv("KLIQUE_AGENT_ACCESS_ENABLED", "false");
    const protect = vi.fn();

    for (const pathname of [
      "/agent",
      "/athlete/agent",
      "/settings/agent-agencies",
      "/dossier/private-token",
      "/api/agent/portfolio",
      "/api/admin/agent-agencies",
      "/api/athlete/agent",
      "/api/public/agent-consent",
      "/api/public/agent-authorizations",
      "/agent/permission-request",
      "/api/public/agent-permission-extensions",
      "/api/recruitment-dossiers/public/private-token/pdf",
      "/api/internal/agent-mandate-expiration",
    ]) {
      expect(isAgentFeatureRoute(pathname)).toBe(true);
      const response = await handleKliqueProxyRequest(
        { protect },
        new NextRequest(`https://app.klique.ch${pathname}`),
      );
      expect(response.status).toBe(pathname.startsWith("/api/") ? 404 : 307);
    }

    expect(protect).not.toHaveBeenCalled();
  });
});
