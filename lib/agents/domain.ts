export const agentRoles = ["owner", "admin", "agent", "analyst"] as const;
export type AgentRole = (typeof agentRoles)[number];

export const agentPermissions = [
  "agency_manage",
  "members_manage",
  "portfolio_read",
  "portfolio_manage",
  "notes_read",
  "notes_manage",
  "passport_read",
  "analytics_read",
] as const;
export type AgentPermission = (typeof agentPermissions)[number];

export type AgentMembershipStatus = "active" | "suspended" | "revoked";
export type AgentAgencyStatus = "draft" | "active" | "suspended" | "archived";
export type AgentAgencyDirectoryVisibility = "public" | "private";
export type AgentAthleteIdentityKind = "klique" | "external";
export type AgentPortfolioStatus = "prospect" | "pending_mandate" | "represented" | "former";

export const agentMandatePermissions = [
  "profile",
  "statistics",
  "media",
  "contact",
  "availability",
  "documents",
  "exports",
  "third_party_presentation",
] as const;
export type AgentMandatePermission = (typeof agentMandatePermissions)[number];
export type AgentMandateStatus = "requested" | "active" | "refused" | "suspended" | "expired" | "revoked";
export type AgentMandateActor = "agency" | "athlete" | "guardian" | "admin" | "system";

export type AgentAgency = {
  id: string;
  workspaceId: string;
  displayName: string;
  legalName: string;
  agencyKind: "independent" | "structured";
  logoUrl: string | null;
  contactEmail: string;
  phone: string;
  website: string;
  presentation: string;
  sports: string[];
  countries: string[];
  licences: Array<{ label: string; value: string }>;
  socialLinks: Array<{ label: string; url: string }>;
  athleteQuota: number | null;
  externalAthleteQuota: number | null;
  directoryVisibility: AgentAgencyDirectoryVisibility;
  status: AgentAgencyStatus;
};

export type AgentMembership = {
  id: string;
  workspaceId: string;
  agencyId: string;
  clerkUserId: string;
  role: AgentRole;
  status: AgentMembershipStatus;
  permissions: AgentPermission[];
};

export type AgentAccessContext = {
  agency: AgentAgency;
  membership: AgentMembership;
};

export type AgentPortfolioAthlete = {
  portfolioEntryId: string;
  athleteIdentityId: string;
  identityKind: AgentAthleteIdentityKind;
  kliqueAthleteId: string | null;
  displayName: string;
  sport: string;
  clubTeam: string;
  positionDiscipline: string;
  portraitUrl: string | null;
  availability: string;
  shortPresentation?: string;
  nextDeadline: string | null;
  status: AgentPortfolioStatus;
  evidenceLevel: "declared" | "verified" | "official";
  passportAccess: "none" | "member_private" | "agency_funded_pending" | "agency_funded";
  profileVersion: number | null;
  country: string;
  birthDate?: string | null;
  heightCm?: number | null;
  keyStatistics?: Array<{ label: string; value: string }>;
  mandateStatus: AgentMandateStatus | null;
  mandateEndsOn?: string | null;
  passportComplete: boolean;
  updatedAt: string | null;
};

export type AgentCollaborator = {
  membershipId: string;
  displayName: string;
  email: string;
  role: AgentRole;
  status: AgentMembershipStatus;
};

