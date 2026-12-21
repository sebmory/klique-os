import { describe, expect, it } from "vitest";
import type { AgentAccessContext, AgentPortfolioAthlete } from "@/lib/agents/domain";
import {
  buildAgencyFundedPassportPreparation,
  canReadPrivateKliqueData,
  evaluateMandateAccess,
  hasAgencyQuotaCapacity,
  hasAgentPermission,
  isAgentAthleteAvailable,
  resolveAgentPermissions,
} from "@/lib/agents/domain";
import type { AgentMandate } from "@/lib/agents/domain";

const buildContext = (
  role: AgentAccessContext["membership"]["role"],
  membershipStatus: AgentAccessContext["membership"]["status"] = "active",
  agencyStatus: AgentAccessContext["agency"]["status"] = "active",
): AgentAccessContext => ({
  agency: {
    id: "agency-a",
    workspaceId: "klique-os",
    displayName: "Agency A",
    legalName: "",
    agencyKind: "structured",
    logoUrl: null,
    contactEmail: "agency-a@example.test",
    phone: "",
    website: "",
    presentation: "",
    sports: ["Basketball"],
    countries: ["Suisse"],
    licences: [],
    socialLinks: [],
    athleteQuota: null,
    externalAthleteQuota: null,
    directoryVisibility: "public",
    status: agencyStatus,
  },
  membership: {
    id: "membership-a",
    workspaceId: "klique-os",
    agencyId: "agency-a",
    clerkUserId: "user-a",
    role,
    status: membershipStatus,
    permissions: resolveAgentPermissions(role),
  },
});

const externalAthlete: AgentPortfolioAthlete = {
  portfolioEntryId: "portfolio-a",
  athleteIdentityId: "identity-a",
  identityKind: "external",
  kliqueAthleteId: null,
  displayName: "Athlète fictive",
  sport: "Basketball",
  clubTeam: "",
  positionDiscipline: "",
  portraitUrl: null,
  availability: "",
  nextDeadline: null,
  status: "prospect",
  evidenceLevel: "declared",
  passportAccess: "none",
  profileVersion: 1,
  country: "Suisse",
  mandateStatus: null,
  passportComplete: false,
  updatedAt: null,
};

const activeMandate: AgentMandate = {
  id: "mandate-a",
  workspaceId: "klique-os",
  agencyId: "agency-a",
  athleteIdentityId: "identity-a",
  athleteName: "Athlète fictive",
  athleteIdentityKind: "klique",
  initiatedByType: "agency",
  status: "active",
  startsOn: "2026-01-01",
  endsOn: "2027-12-31",
  sportScope: ["Basketball"],
  territoryScope: ["Suisse"],
  permissions: ["profile", "statistics", "availability"],
  minorStatus: "adult",
  platformRelationAcceptedAt: "2026-01-01T10:00:00.000Z",
  legalContractStatus: "not_recorded",
  currentConsentVersion: 1,
  consentVerified: true,
  guardianVerified: false,
  externalIdentityVerified: false,
  requestedAt: "2025-12-20T10:00:00.000Z",
  updatedAt: "2026-01-01T10:00:00.000Z",
};

describe("Agent permissions", () => {
  it("keeps analyst access read-only", () => {
    const permissions = resolveAgentPermissions("analyst");
    expect(permissions).toContain("portfolio_read");
    expect(permissions).toContain("passport_read");
    expect(permissions).not.toContain("portfolio_manage");
    expect(permissions).not.toContain("members_manage");
  });

  it("supports explicit permission overrides without changing the role", () => {
    const permissions = resolveAgentPermissions("agent", {
      portfolio_manage: false,
      members_manage: true,
    });
    expect(permissions).not.toContain("portfolio_manage");
    expect(permissions).toContain("members_manage");
  });

  it("revokes all effective permissions when the agency or collaborator is inactive", () => {
    expect(hasAgentPermission(buildContext("owner", "suspended"), "agency_manage")).toBe(false);
    expect(hasAgentPermission(buildContext("owner", "active", "suspended"), "agency_manage")).toBe(false);
  });
});

describe("Agent athlete boundaries", () => {
  it("never derives private KLIQUE access from a portfolio entry", () => {
    expect(canReadPrivateKliqueData()).toBe(false);
  });

  it("prepares a separate agency-funded Passport for an external identity", () => {
    expect(buildAgencyFundedPassportPreparation(externalAthlete)).toBe("agency_funded_pending");
  });

  it("denies access without an active mandate or with a revoked mandate", () => {
    expect(evaluateMandateAccess({
      context: buildContext("agent"),
      mandate: { ...activeMandate, status: "requested" },
      permission: "profile",
    })).toEqual({ allowed: false, reason: "mandate_inactive" });
    expect(evaluateMandateAccess({
      context: buildContext("agent"),
      mandate: { ...activeMandate, status: "revoked" },
      permission: "profile",
    })).toEqual({ allowed: false, reason: "mandate_inactive" });
  });

  it("enforces partial permissions and export protection", () => {
    expect(evaluateMandateAccess({
      context: buildContext("agent"),
      mandate: activeMandate,
      permission: "statistics",
    }).allowed).toBe(true);
    expect(evaluateMandateAccess({
      context: buildContext("agent"),
      mandate: activeMandate,
      permission: "exports",
    })).toEqual({ allowed: false, reason: "permission_missing" });
  });

  it("keeps digital access independent from the external legal contract status", () => {
    expect(activeMandate.legalContractStatus).toBe("not_recorded");
    expect(evaluateMandateAccess({
      context: buildContext("agent"),
      mandate: activeMandate,
      permission: "profile",
    }).allowed).toBe(true);
  });

  it("denies expired mandates before any asynchronous cleanup", () => {
    expect(evaluateMandateAccess({
      context: buildContext("agent"),
      mandate: { ...activeMandate, endsOn: "2026-06-30" },
      permission: "profile",
      now: new Date("2026-12-16T12:00:00.000Z"),
    })).toEqual({ allowed: false, reason: "expired" });
  });

  it("requires verified guardian consent for minors", () => {
    expect(evaluateMandateAccess({
      context: buildContext("agent"),
      mandate: { ...activeMandate, minorStatus: "minor", guardianVerified: false },
      permission: "profile",
    })).toEqual({ allowed: false, reason: "guardian_missing" });
  });

  it("requires identity verification for external athletes", () => {
    expect(evaluateMandateAccess({
      context: buildContext("agent"),
      mandate: {
        ...activeMandate,
        athleteIdentityKind: "external",
        externalIdentityVerified: false,
      },
      permission: "profile",
    })).toEqual({ allowed: false, reason: "identity_unverified" });
  });

  it("enforces finite quotas while keeping explicit unlimited quotas", () => {
    expect(hasAgencyQuotaCapacity(3, 2)).toBe(true);
    expect(hasAgencyQuotaCapacity(3, 3)).toBe(false);
    expect(hasAgencyQuotaCapacity(null, 300)).toBe(true);
  });

  it("counts explicit availability without matching unavailable wording", () => {
    expect(isAgentAthleteAvailable("Disponible à partir de juillet 2027")).toBe(true);
    expect(isAgentAthleteAvailable("Actuellement indisponible")).toBe(false);
    expect(isAgentAthleteAvailable("Sous contrat jusqu’en juin 2027")).toBe(false);
  });
});