export type AgentPrivateNote = {
  id: string;
  athleteIdentityId: string;
  body: string;
  authorClerkUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type AgentDashboard = {
  representedCount: number;
  pendingMandateCount: number;
  externalCount: number;
  incompleteCount: number;
  athleteQuotaUsed: number;
  athleteQuotaAvailable: number | null;
  expiringIn30Days: number;
  expiringIn60Days: number;
  expiringIn90Days: number;
  availableCount: number;
  recentlyUpdatedCount: number;
  upcomingDeadlines: Array<{
    athlete: AgentPortfolioAthlete;
    date: string;
    nature: "sporting_follow_up" | "mandate_end";
  }>;
  recentPerformances: Array<{
    athleteIdentityId: string;
    athleteName: string;
    summary: string;
    occurredOn: string;
    source: string;
  }>;
};

export const isAgentAthleteAvailable = (availability: string): boolean => {
  const normalized = availability.trim().toLocaleLowerCase("fr");
  return normalized.includes("disponible") && !normalized.includes("indisponible");
};

export type AgentAdminOverview = {
  agencyCount: number;
  activeCollaboratorCount: number;
  configuredAthleteQuota: number;
  portfolioCount: number;
  activeMandateCount: number;
  pendingRequestCount: number;
  reconciliationIncidentCount: number;
};

export type AgentMandate = {
  id: string;
  workspaceId: string;
  agencyId: string;
  athleteIdentityId: string;
  athleteName: string;
  athleteIdentityKind: AgentAthleteIdentityKind;
  initiatedByType: "agency" | "athlete";
  status: AgentMandateStatus;
  startsOn: string | null;
  endsOn: string | null;
  sportScope: string[];
  territoryScope: string[];
  permissions: AgentMandatePermission[];
  minorStatus: "adult" | "minor" | "unknown";
  platformRelationAcceptedAt: string | null;
  legalContractStatus: "not_recorded" | "declared_external" | "verified_external" | "ended";
  currentConsentVersion: number | null;
  consentVerified: boolean;
  guardianVerified: boolean;
  externalIdentityVerified: boolean;
  requestedAt: string;
  updatedAt: string;
};

export type AgentMandateAccessDecision = {
  allowed: boolean;
  reason:
    | "allowed"
    | "collaborator_forbidden"
    | "mandate_inactive"
    | "not_started"
    | "expired"
    | "permission_missing"
    | "consent_missing"
    | "guardian_missing"
    | "identity_unverified";
};

const rolePermissions: Record<AgentRole, AgentPermission[]> = {
  owner: [...agentPermissions],
  admin: [...agentPermissions],
  agent: [
    "portfolio_read",
    "portfolio_manage",
    "notes_read",
    "notes_manage",
    "passport_read",
    "analytics_read",
  ],
  analyst: ["portfolio_read", "notes_read", "passport_read", "analytics_read"],
};

export const resolveAgentPermissions = (
  role: AgentRole,
  overrides: Partial<Record<AgentPermission, boolean>> = {},
): AgentPermission[] => rolePermissions[role].filter((permission) => overrides[permission] !== false)
  .concat(
    agentPermissions.filter((permission) =>
      overrides[permission] === true && !rolePermissions[role].includes(permission)),
  );

export const hasAgentPermission = (
  context: AgentAccessContext,
  permission: AgentPermission,
): boolean =>
  context.agency.status === "active"
  && context.membership.status === "active"
  && context.membership.permissions.includes(permission);

export const assertAgentPermission = (
  context: AgentAccessContext,
  permission: AgentPermission,
): void => {
  if (!hasAgentPermission(context, permission)) {
    throw new Error("Forbidden");
  }
};

export const canReadPrivateKliqueData = (): false => false;

export const buildAgencyFundedPassportPreparation = (
  athlete: AgentPortfolioAthlete,
): AgentPortfolioAthlete["passportAccess"] => {
  if (athlete.identityKind === "klique") {
    return "member_private";
  }
  return athlete.passportAccess === "agency_funded" ? "agency_funded" : "agency_funded_pending";
};

export const hasAgencyQuotaCapacity = (
  quota: number | null,
  activeCount: number,
): boolean => quota === null || activeCount < quota;

export const canTransitionMandate = (
  from: AgentMandateStatus,
  to: AgentMandateStatus,
): boolean => ({
  requested: ["active", "refused", "revoked"],
  active: ["suspended", "expired", "revoked"],
  suspended: ["active", "expired", "revoked"],
  refused: [],
  expired: [],
  revoked: [],
}[from] as AgentMandateStatus[]).includes(to);

export const evaluateMandateAccess = ({
  context,
  mandate,
  permission,
  now = new Date(),
}: {
  context: AgentAccessContext;
  mandate: AgentMandate;
  permission: AgentMandatePermission;
  now?: Date;
}): AgentMandateAccessDecision => {
  const passportPermissionRequired = [
    "profile",
    "statistics",
    "media",
    "documents",
    "exports",
    "third_party_presentation",
  ].includes(permission);
  if (!hasAgentPermission(context, passportPermissionRequired ? "passport_read" : "portfolio_read")) {
    return { allowed: false, reason: "collaborator_forbidden" };
  }
  if (mandate.status !== "active") return { allowed: false, reason: "mandate_inactive" };
  const today = now.toISOString().slice(0, 10);
  if (mandate.startsOn && mandate.startsOn > today) return { allowed: false, reason: "not_started" };
  if (mandate.endsOn && mandate.endsOn < today) return { allowed: false, reason: "expired" };
  if (!mandate.permissions.includes(permission)) return { allowed: false, reason: "permission_missing" };
  if (!mandate.consentVerified) return { allowed: false, reason: "consent_missing" };
  if (mandate.minorStatus === "minor" && !mandate.guardianVerified) {
    return { allowed: false, reason: "guardian_missing" };
  }
  if (mandate.athleteIdentityKind === "external" && !mandate.externalIdentityVerified) {
    return { allowed: false, reason: "identity_unverified" };
  }
  return { allowed: true, reason: "allowed" };
};
