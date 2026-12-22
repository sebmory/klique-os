import type {
  AgentAccessContext,
  AgentAgency,
  AgentAdminOverview,
  AgentCollaborator,
  AgentDashboard,
  AgentMandate,
  AgentMandatePermission,
  AgentPermission,
  AgentPortfolioAthlete,
  AgentPrivateNote,
  AgentRole,
} from "./domain";
import {
  agentMandatePermissions,
  assertAgentPermission,
  canTransitionMandate,
  evaluateMandateAccess,
  isAgentAthleteAvailable,
  resolveAgentPermissions,
} from "./domain";
import {
  buildFixtureDashboard,
  fixtureAgencies,
  fixtureCollaborators,
  fixtureMandates,
  fixturePortfolioByAgency,
  getFixtureAgentContext,
  isAgentAccessEnabled,
  isAgentFixturesEnabled,
} from "./fixtures";
import { loadExternalBasketballStats } from "./external-basketball";
import {
  agentDateTimestamp,
  compareAgentDates,
  compareAgentDatesDescending,
  isValidAgentDate,
  normalizeAgentDate,
} from "./dates";
import { hashAgentInvitationToken } from "./invitation-tokens";
import { getAgentSql } from "./postgres";
import { normalizeAgentUrl } from "./urls";
import { hasValidAgentPermissionDependencies } from "./permission-descriptions";

const getSql = getAgentSql;

const asString = (value: unknown): string => typeof value === "string" ? value : String(value ?? "");
const asNullableString = (value: unknown): string | null => {
  const result = asString(value).trim();
  return result ? result : null;
};
const asNullableDateString = (value: unknown, field: string): string | null => {
  const result = normalizeAgentDate(value);
  if (result !== null && !isValidAgentDate(result)) {
    console.error("[agent_date_projection] invalid", {
      field,
      inputType: value instanceof Date ? "Date" : typeof value,
    });
  }
  return result;
};
const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(asString).filter(Boolean) : [];
const asObjectArray = <T>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];

const mapAgency = (row: Record<string, unknown>): AgentAgency => ({
  id: asString(row.id),
  workspaceId: asString(row.workspace_id),
  displayName: asString(row.display_name),
  legalName: asString(row.legal_name),
  agencyKind: row.agency_kind === "independent" ? "independent" : "structured",
  logoUrl: asNullableString(row.logo_url),
  contactEmail: asString(row.contact_email),
  phone: asString(row.phone),
  website: asString(row.website),
  presentation: asString(row.presentation),
  sports: asStringArray(row.sports),
  countries: asStringArray(row.countries),
  licences: asObjectArray<{ label: string; value: string }>(row.licences),
  socialLinks: asObjectArray<{ label: string; url: string }>(row.social_links),
  athleteQuota: row.athlete_quota === null ? null : Number(row.athlete_quota),
  externalAthleteQuota: row.external_athlete_quota === null ? null : Number(row.external_athlete_quota),
  directoryVisibility: row.directory_visibility === "private" ? "private" : "public",
  status: asString(row.status) as AgentAgency["status"],
});

const mapMandate = (row: Record<string, unknown>): AgentMandate => ({
  id: asString(row.id),
  workspaceId: asString(row.workspace_id),
  agencyId: asString(row.agency_id),
  athleteIdentityId: asString(row.athlete_identity_id),
  athleteName: asString(row.athlete_name),
  athleteIdentityKind: asString(row.identity_kind) as AgentMandate["athleteIdentityKind"],
  initiatedByType: asString(row.initiated_by_type) as AgentMandate["initiatedByType"],
  status: asString(row.status) as AgentMandate["status"],
  startsOn: asNullableDateString(row.starts_on, "mandate.startsOn"),
  endsOn: asNullableDateString(row.ends_on, "mandate.endsOn"),
  sportScope: asStringArray(row.sport_scope),
  territoryScope: asStringArray(row.territory_scope),
  permissions: asStringArray(row.permissions) as AgentMandatePermission[],
  minorStatus: asString(row.minor_status) as AgentMandate["minorStatus"],
  platformRelationAcceptedAt: asNullableString(row.platform_relation_accepted_at),
  legalContractStatus: asString(row.legal_contract_status) as AgentMandate["legalContractStatus"],
  currentConsentVersion: row.current_consent_version === null
    ? null
    : Number(row.current_consent_version),
  consentVerified: Boolean(row.consent_verified),
  guardianVerified: Boolean(row.guardian_verified),
  externalIdentityVerified: Boolean(row.external_identity_verified),
  requestedAt: asString(row.requested_at),
  updatedAt: asString(row.updated_at),
});

export const getAgentAccessContext = async (
  clerkUserId: string,
  requestedAgencyId?: string | null,
): Promise<AgentAccessContext | null> => {
  if (!isAgentAccessEnabled()) return null;
  const fixture = getFixtureAgentContext(clerkUserId);
  if (fixture) {
    if (requestedAgencyId && requestedAgencyId !== fixture.agency.id) return null;
    return fixture;
  }

  const sql = getSql();
  const rows = await sql`
    SELECT
      m.id AS membership_id,
      m.workspace_id,
      m.agency_id,
      m.clerk_user_id,
      m.role,
      m.status AS membership_status,
      a.*,
      COALESCE(
        jsonb_object_agg(p.permission, p.allowed)
          FILTER (WHERE p.permission IS NOT NULL),
        '{}'::jsonb
      ) AS permission_overrides
    FROM agent_agency_memberships m
    JOIN agent_agencies a
      ON a.workspace_id = m.workspace_id
      AND a.id = m.agency_id
    LEFT JOIN agent_agency_membership_permissions p
      ON p.workspace_id = m.workspace_id
      AND p.agency_id = m.agency_id
      AND p.membership_id = m.id
    WHERE m.clerk_user_id = ${clerkUserId}
      AND m.status = 'active'
      AND a.status = 'active'
      AND (${requestedAgencyId ?? null}::uuid IS NULL OR m.agency_id = ${requestedAgencyId ?? null}::uuid)
    GROUP BY m.id, a.id
    ORDER BY m.joined_at ASC
    LIMIT 1
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const role = asString(row.role) as AgentRole;
  const overrides = (row.permission_overrides ?? {}) as Partial<Record<AgentPermission, boolean>>;
  return {
    agency: mapAgency(row),
    membership: {
      id: asString(row.membership_id),
      workspaceId: asString(row.workspace_id),
      agencyId: asString(row.agency_id),
      clerkUserId: asString(row.clerk_user_id),
      role,
      status: "active",
      permissions: resolveAgentPermissions(role, overrides),
    },
  };
};

export const listAgentAgenciesForAdmin = async (workspaceId: string): Promise<AgentAgency[]> => {
  if (isAgentFixturesEnabled()) {
    return fixtureAgencies.filter((agency) => agency.workspaceId === workspaceId);
  }
  const sql = getSql();
  const rows = await sql`
    SELECT *
    FROM agent_agencies
    WHERE workspace_id = ${workspaceId}
    ORDER BY lower(display_name)
  `;
  return rows.map((row) => mapAgency(row as Record<string, unknown>));
};

export const listDiscoverableAgentAgenciesForAthlete = async (
  workspaceId: string,
): Promise<AgentAgency[]> => {
  if (isAgentFixturesEnabled()) {
    return fixtureAgencies.filter((agency) =>
      agency.workspaceId === workspaceId
      && agency.status === "active"
      && agency.directoryVisibility === "public");
  }
  const rows = await getSql()`
    SELECT *
    FROM agent_agencies
    WHERE workspace_id = ${workspaceId}
      AND status = 'active'
      AND directory_visibility = 'public'
    ORDER BY lower(display_name)
  `;
  return rows.map((row) => mapAgency(row as Record<string, unknown>));
};

export const getAgentAdminOverview = async (
  workspaceId: string,
): Promise<AgentAdminOverview> => {
  if (isAgentFixturesEnabled()) {
    const agencies = fixtureAgencies.filter((agency) => agency.workspaceId === workspaceId);
    const portfolioCount = agencies.reduce(
      (total, agency) => total + (fixturePortfolioByAgency[agency.id]?.length ?? 0),
      0,
    );
    return {
      agencyCount: agencies.length,
      activeCollaboratorCount: fixtureCollaborators.filter((item) => item.status === "active").length + 2,
      configuredAthleteQuota: agencies.reduce((total, agency) => total + (agency.athleteQuota ?? 0), 0),
      portfolioCount,
      activeMandateCount: fixtureMandates.filter((item) => item.status === "active").length,
      pendingRequestCount: fixtureMandates.filter((item) => item.status === "requested").length,
      reconciliationIncidentCount: 1,
    };
  }
  const sql = getSql();
  const rows = await sql`
    SELECT
      (SELECT COUNT(*)::int FROM agent_agencies WHERE workspace_id = ${workspaceId}) AS agency_count,
      (
        SELECT COUNT(*)::int
        FROM agent_agency_memberships
        WHERE workspace_id = ${workspaceId} AND status = 'active'
      ) AS active_collaborator_count,
      (
        SELECT COALESCE(SUM(athlete_quota), 0)::int
        FROM agent_agencies
        WHERE workspace_id = ${workspaceId} AND status <> 'archived'
      ) AS configured_athlete_quota,
      (
        SELECT COUNT(*)::int
        FROM agency_portfolio_entries
        WHERE workspace_id = ${workspaceId} AND status <> 'former'
      ) AS portfolio_count,
      (
        SELECT COUNT(*)::int
        FROM agent_representation_mandates
        WHERE workspace_id = ${workspaceId}
          AND status = 'active'
          AND (ends_on IS NULL OR ends_on >= CURRENT_DATE)
      ) AS active_mandate_count,
      (
        SELECT COUNT(*)::int
        FROM agent_representation_mandates
        WHERE workspace_id = ${workspaceId} AND status = 'requested'
      ) AS pending_request_count,
      (
        SELECT COUNT(*)::int
        FROM athlete_identities external_identity
        WHERE external_identity.workspace_id = ${workspaceId}
          AND external_identity.identity_kind = 'external'
          AND external_identity.verification_status = 'proposed'
          AND EXISTS (
            SELECT 1
            FROM athlete_identities klique_identity
            WHERE klique_identity.workspace_id = external_identity.workspace_id
              AND klique_identity.identity_kind = 'klique'
              AND lower(btrim(klique_identity.display_name)) =
                lower(btrim(external_identity.display_name))
          )
      ) AS reconciliation_incident_count
  `;
  const row = rows[0] as Record<string, unknown>;
  return {
    agencyCount: Number(row.agency_count),
    activeCollaboratorCount: Number(row.active_collaborator_count),
    configuredAthleteQuota: Number(row.configured_athlete_quota),
    portfolioCount: Number(row.portfolio_count),
    activeMandateCount: Number(row.active_mandate_count),
    pendingRequestCount: Number(row.pending_request_count),
    reconciliationIncidentCount: Number(row.reconciliation_incident_count),
  };
};

export const listAgentPortfolio = async (
  context: AgentAccessContext,
  search = "",
  sport = "",
): Promise<AgentPortfolioAthlete[]> => {
  assertAgentPermission(context, "portfolio_read");
  if (isAgentFixturesEnabled()) {
    const needle = search.trim().toLocaleLowerCase("fr");
    const sportFilter = sport.trim().toLocaleLowerCase("fr");
    return (fixturePortfolioByAgency[context.agency.id] ?? [])
      .filter((athlete) =>
        (!needle || athlete.displayName.toLocaleLowerCase("fr").includes(needle))
        && (!sportFilter || athlete.sport.toLocaleLowerCase("fr") === sportFilter))
      .map((athlete) => {
        const mandate = fixtureMandates.find((item) =>
          item.agencyId === context.agency.id
          && item.athleteIdentityId === athlete.athleteIdentityId);
        const canReadProfile = mandate
          ? evaluateMandateAccess({ context, mandate, permission: "profile" }).allowed
          : false;
        const canReadAvailability = mandate
          ? evaluateMandateAccess({ context, mandate, permission: "availability" }).allowed
          : false;
        return {
          ...athlete,
          clubTeam: canReadProfile ? athlete.clubTeam : "",
          positionDiscipline: canReadProfile ? athlete.positionDiscipline : "",
          portraitUrl: canReadProfile && mandate?.permissions.includes("media")
            ? athlete.portraitUrl
            : null,
          country: canReadProfile ? athlete.country : "",
          birthDate: canReadProfile ? athlete.birthDate : null,
          heightCm: canReadProfile ? athlete.heightCm : null,
          keyStatistics: canReadProfile && mandate?.permissions.includes("statistics")
            ? athlete.keyStatistics ?? []
            : [],
          availability: canReadAvailability ? athlete.availability : "",
          passportAccess: canReadProfile
            ? athlete.passportAccess
            : athlete.identityKind === "external" ? "agency_funded_pending" : "none",
          passportComplete: canReadProfile && athlete.passportComplete,
        };
      });
  }

  const canReadPassportData = context.membership.permissions.includes("passport_read");
  const sql = getSql();
  const rows = await sql`
    SELECT
      p.id AS portfolio_entry_id,
      i.id AS athlete_identity_id,
      i.identity_kind,
      i.klique_athlete_id,
      i.display_name,
      i.sport,
      CASE WHEN mandate.has_availability_access THEN p.availability ELSE '' END AS availability,
      p.next_deadline,
      CASE
        WHEN mandate.status = 'active' THEN 'represented'
        WHEN mandate.status = 'requested' THEN 'pending_mandate'
        ELSE p.status
      END AS status,
      v.version AS profile_version,
      CASE WHEN ${canReadPassportData} AND mandate.has_access THEN v.club_team ELSE '' END AS club_team,
      CASE WHEN ${canReadPassportData} AND mandate.has_access THEN v.position_discipline ELSE '' END AS position_discipline,
      CASE WHEN ${canReadPassportData} AND mandate.has_access THEN v.short_presentation ELSE '' END AS short_presentation,
      CASE WHEN ${canReadPassportData} AND mandate.has_access AND 'media' = ANY(mandate.permissions) THEN v.portrait_url ELSE NULL END AS portrait_url,
      CASE WHEN ${canReadPassportData} AND mandate.has_access THEN COALESCE(v.nationalities[1], '') ELSE '' END AS country,
      CASE WHEN ${canReadPassportData} AND mandate.has_access THEN v.birth_date ELSE NULL END AS birth_date,
      CASE WHEN ${canReadPassportData} AND mandate.has_access THEN v.height_cm ELSE NULL END AS height_cm,
      COALESCE(v.evidence_level, 'official') AS evidence_level,
      mandate.status AS mandate_status,
      mandate.ends_on AS mandate_ends_on,
      CASE
        WHEN ${canReadPassportData} AND mandate.has_access AND mandate.has_statistics_access
          THEN COALESCE(member_stats.key_statistics, external_stats.key_statistics, '[]'::jsonb)
        ELSE '[]'::jsonb
      END AS key_statistics,
      p.updated_at,
      CASE
        WHEN ${canReadPassportData} AND mandate.has_access AND i.identity_kind = 'klique' THEN 'member_private'
        WHEN ${canReadPassportData} AND mandate.has_access AND fp.eligibility_state = 'eligible' THEN 'agency_funded'
        WHEN i.identity_kind = 'klique' THEN 'none'
        ELSE 'agency_funded_pending'
      END AS passport_access,
      CASE
        WHEN NOT ${canReadPassportData} OR NOT COALESCE(mandate.has_access, FALSE) THEN FALSE
        WHEN i.identity_kind = 'klique' THEN kp.id IS NOT NULL
        ELSE fp.id IS NOT NULL
          AND NULLIF(btrim(fp.data ->> 'athleteName'), '') IS NOT NULL
          AND NULLIF(btrim(fp.data ->> 'sport'), '') IS NOT NULL
          AND NULLIF(btrim(fp.data ->> 'shortPresentation'), '') IS NOT NULL
      END AS passport_complete
    FROM agency_portfolio_entries p
    JOIN athlete_identities i
      ON i.workspace_id = p.workspace_id
      AND i.id = p.athlete_identity_id
    LEFT JOIN LATERAL (
      SELECT ev.*
      FROM external_athlete_profile_versions ev
      WHERE ev.workspace_id = i.workspace_id
        AND ev.athlete_identity_id = i.id
      ORDER BY ev.version DESC
      LIMIT 1
    ) v ON TRUE
    LEFT JOIN agent_funded_passports fp
      ON fp.workspace_id = i.workspace_id
      AND fp.athlete_identity_id = i.id
      AND fp.funding_agency_id = p.agency_id
    LEFT JOIN athlete_passports kp
      ON kp.workspace_id = i.workspace_id
      AND kp.athlete_id = i.klique_athlete_id
    LEFT JOIN LATERAL (
      SELECT jsonb_strip_nulls(jsonb_build_array(
        jsonb_build_object(
          'label', 'Matchs',
          'value', summary.established_participation_count::text
        ),
        CASE WHEN summary.metrics #>> '{points,average}' IS NOT NULL THEN jsonb_build_object(
          'label', 'Points',
          'value', summary.metrics #>> '{points,average}'
        ) END,
        CASE WHEN summary.metrics #>> '{assists,average}' IS NOT NULL THEN jsonb_build_object(
          'label', 'Passes',
          'value', summary.metrics #>> '{assists,average}'
        ) END
      )) AS key_statistics
      FROM athlete_passport_basketball_official_summaries summary
      WHERE summary.workspace_id = i.workspace_id
        AND summary.athlete_id = i.klique_athlete_id
      ORDER BY summary.season_id DESC, summary.imported_at DESC
      LIMIT 1
    ) member_stats ON i.identity_kind = 'klique'
    LEFT JOIN LATERAL (
      SELECT jsonb_strip_nulls(jsonb_build_array(
        CASE WHEN latest.preview #>> '{summaries,0,establishedParticipationCount}' IS NOT NULL
          THEN jsonb_build_object(
            'label', 'Matchs',
            'value', latest.preview #>> '{summaries,0,establishedParticipationCount}'
          )
        END,
        CASE WHEN latest.preview #>> '{summaries,0,metrics,points,average}' IS NOT NULL
          THEN jsonb_build_object(
            'label', 'Points',
            'value', latest.preview #>> '{summaries,0,metrics,points,average}'
          )
        END,
        CASE WHEN latest.preview #>> '{summaries,0,metrics,assists,average}' IS NOT NULL
          THEN jsonb_build_object(
            'label', 'Passes',
            'value', latest.preview #>> '{summaries,0,metrics,assists,average}'
          )
        END
      )) AS key_statistics
      FROM agent_external_basketball_imports latest
      WHERE latest.workspace_id = i.workspace_id
        AND latest.athlete_identity_id = i.id
      ORDER BY latest.version DESC
      LIMIT 1
    ) external_stats ON i.identity_kind = 'external'
    LEFT JOIN LATERAL (
      SELECT
        m.status,
        m.ends_on,
        m.permissions,
        (
          m.status = 'active'
          AND (m.starts_on IS NULL OR m.starts_on <= CURRENT_DATE)
          AND (m.ends_on IS NULL OR m.ends_on >= CURRENT_DATE)
          AND 'profile' = ANY(m.permissions)
          AND EXISTS (
            SELECT 1
            FROM agent_mandate_consents c
            WHERE c.workspace_id = m.workspace_id
              AND c.mandate_id = m.id
              AND c.version = m.current_consent_version
              AND c.verification_status = 'verified'
          )
          AND (
            m.minor_status <> 'minor'
            OR EXISTS (
              SELECT 1
              FROM agent_guardian_verifications g
              WHERE g.workspace_id = m.workspace_id
                AND g.mandate_id = m.id
                AND g.verification_status = 'verified'
            )
          )
          AND (
            i.identity_kind = 'klique'
            OR EXISTS (
              SELECT 1
              FROM agent_external_identity_verifications verification
              WHERE verification.workspace_id = m.workspace_id
                AND verification.athlete_identity_id = m.athlete_identity_id
                AND verification.verification_status = 'verified'
                AND (verification.expires_at IS NULL OR verification.expires_at >= NOW())
            )
          )
        ) AS has_access,
        (
          m.status = 'active'
          AND (m.starts_on IS NULL OR m.starts_on <= CURRENT_DATE)
          AND (m.ends_on IS NULL OR m.ends_on >= CURRENT_DATE)
          AND 'availability' = ANY(m.permissions)
          AND EXISTS (
            SELECT 1
            FROM agent_mandate_consents c
            WHERE c.workspace_id = m.workspace_id
              AND c.mandate_id = m.id
              AND c.version = m.current_consent_version
              AND c.verification_status = 'verified'
          )
          AND (
            m.minor_status <> 'minor'
            OR EXISTS (
              SELECT 1
              FROM agent_guardian_verifications g
              WHERE g.workspace_id = m.workspace_id
                AND g.mandate_id = m.id
                AND g.verification_status = 'verified'
            )
          )
          AND (
            i.identity_kind = 'klique'
            OR EXISTS (
              SELECT 1
              FROM agent_external_identity_verifications verification
              WHERE verification.workspace_id = m.workspace_id
                AND verification.athlete_identity_id = m.athlete_identity_id
                AND verification.verification_status = 'verified'
                AND (verification.expires_at IS NULL OR verification.expires_at >= NOW())
            )
          )
        ) AS has_availability_access
        ,
        (
          m.status = 'active'
          AND (m.starts_on IS NULL OR m.starts_on <= CURRENT_DATE)
          AND (m.ends_on IS NULL OR m.ends_on >= CURRENT_DATE)
          AND 'statistics' = ANY(m.permissions)
          AND EXISTS (
            SELECT 1
            FROM agent_mandate_consents c
            WHERE c.workspace_id = m.workspace_id
              AND c.mandate_id = m.id
              AND c.version = m.current_consent_version
              AND c.verification_status = 'verified'
          )
          AND (
            m.minor_status <> 'minor'
            OR EXISTS (
              SELECT 1
              FROM agent_guardian_verifications g
              WHERE g.workspace_id = m.workspace_id
                AND g.mandate_id = m.id
                AND g.verification_status = 'verified'
            )
          )
          AND (
            i.identity_kind = 'klique'
            OR EXISTS (
              SELECT 1
              FROM agent_external_identity_verifications verification
              WHERE verification.workspace_id = m.workspace_id
                AND verification.athlete_identity_id = m.athlete_identity_id
                AND verification.verification_status = 'verified'
                AND (verification.expires_at IS NULL OR verification.expires_at >= NOW())
            )
          )
        ) AS has_statistics_access
      FROM agent_representation_mandates m
      WHERE m.workspace_id = p.workspace_id
        AND m.agency_id = p.agency_id
        AND m.athlete_identity_id = p.athlete_identity_id
      ORDER BY m.updated_at DESC
      LIMIT 1
    ) mandate ON TRUE
    WHERE p.workspace_id = ${context.agency.workspaceId}
      AND p.agency_id = ${context.agency.id}::uuid
      AND (${search.trim()} = '' OR i.display_name ILIKE ${`%${search.trim()}%`})
      AND (${sport.trim()} = '' OR lower(i.sport) = lower(${sport.trim()}))
    ORDER BY
      CASE
        WHEN mandate.status = 'active' THEN 0
        WHEN mandate.status = 'requested' THEN 1
        WHEN p.status = 'represented' THEN 0
        WHEN p.status = 'pending_mandate' THEN 1
        ELSE 2
      END,
      lower(i.display_name)
  `;
  return rows.map((row) => {
    const value = row as Record<string, unknown>;
    return {
      portfolioEntryId: asString(value.portfolio_entry_id),
      athleteIdentityId: asString(value.athlete_identity_id),
      identityKind: asString(value.identity_kind) as AgentPortfolioAthlete["identityKind"],
      kliqueAthleteId: asNullableString(value.klique_athlete_id),
      displayName: asString(value.display_name),
      sport: asString(value.sport),
      clubTeam: asString(value.club_team),
      positionDiscipline: asString(value.position_discipline),
      portraitUrl: asNullableString(value.portrait_url),
      availability: asString(value.availability),
      shortPresentation: asString(value.short_presentation),
      nextDeadline: asNullableDateString(value.next_deadline, "portfolio.nextDeadline"),
      status: asString(value.status) as AgentPortfolioAthlete["status"],
      evidenceLevel: asString(value.evidence_level) as AgentPortfolioAthlete["evidenceLevel"],
      passportAccess: asString(value.passport_access) as AgentPortfolioAthlete["passportAccess"],
      profileVersion: value.profile_version === null ? null : Number(value.profile_version),
      country: asString(value.country),
      birthDate: asNullableDateString(value.birth_date, "portfolio.birthDate"),
      heightCm: value.height_cm === null ? null : Number(value.height_cm),
      keyStatistics: asObjectArray<{ label: string; value: string }>(value.key_statistics)
        .filter((statistic) => statistic?.label && statistic?.value)
        .slice(0, 3),
      mandateStatus: asNullableString(value.mandate_status) as AgentPortfolioAthlete["mandateStatus"],
      mandateEndsOn: asNullableDateString(value.mandate_ends_on, "portfolio.mandateEndsOn"),
      passportComplete: Boolean(value.passport_complete),
      updatedAt: asNullableString(value.updated_at),
    };
  });
};

export const listAgentCollaborators = async (
  context: AgentAccessContext,
): Promise<AgentCollaborator[]> => {
  assertAgentPermission(context, "members_manage");
  if (isAgentFixturesEnabled()) return fixtureCollaborators;
  const sql = getSql();
  const rows = await sql`
    SELECT
      m.id AS membership_id,
      COALESCE(NULLIF(u.email, ''), m.clerk_user_id) AS display_name,
      COALESCE(u.email, '') AS email,
      m.role,
      m.status
    FROM agent_agency_memberships m
    LEFT JOIN user_access u ON u.clerk_user_id = m.clerk_user_id
    WHERE m.workspace_id = ${context.agency.workspaceId}
      AND m.agency_id = ${context.agency.id}::uuid
    ORDER BY
      CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'agent' THEN 2 ELSE 3 END,
      lower(COALESCE(u.email, m.clerk_user_id))
  `;
  return rows.map((row) => {
    const value = row as Record<string, unknown>;
    return {
      membershipId: asString(value.membership_id),
      displayName: asString(value.display_name),
      email: asString(value.email),
      role: asString(value.role) as AgentCollaborator["role"],
      status: asString(value.status) as AgentCollaborator["status"],
    };
  });
};

export const getAgentDashboard = async (
  context: AgentAccessContext,
): Promise<AgentDashboard> => {
  assertAgentPermission(context, "analytics_read");
  if (isAgentFixturesEnabled()) return buildFixtureDashboard(context.agency.id);
  const athletes = await listAgentPortfolio(context);
  const mandates = await listAgentMandates(context);
  const now = new Date();
  const daysUntil = (date: string | null): number | null => {
    if (!date) return null;
    const timestamp = agentDateTimestamp(date, true);
    return timestamp === null
      ? null
      : Math.ceil((timestamp - now.getTime()) / 86_400_000);
  };
  const activeMandateDays = mandates
    .filter((mandate) => mandate.status === "active")
    .map((mandate) => daysUntil(mandate.endsOn))
    .filter((days): days is number => days !== null && days >= 0);
  let recentPerformances: AgentDashboard["recentPerformances"] = [];
  if (context.membership.permissions.includes("passport_read")) {
    const sql = getSql();
    const rows = await sql`
      SELECT DISTINCT ON (i.id)
        i.id AS athlete_identity_id,
        i.display_name AS athlete_name,
        g.event_date,
        g.points,
        g.opponent_name,
        g.source_url
      FROM agent_representation_mandates m
      JOIN athlete_identities i
        ON i.workspace_id = m.workspace_id
        AND i.id = m.athlete_identity_id
      JOIN athlete_passport_basketball_official_games g
        ON g.workspace_id = i.workspace_id
        AND g.athlete_id = i.klique_athlete_id
      WHERE m.workspace_id = ${context.agency.workspaceId}
        AND m.agency_id = ${context.agency.id}::uuid
        AND m.status = 'active'
        AND 'statistics' = ANY(m.permissions)
        AND (m.starts_on IS NULL OR m.starts_on <= CURRENT_DATE)
        AND (m.ends_on IS NULL OR m.ends_on >= CURRENT_DATE)
        AND g.event_date IS NOT NULL
      ORDER BY i.id, g.event_date DESC, g.game_id DESC
      LIMIT 6
    `;
    recentPerformances = rows.map((row) => {
      const value = row as Record<string, unknown>;
      return {
        athleteIdentityId: asString(value.athlete_identity_id),
        athleteName: asString(value.athlete_name),
        summary: value.points === null
          ? `Match documenté face à ${asString(value.opponent_name)}`
          : `${Number(value.points)} points face à ${asString(value.opponent_name)}`,
        occurredOn: asNullableDateString(value.event_date, "dashboard.performanceDate") ?? "",
        source: asString(value.source_url),
      };
    });
    const multisportRows = await sql`
      SELECT DISTINCT ON (i.id)
        i.id AS athlete_identity_id,
        i.display_name AS athlete_name,
        candidate.event_date_from AS event_date,
        candidate.excerpt AS summary,
        candidate.source_url
      FROM agent_representation_mandates m
      JOIN athlete_identities i
        ON i.workspace_id = m.workspace_id
        AND i.id = m.athlete_identity_id
      JOIN sports_watch_candidates candidate
        ON candidate.workspace_id = i.workspace_id
        AND candidate.athlete_id = i.klique_athlete_id
        AND candidate.source_key IN ('swiss-badminton', 'football-public')
      WHERE m.workspace_id = ${context.agency.workspaceId}
        AND m.agency_id = ${context.agency.id}::uuid
        AND m.status = 'active'
        AND 'statistics' = ANY(m.permissions)
        AND (m.starts_on IS NULL OR m.starts_on <= CURRENT_DATE)
        AND (m.ends_on IS NULL OR m.ends_on >= CURRENT_DATE)
        AND candidate.factual_verification_status = 'verified'
        AND candidate.admin_status IN ('validated', 'exploited')
        AND candidate.event_date_from IS NOT NULL
      ORDER BY i.id, candidate.event_date_from DESC, candidate.collected_at DESC
      LIMIT 6
    `;
    recentPerformances.push(...multisportRows.map((row) => ({
      athleteIdentityId: asString(row.athlete_identity_id),
      athleteName: asString(row.athlete_name),
      summary: asString(row.summary),
      occurredOn: asNullableDateString(row.event_date, "dashboard.performanceDate") ?? "",
      source: asString(row.source_url),
    })));
    const externalBasketballMandates = mandates.filter((mandate) =>
      mandate.status === "active"
      && mandate.athleteIdentityKind === "external"
      && mandate.permissions.includes("statistics"));
    for (const mandate of externalBasketballMandates) {
      const summaries = await loadExternalBasketballStats(
        context.agency.workspaceId,
        mandate.athleteIdentityId,
      );
      const latestGame = summaries
        .flatMap((summary) => summary.gameDetails?.games ?? [])
        .filter((game) => game.date)
        .sort((left, right) => String(right.date).localeCompare(String(left.date)))[0];
      if (latestGame?.date) {
        recentPerformances.push({
          athleteIdentityId: mandate.athleteIdentityId,
          athleteName: mandate.athleteName,
          summary: latestGame.points === null
            ? `Match documenté face à ${latestGame.opponent}`
            : `${latestGame.points} points face à ${latestGame.opponent}`,
          occurredOn: latestGame.date,
          source: "Swiss Basketball",
        });
      }
    }
    recentPerformances = recentPerformances
      .sort((left, right) => compareAgentDatesDescending(left.occurredOn, right.occurredOn))
      .slice(0, 6);
  }
  return {
    representedCount: mandates.filter((mandate) =>
      evaluateMandateAccess({ context, mandate, permission: "profile", now }).allowed).length,
    pendingMandateCount: mandates.filter((mandate) => mandate.status === "requested").length,
    externalCount: athletes.filter((athlete) => athlete.identityKind === "external").length,
    incompleteCount: athletes.filter((athlete) => athlete.identityKind === "external" && !athlete.profileVersion).length,
    athleteQuotaUsed: athletes.filter((athlete) => athlete.status !== "former").length,
    athleteQuotaAvailable: context.agency.athleteQuota === null
      ? null
      : Math.max(0, context.agency.athleteQuota - athletes.filter((athlete) => athlete.status !== "former").length),
    expiringIn30Days: activeMandateDays.filter((days) => days <= 30).length,
    expiringIn60Days: activeMandateDays.filter((days) => days > 30 && days <= 60).length,
    expiringIn90Days: activeMandateDays.filter((days) => days > 60 && days <= 90).length,
    availableCount: athletes.filter((athlete) => isAgentAthleteAvailable(athlete.availability)).length,
    recentlyUpdatedCount: athletes.filter((athlete) =>
      athlete.updatedAt
      && now.getTime() - new Date(athlete.updatedAt).getTime() <= 30 * 86_400_000).length,
    upcomingDeadlines: [
      ...athletes.flatMap((athlete) => athlete.nextDeadline ? [{
        athlete,
        date: athlete.nextDeadline,
        nature: "sporting_follow_up" as const,
      }] : []),
      ...mandates.flatMap((mandate) => {
        if (mandate.status !== "active" || !mandate.endsOn) return [];
        const athlete = athletes.find((item) => item.athleteIdentityId === mandate.athleteIdentityId);
        return athlete ? [{
          athlete,
          date: mandate.endsOn,
          nature: "mandate_end" as const,
        }] : [];
      }),
    ].sort((left, right) => compareAgentDates(left.date, right.date)).slice(0, 6),
    recentPerformances,
  };
};

export const listAgentMandates = async (
  context: AgentAccessContext,
): Promise<AgentMandate[]> => {
  assertAgentPermission(context, "portfolio_read");
  if (isAgentFixturesEnabled()) {
    return fixtureMandates.filter((mandate) => mandate.agencyId === context.agency.id);
  }
  const sql = getSql();
  const rows = await sql`
    SELECT
      m.*,
      i.display_name AS athlete_name,
      i.identity_kind,
      EXISTS (
        SELECT 1
        FROM agent_mandate_consents c
        WHERE c.workspace_id = m.workspace_id
          AND c.mandate_id = m.id
          AND c.version = m.current_consent_version
          AND c.verification_status = 'verified'
      ) AS consent_verified,
      EXISTS (
        SELECT 1
        FROM agent_guardian_verifications g
        WHERE g.workspace_id = m.workspace_id
          AND g.mandate_id = m.id
          AND g.verification_status = 'verified'
      ) AS guardian_verified,
      CASE
        WHEN i.identity_kind = 'klique' THEN TRUE
        ELSE EXISTS (
          SELECT 1
          FROM agent_external_identity_verifications v
          WHERE v.workspace_id = m.workspace_id
            AND v.athlete_identity_id = m.athlete_identity_id
            AND v.verification_status = 'verified'
            AND (v.expires_at IS NULL OR v.expires_at >= NOW())
        )
      END AS external_identity_verified
    FROM agent_representation_mandates m
    JOIN athlete_identities i
      ON i.workspace_id = m.workspace_id
      AND i.id = m.athlete_identity_id
    WHERE m.workspace_id = ${context.agency.workspaceId}
      AND m.agency_id = ${context.agency.id}::uuid
    ORDER BY
      CASE m.status WHEN 'requested' THEN 0 WHEN 'active' THEN 1 WHEN 'suspended' THEN 2 ELSE 3 END,
      m.updated_at DESC
  `;
  return rows.map((row) => mapMandate(row as Record<string, unknown>));
};

export const requireAgentMandatePermission = async (
  context: AgentAccessContext,
  athleteIdentityId: string,
  permission: AgentMandatePermission,
): Promise<AgentMandate> => {
  const mandates = await listAgentMandates(context);
  const mandate = mandates.find((item) => item.athleteIdentityId === athleteIdentityId);
  if (!mandate) throw new Error("Mandate required");
  const decision = evaluateMandateAccess({ context, mandate, permission });
  if (!decision.allowed) throw new Error(`Mandate access denied: ${decision.reason}`);
  return mandate;
};

export type CreateAgentMandateInput = {
  athleteIdentityId: string;
  startsOn: string | null;
  endsOn: string | null;
  sportScope: string[];
  territoryScope: string[];
  permissions: AgentMandatePermission[];
  minorStatus: AgentMandate["minorStatus"];
};

export const createAgentMandateRequest = async (
  context: AgentAccessContext,
  clerkUserId: string,
  input: CreateAgentMandateInput,
): Promise<string> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const permissions = [...new Set(input.permissions)];
  if (
    !input.athleteIdentityId
    || input.sportScope.length === 0
    || input.territoryScope.length === 0
    || permissions.length === 0
    || permissions.some((permission) => !agentMandatePermissions.includes(permission))
  ) {
    throw new Error("Invalid mandate request");
  }
  const mandateId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const notificationId = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    WITH eligible_identity AS (
      SELECT i.id, i.workspace_id, i.identity_kind, i.klique_athlete_id
      FROM agency_portfolio_entries p
      JOIN athlete_identities i
        ON i.workspace_id = p.workspace_id
        AND i.id = p.athlete_identity_id
      WHERE p.workspace_id = ${context.agency.workspaceId}
        AND p.agency_id = ${context.agency.id}::uuid
        AND p.athlete_identity_id = ${input.athleteIdentityId}::uuid
        AND p.status <> 'former'
    ),
    inserted AS (
      INSERT INTO agent_representation_mandates (
        id,
        workspace_id,
        agency_id,
        athlete_identity_id,
        initiated_by_type,
        initiated_by_clerk_user_id,
        status,
        starts_on,
        ends_on,
        sport_scope,
        territory_scope,
        permissions,
        minor_status
      )
      SELECT
        ${mandateId}::uuid,
        workspace_id,
        ${context.agency.id}::uuid,
        id,
        'agency',
        ${clerkUserId},
        'requested',
        ${input.startsOn}::date,
        ${input.endsOn}::date,
        ${input.sportScope},
        ${input.territoryScope},
        ${permissions},
        ${input.minorStatus}
      FROM eligible_identity
      RETURNING *
    ),
    event AS (
      INSERT INTO agent_mandate_events (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        event_type,
        actor_type,
        actor_clerk_user_id,
        payload
      )
      SELECT
        ${eventId}::uuid,
        workspace_id,
        agency_id,
        id,
        'requested',
        'agency',
        ${clerkUserId},
        jsonb_build_object(
          'permissions', permissions,
          'sportScope', sport_scope,
          'territoryScope', territory_scope,
          'platformNotice', 'L acceptation KLIQUE ne constitue pas automatiquement un contrat professionnel.'
        )
      FROM inserted
    ),
    athlete_recipient AS (
      SELECT ua.clerk_user_id
      FROM inserted m
      JOIN athlete_identities i ON i.id = m.athlete_identity_id
      JOIN user_access ua
        ON ua.workspace_id = m.workspace_id
        AND ua.athlete_id = i.klique_athlete_id
        AND ua.role = 'athlete'
        AND ua.status = 'active'
      LIMIT 1
    )
    INSERT INTO agent_mandate_notifications (
      id,
      workspace_id,
      agency_id,
      mandate_id,
      recipient_clerk_user_id,
      type,
      title,
      body,
      action_href
    )
    SELECT
      ${notificationId}::uuid,
      ${context.agency.workspaceId},
      ${context.agency.id}::uuid,
      ${mandateId}::uuid,
      clerk_user_id,
      'mandate_requested',
      'Nouvelle demande de représentation',
      ${context.agency.displayName},
      '/athlete/agent'
    FROM athlete_recipient
    RETURNING mandate_id
  `;
  if (rows[0]) return mandateId;
  const exists = await sql`
    SELECT id
    FROM agent_representation_mandates
    WHERE id = ${mandateId}::uuid
  `;
  if (!exists[0]) throw new Error("Portfolio athlete not found");
  return mandateId;
};

export const transitionAgentMandate = async (
  context: AgentAccessContext,
  clerkUserId: string,
  mandateId: string,
  nextStatus: "suspended" | "active" | "revoked",
): Promise<void> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const mandates = await listAgentMandates(context);
  const current = mandates.find((mandate) => mandate.id === mandateId);
  if (!current || !canTransitionMandate(current.status, nextStatus)) {
    throw new Error("Invalid mandate transition");
  }
  if (nextStatus === "active") {
    const decision = evaluateMandateAccess({
      context,
      mandate: { ...current, status: "active" },
      permission: current.permissions[0],
    });
    if (!decision.allowed) throw new Error(`Mandate activation denied: ${decision.reason}`);
  }
  const eventType = nextStatus === "active" ? "resumed" : nextStatus;
  const eventId = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    WITH updated AS (
      UPDATE agent_representation_mandates
      SET
        status = ${nextStatus},
        activated_at = CASE WHEN ${nextStatus} = 'active' THEN COALESCE(activated_at, NOW()) ELSE activated_at END,
        suspended_at = CASE WHEN ${nextStatus} = 'suspended' THEN NOW() ELSE NULL END,
        revoked_at = CASE WHEN ${nextStatus} = 'revoked' THEN NOW() ELSE NULL END,
        updated_at = NOW()
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND id = ${mandateId}::uuid
        AND status = ${current.status}
      RETURNING workspace_id, agency_id, id
    )
    INSERT INTO agent_mandate_events (
      id,
      workspace_id,
      agency_id,
      mandate_id,
      event_type,
      actor_type,
      actor_clerk_user_id
    )
    SELECT
      ${eventId}::uuid,
      workspace_id,
      agency_id,
      id,
      ${eventType},
      'agency',
      ${clerkUserId}
    FROM updated
    RETURNING mandate_id
  `;
  if (!rows[0]) throw new Error("Mandate transition conflict");
};

export const listAthleteAgentMandates = async (
  workspaceId: string,
  athleteId: string,
): Promise<AgentMandate[]> => {
  if (isAgentFixturesEnabled()) {
    return fixtureMandates.filter((mandate) =>
      mandate.athleteIdentityKind === "klique"
      && fixturePortfolioByAgency[mandate.agencyId]?.some((athlete) =>
        athlete.athleteIdentityId === mandate.athleteIdentityId
        && athlete.kliqueAthleteId === athleteId));
  }
  const sql = getSql();
  const rows = await sql`
    SELECT
      m.*,
      i.display_name AS athlete_name,
      i.identity_kind,
      EXISTS (
        SELECT 1 FROM agent_mandate_consents c
        WHERE c.workspace_id = m.workspace_id
          AND c.mandate_id = m.id
          AND c.version = m.current_consent_version
          AND c.verification_status = 'verified'
      ) AS consent_verified,
      EXISTS (
        SELECT 1 FROM agent_guardian_verifications g
        WHERE g.workspace_id = m.workspace_id
          AND g.mandate_id = m.id
          AND g.verification_status = 'verified'
      ) AS guardian_verified,
      TRUE AS external_identity_verified
    FROM agent_representation_mandates m
    JOIN athlete_identities i
      ON i.workspace_id = m.workspace_id
      AND i.id = m.athlete_identity_id
    WHERE m.workspace_id = ${workspaceId}
      AND i.identity_kind = 'klique'
      AND i.klique_athlete_id = ${athleteId}
    ORDER BY m.updated_at DESC
  `;
  return rows.map((row) => mapMandate(row as Record<string, unknown>));
};

export const createAthleteMandateRequest = async (
  workspaceId: string,
  athleteId: string,
  clerkUserId: string,
  agencyId: string,
  input: Omit<CreateAgentMandateInput, "athleteIdentityId" | "minorStatus">,
): Promise<string> => {
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const permissions = [...new Set(input.permissions)];
  if (
    !agencyId
    || input.sportScope.length === 0
    || input.territoryScope.length === 0
    || permissions.length === 0
    || permissions.some((permission) => !agentMandatePermissions.includes(permission))
  ) {
    throw new Error("Invalid mandate request");
  }
  const mandateId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    WITH eligible AS (
      SELECT i.id AS athlete_identity_id, a.id AS agency_id
      FROM athlete_identities i
      CROSS JOIN agent_agencies a
      WHERE i.workspace_id = ${workspaceId}
        AND i.identity_kind = 'klique'
        AND i.klique_athlete_id = ${athleteId}
        AND a.workspace_id = ${workspaceId}
        AND a.id = ${agencyId}::uuid
        AND a.status = 'active'
        AND a.directory_visibility = 'public'
    ),
    inserted AS (
      INSERT INTO agent_representation_mandates (
        id,
        workspace_id,
        agency_id,
        athlete_identity_id,
        initiated_by_type,
        initiated_by_clerk_user_id,
        starts_on,
        ends_on,
        sport_scope,
        territory_scope,
        permissions,
        minor_status
      )
      SELECT
        ${mandateId}::uuid,
        ${workspaceId},
        agency_id,
        athlete_identity_id,
        'athlete',
        ${clerkUserId},
        ${input.startsOn}::date,
        ${input.endsOn}::date,
        ${input.sportScope},
        ${input.territoryScope},
        ${permissions},
        'unknown'
      FROM eligible
      RETURNING *
    ),
    event AS (
      INSERT INTO agent_mandate_events (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        event_type,
        actor_type,
        actor_clerk_user_id,
        payload
      )
      SELECT
        ${eventId}::uuid,
        workspace_id,
        agency_id,
        id,
        'requested',
        'athlete',
        ${clerkUserId},
        jsonb_build_object('permissions', permissions)
      FROM inserted
    ),
    notifications AS (
      INSERT INTO agent_mandate_notifications (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        recipient_clerk_user_id,
        type,
        title,
        body,
        action_href
      )
      SELECT
        md5(membership.id::text || inserted.id::text)::uuid,
        inserted.workspace_id,
        inserted.agency_id,
        inserted.id,
        membership.clerk_user_id,
        'athlete_mandate_requested',
        'Nouvelle demande de représentation',
        'Un athlète KLIQUE souhaite établir une relation numérique de représentation.',
        '/agent/mandates'
      FROM inserted
      JOIN agent_agency_memberships membership
        ON membership.workspace_id = inserted.workspace_id
        AND membership.agency_id = inserted.agency_id
        AND membership.status = 'active'
    )
    SELECT id FROM inserted
  `;
  if (!rows[0]) throw new Error("Agency or athlete identity not found");
  return mandateId;
};

export const respondToAthleteMandate = async (
  workspaceId: string,
  athleteId: string,
  clerkUserId: string,
  mandateId: string,
  decision: "accept" | "refuse" | "revoke",
  permissions: AgentMandatePermission[],
): Promise<void> => {
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const normalizedPermissions = [...new Set(permissions)];
  if (
    decision === "accept"
    && (
      normalizedPermissions.length === 0
      || normalizedPermissions.some((permission) => !agentMandatePermissions.includes(permission))
    )
  ) {
    throw new Error("Invalid mandate consent");
  }
  const consentId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const sql = getSql();
  const rows = decision === "accept"
    ? await sql`
      WITH target AS (
        SELECT m.*, i.display_name
        FROM agent_representation_mandates m
        JOIN athlete_identities i
          ON i.workspace_id = m.workspace_id
          AND i.id = m.athlete_identity_id
        WHERE m.workspace_id = ${workspaceId}
          AND m.id = ${mandateId}::uuid
          AND m.status = 'requested'
          AND i.identity_kind = 'klique'
          AND i.klique_athlete_id = ${athleteId}
          AND ${normalizedPermissions} <@ m.permissions
        FOR UPDATE OF m
      ),
      consent AS (
        INSERT INTO agent_mandate_consents (
          id,
          workspace_id,
          agency_id,
          mandate_id,
          version,
          signer_type,
          signer_clerk_user_id,
          signer_name,
          permissions,
          sport_scope,
          territory_scope,
          statement_version,
          statement_snapshot,
          verification_status,
          verification_method,
          accepted_at,
          verified_at,
          verified_by_clerk_user_id
        )
        SELECT
          ${consentId}::uuid,
          workspace_id,
          agency_id,
          id,
          COALESCE(current_consent_version, 0) + 1,
          'athlete',
          ${clerkUserId},
          display_name,
          ${normalizedPermissions},
          sport_scope,
          territory_scope,
          'agent-mandate-consent-v1',
          'J accepte la connexion numerique KLIQUE et les permissions selectionnees. Cette acceptation ne constitue pas automatiquement un contrat professionnel de representation.',
          'verified',
          'klique_session',
          NOW(),
          NOW(),
          ${clerkUserId}
        FROM target
        RETURNING mandate_id, version
      ),
      updated AS (
        UPDATE agent_representation_mandates m
        SET
          permissions = ${normalizedPermissions},
          current_consent_version = consent.version,
          platform_relation_accepted_at = NOW(),
          status = CASE WHEN m.minor_status = 'adult' THEN 'active' ELSE 'requested' END,
          activated_at = CASE WHEN m.minor_status = 'adult' THEN NOW() ELSE NULL END,
          updated_at = NOW()
        FROM consent
        WHERE m.id = consent.mandate_id
        RETURNING m.*
      )
      INSERT INTO agent_mandate_events (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        event_type,
        actor_type,
        actor_clerk_user_id,
        payload
      )
      SELECT
        ${eventId}::uuid,
        workspace_id,
        agency_id,
        id,
        'consent_recorded',
        'athlete',
        ${clerkUserId},
        jsonb_build_object(
          'consentVersion', current_consent_version,
          'activated', status = 'active',
          'legalContractStatus', legal_contract_status
        )
      FROM updated
      RETURNING mandate_id
    `
    : await sql`
      WITH target AS (
        UPDATE agent_representation_mandates m
        SET
          status = ${decision === "refuse" ? "refused" : "revoked"},
          refused_at = CASE WHEN ${decision} = 'refuse' THEN NOW() ELSE refused_at END,
          revoked_at = CASE WHEN ${decision} = 'revoke' THEN NOW() ELSE revoked_at END,
          updated_at = NOW()
        FROM athlete_identities i
        WHERE m.workspace_id = ${workspaceId}
          AND m.id = ${mandateId}::uuid
          AND i.workspace_id = m.workspace_id
          AND i.id = m.athlete_identity_id
          AND i.identity_kind = 'klique'
          AND i.klique_athlete_id = ${athleteId}
          AND (
            (${decision} = 'refuse' AND m.status = 'requested')
            OR (${decision} = 'revoke' AND m.status IN ('requested', 'active', 'suspended'))
          )
        RETURNING m.*
      )
      INSERT INTO agent_mandate_events (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        event_type,
        actor_type,
        actor_clerk_user_id
      )
      SELECT
        ${eventId}::uuid,
        workspace_id,
        agency_id,
        id,
        ${decision === "refuse" ? "refused" : "revoked"},
        'athlete',
        ${clerkUserId}
      FROM target
      RETURNING mandate_id
    `;
  if (!rows[0]) throw new Error("Mandate response conflict");
};

export const createExternalConsentChallenge = async (
  context: AgentAccessContext,
  clerkUserId: string,
  input: {
    mandateId: string;
    email: string;
    tokenHash: string;
    consentUrl: string;
    expiresAt: string;
  },
): Promise<string> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@") || !input.tokenHash || !input.consentUrl.startsWith("http")) {
    throw new Error("Invalid external consent challenge");
  }
  const challengeId = crypto.randomUUID();
  const verificationId = crypto.randomUUID();
  const outboxId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    WITH target AS (
      SELECT m.*, i.identity_kind
      FROM agent_representation_mandates m
      JOIN athlete_identities i
        ON i.workspace_id = m.workspace_id
        AND i.id = m.athlete_identity_id
      WHERE m.workspace_id = ${context.agency.workspaceId}
        AND m.agency_id = ${context.agency.id}::uuid
        AND m.id = ${input.mandateId}::uuid
        AND m.status = 'requested'
        AND i.identity_kind = 'external'
      FOR UPDATE OF m
    ),
    revoked AS (
      UPDATE agent_external_consent_challenges c
      SET status = 'revoked'
      FROM target
      WHERE c.workspace_id = target.workspace_id
        AND c.mandate_id = target.id
        AND c.status = 'pending'
      RETURNING c.id
    ),
    cancelled_outbox AS (
      UPDATE agent_external_consent_outbox outbox
      SET status = 'cancelled'
      FROM revoked
      WHERE outbox.challenge_id = revoked.id
        AND outbox.status IN ('pending', 'failed')
    ),
    challenge AS (
      INSERT INTO agent_external_consent_challenges (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        athlete_identity_id,
        recipient_email,
        token_hash,
        expires_at
      )
      SELECT
        ${challengeId}::uuid,
        workspace_id,
        agency_id,
        id,
        athlete_identity_id,
        ${email},
        ${input.tokenHash},
        ${input.expiresAt}::timestamptz
      FROM target
      CROSS JOIN (SELECT COUNT(*) FROM revoked) revoked_dependency
      RETURNING *
    ),
    verification AS (
      INSERT INTO agent_external_identity_verifications (
        id,
        workspace_id,
        athlete_identity_id,
        verification_status,
        verification_method,
        verified_email,
        requested_by_agency_id
      )
      SELECT
        ${verificationId}::uuid,
        workspace_id,
        athlete_identity_id,
        'pending',
        'verified_email_link',
        ${email},
        agency_id
      FROM challenge
    ),
    outbox AS (
      INSERT INTO agent_external_consent_outbox (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        challenge_id,
        recipient_email,
        consent_url
      )
      SELECT
        ${outboxId}::uuid,
        workspace_id,
        agency_id,
        mandate_id,
        id,
        recipient_email,
        ${input.consentUrl}
      FROM challenge
    ),
    event AS (
      INSERT INTO agent_mandate_events (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        event_type,
        actor_type,
        actor_clerk_user_id,
        payload
      )
      SELECT
        ${eventId}::uuid,
        workspace_id,
        agency_id,
        mandate_id,
        'consent_requested',
        'agency',
        ${clerkUserId},
        jsonb_build_object('challengeCreated', TRUE, 'deliveryStatus', 'pending')
      FROM challenge
    )
    SELECT id FROM challenge
  `;
  if (!rows[0]) throw new Error("External mandate not found");
  return challengeId;
};

export type ExternalConsentSummary = {
  mandateId: string;
  athleteName: string;
  agencyName: string;
  agencyLegalName: string;
  agencyPresentation: string;
  agencyContactEmail: string;
  agencyPhone: string;
  agencyWebsite: string;
  agencyLogoUrl: string | null;
  sportScope: string[];
  territoryScope: string[];
  permissions: AgentMandatePermission[];
  minorStatus: AgentMandate["minorStatus"];
  startsOn: string | null;
  endsOn: string | null;
  expiresAt: string;
};

export const getExternalConsentSummary = async (
  tokenHash: string,
): Promise<ExternalConsentSummary | null> => {
  const sql = getSql();
  const rows = await sql`
    SELECT
      m.id AS mandate_id,
      i.display_name AS athlete_name,
      a.display_name AS agency_name,
      a.legal_name AS agency_legal_name,
      a.presentation AS agency_presentation,
      a.contact_email AS agency_contact_email,
      a.phone AS agency_phone,
      a.website AS agency_website,
      a.logo_url AS agency_logo_url,
      m.sport_scope,
      m.territory_scope,
      m.permissions,
      m.minor_status,
      m.starts_on,
      m.ends_on,
      c.expires_at
    FROM agent_external_consent_challenges c
    JOIN agent_representation_mandates m
      ON m.workspace_id = c.workspace_id
      AND m.agency_id = c.agency_id
      AND m.id = c.mandate_id
    JOIN athlete_identities i
      ON i.workspace_id = c.workspace_id
      AND i.id = c.athlete_identity_id
    JOIN agent_agencies a
      ON a.workspace_id = c.workspace_id
      AND a.id = c.agency_id
    WHERE c.token_hash = ${tokenHash}
      AND c.status = 'pending'
      AND c.expires_at >= NOW()
      AND m.status = 'requested'
    LIMIT 1
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    mandateId: asString(row.mandate_id),
    athleteName: asString(row.athlete_name),
    agencyName: asString(row.agency_name),
    agencyLegalName: asString(row.agency_legal_name),
    agencyPresentation: asString(row.agency_presentation),
    agencyContactEmail: asString(row.agency_contact_email),
    agencyPhone: asString(row.agency_phone),
    agencyWebsite: asString(row.agency_website),
    agencyLogoUrl: asNullableString(row.agency_logo_url),
    sportScope: asStringArray(row.sport_scope),
    territoryScope: asStringArray(row.territory_scope),
    permissions: asStringArray(row.permissions) as AgentMandatePermission[],
    minorStatus: asString(row.minor_status) as AgentMandate["minorStatus"],
    startsOn: asNullableDateString(row.starts_on, "externalConsent.startsOn"),
    endsOn: asNullableDateString(row.ends_on, "externalConsent.endsOn"),
    expiresAt: asString(row.expires_at),
  };
};

export const acceptExternalConsent = async (
  tokenHash: string,
  input: {
    signerName: string;
    permissions: AgentMandatePermission[];
    parentalAuthorityDeclared: boolean;
    managementTokenHash: string;
    managementUrl: string;
    managementExpiresAt: string;
  },
): Promise<{ activated: boolean }> => {
  const signerName = input.signerName.trim();
  const permissions = [...new Set(input.permissions)];
  if (
    !signerName
    || permissions.length === 0
    || permissions.some((permission) => !agentMandatePermissions.includes(permission))
    || !hasValidAgentPermissionDependencies(permissions)
    || !input.managementTokenHash
    || !input.managementUrl.startsWith("http")
  ) {
    throw new Error("Invalid external consent");
  }
  const summary = await getExternalConsentSummary(tokenHash);
  if (!summary) throw new Error("External consent conflict");
  if (summary.minorStatus === "minor" && !input.parentalAuthorityDeclared) {
    throw new Error("Parental authority declaration required");
  }
  const consentId = crypto.randomUUID();
  const declarationId = crypto.randomUUID();
  const verificationId = crypto.randomUUID();
  const consentEventId = crypto.randomUUID();
  const identityEventId = crypto.randomUUID();
  const managementTokenId = crypto.randomUUID();
  const confirmationOutboxId = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    WITH challenge AS (
      SELECT c.*, m.permissions, m.sport_scope, m.territory_scope, m.minor_status
      FROM agent_external_consent_challenges c
      JOIN agent_representation_mandates m
        ON m.workspace_id = c.workspace_id
        AND m.agency_id = c.agency_id
        AND m.id = c.mandate_id
      WHERE c.token_hash = ${tokenHash}
        AND c.status = 'pending'
        AND c.expires_at >= NOW()
        AND m.status = 'requested'
        AND ${permissions} <@ m.permissions
      FOR UPDATE OF c, m
    ),
    consent AS (
      INSERT INTO agent_mandate_consents (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        version,
        signer_type,
        signer_email,
        signer_name,
        permissions,
        sport_scope,
        territory_scope,
        statement_version,
        statement_snapshot,
        verification_status,
        verification_method,
        accepted_at,
        verified_at
      )
      SELECT
        ${consentId}::uuid,
        workspace_id,
        agency_id,
        mandate_id,
        1,
        CASE WHEN minor_status = 'adult' THEN 'athlete' ELSE 'legal_representative' END,
        recipient_email,
        ${signerName},
        ${permissions},
        sport_scope,
        territory_scope,
        'agent-mandate-consent-v1',
        'J accepte la connexion numerique KLIQUE et les permissions selectionnees. Cette acceptation ne constitue pas automatiquement un contrat professionnel de representation.',
        'verified',
        'verified_email_link',
        NOW(),
        NOW()
      FROM challenge
      RETURNING *
    ),
    parental_declaration AS (
      INSERT INTO agent_parental_authority_declarations (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        consent_id,
        declaration_version,
        declaration_snapshot,
        declared_by_name,
        declared_by_email,
        declared_at,
        authority_verification_status
      )
      SELECT
        ${declarationId}::uuid,
        consent.workspace_id,
        consent.agency_id,
        consent.mandate_id,
        consent.id,
        'agent-parental-authority-declaration-v1',
        'Je déclare être le représentant légal habilité à décider pour cette personne mineure.',
        consent.signer_name,
        consent.signer_email,
        NOW(),
        'pending'
      FROM consent
      JOIN challenge ON challenge.mandate_id = consent.mandate_id
      WHERE challenge.minor_status = 'minor'
        AND ${input.parentalAuthorityDeclared}
      RETURNING consent_id
    ),
    verification AS (
      INSERT INTO agent_external_identity_verifications (
        id,
        workspace_id,
        athlete_identity_id,
        verification_status,
        verification_method,
        verified_email,
        requested_by_agency_id,
        verified_at
      )
      SELECT
        ${verificationId}::uuid,
        workspace_id,
        athlete_identity_id,
        'verified',
        'verified_email_link',
        recipient_email,
        agency_id,
        NOW()
      FROM challenge
      RETURNING id
    ),
    updated_mandate AS (
      UPDATE agent_representation_mandates m
      SET
        permissions = ${permissions},
        current_consent_version = consent.version,
        platform_relation_accepted_at = NOW(),
        status = CASE WHEN m.minor_status = 'adult' THEN 'active' ELSE 'requested' END,
        activated_at = CASE WHEN m.minor_status = 'adult' THEN NOW() ELSE NULL END,
        updated_at = NOW()
      FROM consent
      WHERE m.id = consent.mandate_id
      RETURNING m.*
    ),
    used AS (
      UPDATE agent_external_consent_challenges c
      SET status = 'used', used_at = NOW()
      FROM challenge
      WHERE c.id = challenge.id
      RETURNING c.id
    ),
    management_token AS (
      INSERT INTO agent_external_authorization_tokens (
        id, workspace_id, agency_id, mandate_id, athlete_identity_id,
        recipient_email, token_hash, expires_at
      )
      SELECT
        ${managementTokenId}::uuid,
        challenge.workspace_id,
        challenge.agency_id,
        challenge.mandate_id,
        challenge.athlete_identity_id,
        challenge.recipient_email,
        ${input.managementTokenHash},
        ${input.managementExpiresAt}::timestamptz
      FROM challenge, used
      RETURNING *
    ),
    confirmation_email AS (
      INSERT INTO agent_external_authorization_outbox (
        id, workspace_id, agency_id, mandate_id, authorization_token_id,
        recipient_email, recipient_kind, message_kind, management_url,
        permissions, valid_until, idempotency_key
      )
      SELECT
        ${confirmationOutboxId}::uuid,
        management_token.workspace_id,
        management_token.agency_id,
        management_token.mandate_id,
        management_token.id,
        management_token.recipient_email,
        'athlete',
        'accepted_confirmation',
        ${input.managementUrl},
        ${permissions},
        management_token.expires_at,
        ${`external-acceptance:${confirmationOutboxId}`}
      FROM management_token
      RETURNING id
    ),
    identity_event AS (
      INSERT INTO agent_mandate_events (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        event_type,
        actor_type,
        payload
      )
      SELECT
        ${identityEventId}::uuid,
        workspace_id,
        agency_id,
        id,
        'identity_verified',
        'athlete',
        jsonb_build_object('method', 'verified_email_link')
      FROM updated_mandate
    ),
    agency_notification AS (
      INSERT INTO agent_mandate_notifications (
        id, workspace_id, agency_id, mandate_id, recipient_clerk_user_id,
        type, title, body, action_href
      )
      SELECT
        gen_random_uuid(),
        updated_mandate.workspace_id,
        updated_mandate.agency_id,
        updated_mandate.id,
        membership.clerk_user_id,
        ${`external_consent_recorded_${consentEventId}`},
        'Consentement externe enregistré',
        CASE
          WHEN updated_mandate.status = 'active'
            THEN 'L’athlète externe a accepté les autorisations numériques.'
          ELSE 'Le consentement a été enregistré et requiert la validation du représentant légal.'
        END,
        '/agent/mandates'
      FROM updated_mandate
      JOIN agent_agency_memberships membership
        ON membership.workspace_id = updated_mandate.workspace_id
        AND membership.agency_id = updated_mandate.agency_id
        AND membership.status = 'active'
    )
    INSERT INTO agent_mandate_events (
      id,
      workspace_id,
      agency_id,
      mandate_id,
      event_type,
      actor_type,
      payload
    )
    SELECT
      ${consentEventId}::uuid,
      updated_mandate.workspace_id,
      updated_mandate.agency_id,
      updated_mandate.id,
      'consent_recorded',
      'athlete',
      jsonb_build_object(
        'consentVersion', current_consent_version,
        'activated', status = 'active',
        'guardianRequired', minor_status <> 'adult',
        'parentalAuthorityDeclaration',
          CASE
            WHEN minor_status = 'minor' THEN jsonb_build_object(
              'version', 'agent-parental-authority-declaration-v1',
              'declaredAt', NOW(),
              'authorityVerificationStatus', 'pending'
            )
            ELSE NULL
          END
      )
    FROM updated_mandate
    CROSS JOIN confirmation_email
    RETURNING (payload ->> 'activated')::boolean AS activated
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("External consent conflict");
  return { activated: Boolean(row.activated) };
};

export const verifyAgentMandateGuardian = async (
  workspaceId: string,
  actorClerkUserId: string,
  mandateId: string,
  input: {
    representativeName: string;
    representativeEmail: string;
    relationshipToAthlete: string;
    evidenceReferenceHash: string;
  },
): Promise<void> => {
  const representativeName = input.representativeName.trim();
  const representativeEmail = input.representativeEmail.trim().toLowerCase();
  const relationship = input.relationshipToAthlete.trim();
  const evidenceHash = input.evidenceReferenceHash.trim();
  if (!representativeName || !representativeEmail.includes("@") || !relationship || !evidenceHash) {
    throw new Error("Invalid guardian verification");
  }
  const verificationId = crypto.randomUUID();
  const guardianConsentId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    WITH target AS (
      SELECT
        m.*,
        c.id AS athlete_consent_id,
        c.version AS athlete_consent_version,
        i.identity_kind,
        CASE
          WHEN i.identity_kind = 'klique' THEN TRUE
          ELSE EXISTS (
            SELECT 1
            FROM agent_external_identity_verifications verification
            WHERE verification.workspace_id = m.workspace_id
              AND verification.athlete_identity_id = m.athlete_identity_id
              AND verification.verification_status = 'verified'
              AND (verification.expires_at IS NULL OR verification.expires_at >= NOW())
          )
        END AS identity_verified
      FROM agent_representation_mandates m
      JOIN athlete_identities i
        ON i.workspace_id = m.workspace_id
        AND i.id = m.athlete_identity_id
      JOIN agent_mandate_consents c
        ON c.workspace_id = m.workspace_id
        AND c.mandate_id = m.id
        AND c.version = m.current_consent_version
        AND c.verification_status = 'verified'
      WHERE m.workspace_id = ${workspaceId}
        AND m.id = ${mandateId}::uuid
        AND m.status = 'requested'
        AND m.minor_status = 'minor'
      FOR UPDATE OF m
    ),
    guardian_consent AS (
      INSERT INTO agent_mandate_consents (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        version,
        signer_type,
        signer_email,
        signer_name,
        permissions,
        sport_scope,
        territory_scope,
        statement_version,
        statement_snapshot,
        verification_status,
        verification_method,
        accepted_at,
        verified_at,
        verified_by_clerk_user_id
      )
      SELECT
        ${guardianConsentId}::uuid,
        workspace_id,
        agency_id,
        id,
        athlete_consent_version + 1,
        'legal_representative',
        ${representativeEmail},
        ${representativeName},
        permissions,
        sport_scope,
        territory_scope,
        'agent-mandate-guardian-consent-v1',
        'Je confirme être le représentant légal vérifié et autorise la connexion numérique KLIQUE selon les permissions indiquées. Cette validation ne constitue pas automatiquement un contrat professionnel.',
        'verified',
        'admin_review',
        NOW(),
        NOW(),
        ${actorClerkUserId}
      FROM target
      RETURNING *
    ),
    guardian AS (
      INSERT INTO agent_guardian_verifications (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        consent_id,
        representative_name,
        relationship_to_athlete,
        verification_status,
        verification_method,
        evidence_reference_hash,
        verified_by_clerk_user_id,
        verified_at
      )
      SELECT
        ${verificationId}::uuid,
        workspace_id,
        agency_id,
        mandate_id,
        id,
        ${representativeName},
        ${relationship},
        'verified',
        'admin_review',
        ${evidenceHash},
        ${actorClerkUserId},
        NOW()
      FROM guardian_consent
      RETURNING *
    ),
    verified_declaration AS (
      UPDATE agent_parental_authority_declarations declaration
      SET
        authority_verification_status = 'verified',
        guardian_verification_id = guardian.id,
        verified_at = guardian.verified_at
      FROM guardian, target
      WHERE declaration.consent_id = target.athlete_consent_id
        AND declaration.mandate_id = guardian.mandate_id
        AND declaration.authority_verification_status = 'pending'
      RETURNING declaration.id
    ),
    activated AS (
      UPDATE agent_representation_mandates m
      SET
        status = 'active',
        current_consent_version = guardian_consent.version,
        activated_at = NOW(),
        updated_at = NOW()
      FROM guardian, target, guardian_consent, verified_declaration
      WHERE m.id = guardian.mandate_id
        AND target.identity_verified
      RETURNING m.*
    )
    INSERT INTO agent_mandate_events (
      id,
      workspace_id,
      agency_id,
      mandate_id,
      event_type,
      actor_type,
      actor_clerk_user_id,
      payload
    )
    SELECT
      ${eventId}::uuid,
      workspace_id,
      agency_id,
      id,
      'guardian_verified',
      'admin',
      ${actorClerkUserId},
      jsonb_build_object('activated', TRUE)
    FROM activated
    RETURNING mandate_id
  `;
  if (!rows[0]) throw new Error("Guardian verification conflict");
};

export const expireDueAgentMandates = async (): Promise<number> => {
  const sql = getSql();
  const rows = await sql`
    WITH expired AS (
      UPDATE agent_representation_mandates
      SET
        status = 'expired',
        expired_at = NOW(),
        updated_at = NOW()
      WHERE status IN ('active', 'suspended')
        AND ends_on IS NOT NULL
        AND ends_on < CURRENT_DATE
      RETURNING workspace_id, agency_id, id
    ),
    events AS (
      INSERT INTO agent_mandate_events (
        id,
        workspace_id,
        agency_id,
        mandate_id,
        event_type,
        actor_type,
        payload
      )
      SELECT
        md5(id::text || clock_timestamp()::text)::uuid,
        workspace_id,
        agency_id,
        id,
        'expired',
        'system',
        jsonb_build_object('reason', 'end_date_elapsed')
      FROM expired
    )
    SELECT COUNT(*)::int AS count FROM expired
  `;
  return Number((rows[0] as Record<string, unknown> | undefined)?.count ?? 0);
};

export const verifyAgentMandateAgeStatus = async (
  workspaceId: string,
  actorClerkUserId: string,
  mandateId: string,
  minorStatus: "adult" | "minor",
  evidenceReferenceHash: string,
): Promise<void> => {
  const evidenceHash = evidenceReferenceHash.trim();
  if (!evidenceHash) throw new Error("Invalid age verification");
  const eventId = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    WITH verified_target AS (
      SELECT
        m.id,
        CASE
          WHEN i.identity_kind = 'klique' THEN TRUE
          ELSE EXISTS (
            SELECT 1
            FROM agent_external_identity_verifications verification
            WHERE verification.workspace_id = m.workspace_id
              AND verification.athlete_identity_id = m.athlete_identity_id
              AND verification.verification_status = 'verified'
              AND (verification.expires_at IS NULL OR verification.expires_at >= NOW())
          )
        END AS identity_verified
      FROM agent_representation_mandates m
      JOIN athlete_identities i
        ON i.workspace_id = m.workspace_id
        AND i.id = m.athlete_identity_id
      WHERE m.workspace_id = ${workspaceId}
        AND m.id = ${mandateId}::uuid
        AND m.status = 'requested'
        AND m.minor_status = 'unknown'
      FOR UPDATE OF m
    ),
    updated AS (
      UPDATE agent_representation_mandates m
      SET
        minor_status = ${minorStatus},
        status = CASE
          WHEN ${minorStatus} = 'adult'
            AND m.platform_relation_accepted_at IS NOT NULL
            AND m.current_consent_version IS NOT NULL
            AND verified_target.identity_verified
          THEN 'active'
          ELSE m.status
        END,
        activated_at = CASE
          WHEN ${minorStatus} = 'adult'
            AND m.platform_relation_accepted_at IS NOT NULL
            AND m.current_consent_version IS NOT NULL
            AND verified_target.identity_verified
          THEN COALESCE(m.activated_at, NOW())
          ELSE m.activated_at
        END,
        updated_at = NOW()
      FROM verified_target
      WHERE m.id = verified_target.id
      RETURNING m.*
    )
    INSERT INTO agent_mandate_events (
      id,
      workspace_id,
      agency_id,
      mandate_id,
      event_type,
      actor_type,
      actor_clerk_user_id,
      payload
    )
    SELECT
      ${eventId}::uuid,
      workspace_id,
      agency_id,
      id,
      'age_verified',
      'admin',
      ${actorClerkUserId},
      jsonb_build_object(
        'minorStatus', minor_status,
        'evidenceReferenceHash', ${evidenceHash}::text,
        'activated', status = 'active'
      )
    FROM updated
    RETURNING mandate_id
  `;
  if (!rows[0]) throw new Error("Age verification conflict");
};

export type CreateExternalAthleteInput = {
  displayName: string;
  sport: string;
  clubTeam: string;
  positionDiscipline: string;
  availability: string;
  shortPresentation: string;
  sourceLabel: string;
};

export const createExternalAthlete = async (
  context: AgentAccessContext,
  clerkUserId: string,
  input: CreateExternalAthleteInput,
): Promise<{ athleteIdentityId: string; portfolioEntryId: string }> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) {
    throw new Error("Fixtures are read-only");
  }
  const displayName = input.displayName.trim();
  const sport = input.sport.trim();
  const sourceLabel = input.sourceLabel.trim();
  if (!displayName || !sport || !sourceLabel) throw new Error("Invalid external athlete");
  if (displayName.length > 160 || sport.length > 80 || sourceLabel.length > 160) {
    throw new Error("Invalid external athlete");
  }

  const identityId = crypto.randomUUID();
  const profileVersionId = crypto.randomUUID();
  const portfolioEntryId = crypto.randomUUID();
  const sql = getSql();
  const duplicateRows = await sql`
    SELECT id
    FROM athlete_identities
    WHERE workspace_id = ${context.agency.workspaceId}
      AND lower(btrim(display_name)) = lower(btrim(${displayName}))
      AND lower(btrim(sport)) = lower(btrim(${sport}))
      AND verification_status IN ('proposed', 'verified')
    LIMIT 1
  `;
  if (duplicateRows[0]) throw new Error("External athlete duplicate candidate");
  const rows = await sql`
    WITH agency AS (
      SELECT id, workspace_id, external_athlete_quota
      FROM agent_agencies
      WHERE workspace_id = ${context.agency.workspaceId}
        AND id = ${context.agency.id}::uuid
        AND status = 'active'
      FOR UPDATE
    ),
    current_usage AS (
      SELECT COUNT(*)::int AS used
      FROM agency_portfolio_entries p
      JOIN athlete_identities i
        ON i.workspace_id = p.workspace_id
        AND i.id = p.athlete_identity_id
      WHERE p.workspace_id = ${context.agency.workspaceId}
        AND p.agency_id = ${context.agency.id}::uuid
        AND p.status <> 'former'
        AND i.identity_kind = 'external'
    ),
    inserted_identity AS (
      INSERT INTO athlete_identities (
        id,
        workspace_id,
        identity_kind,
        display_name,
        sport,
        verification_status,
        created_by_agency_id,
        created_by_clerk_user_id
      )
      SELECT
        ${identityId}::uuid,
        agency.workspace_id,
        'external',
        ${displayName},
        ${sport},
        'proposed',
        agency.id,
        ${clerkUserId}
      FROM agency, current_usage
      WHERE agency.external_athlete_quota IS NULL
        OR current_usage.used < agency.external_athlete_quota
      RETURNING id, workspace_id
    ),
    inserted_profile AS (
      INSERT INTO external_athlete_profile_versions (
        id,
        workspace_id,
        athlete_identity_id,
        version,
        club_team,
        position_discipline,
        availability,
        short_presentation,
        evidence_level,
        source_label,
        created_by_clerk_user_id
      )
      SELECT
        ${profileVersionId}::uuid,
        workspace_id,
        id,
        1,
        ${input.clubTeam.trim()},
        ${input.positionDiscipline.trim()},
        ${input.availability.trim()},
        ${input.shortPresentation.trim()},
        'declared',
        ${sourceLabel},
        ${clerkUserId}
      FROM inserted_identity
      RETURNING athlete_identity_id
    )
    INSERT INTO agency_portfolio_entries (
      id,
      workspace_id,
      agency_id,
      athlete_identity_id,
      status,
      availability,
      created_by_clerk_user_id
    )
    SELECT
      ${portfolioEntryId}::uuid,
      ${context.agency.workspaceId},
      ${context.agency.id}::uuid,
      inserted_profile.athlete_identity_id,
      'prospect',
      ${input.availability.trim()},
      ${clerkUserId}
    FROM inserted_profile
    RETURNING id, athlete_identity_id
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("External athlete quota reached");
  return {
    athleteIdentityId: asString(row.athlete_identity_id),
    portfolioEntryId: asString(row.id),
  };
};

export const updateAgentAgency = async (
  context: AgentAccessContext,
  agency: AgentAgency,
): Promise<AgentAgency> => {
  assertAgentPermission(context, "agency_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  if (
    !agency.displayName.trim()
    || !agency.contactEmail.trim()
    || agency.sports.length > 24
    || agency.countries.length > 64
  ) {
    throw new Error("Invalid agency profile");
  }
  let website: string;
  let socialLinks: AgentAgency["socialLinks"];
  try {
    website = normalizeAgentUrl(agency.website);
    socialLinks = agency.socialLinks.map((item) => ({
      ...item,
      url: normalizeAgentUrl(item.url),
    }));
  } catch {
    throw new Error("Invalid agency URL");
  }
  const sql = getSql();
  const rows = await sql`
    UPDATE agent_agencies
    SET
      display_name = ${agency.displayName.trim()},
      legal_name = ${agency.legalName.trim()},
      agency_kind = ${agency.agencyKind},
      logo_url = ${agency.logoUrl},
      contact_email = ${agency.contactEmail.trim().toLowerCase()},
      phone = ${agency.phone.trim()},
      website = ${website},
      presentation = ${agency.presentation.trim()},
      sports = ${agency.sports},
      countries = ${agency.countries},
      licences = ${JSON.stringify(agency.licences)}::jsonb,
      social_links = ${JSON.stringify(socialLinks)}::jsonb,
      athlete_quota = ${agency.athleteQuota},
      external_athlete_quota = ${agency.externalAthleteQuota},
      updated_at = NOW()
    WHERE workspace_id = ${context.agency.workspaceId}
      AND id = ${context.agency.id}::uuid
      AND status <> 'archived'
    RETURNING *
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("Agency not found");
  return mapAgency(row);
};

export const updateAgentCollaborator = async (
  context: AgentAccessContext,
  membershipId: string,
  input: { role: AgentRole; status: AgentCollaborator["status"] },
): Promise<AgentCollaborator> => {
  assertAgentPermission(context, "members_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const sql = getSql();
  const rows = await sql`
    WITH owner_count AS (
      SELECT COUNT(*)::int AS value
      FROM agent_agency_memberships
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND role = 'owner'
        AND status = 'active'
    ),
    target AS (
      SELECT *
      FROM agent_agency_memberships
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND id = ${membershipId}::uuid
      FOR UPDATE
    )
    UPDATE agent_agency_memberships m
    SET
      role = ${input.role},
      status = ${input.status},
      suspended_at = CASE WHEN ${input.status} = 'suspended' THEN NOW() ELSE NULL END,
      revoked_at = CASE WHEN ${input.status} = 'revoked' THEN NOW() ELSE NULL END,
      updated_at = NOW()
    FROM target, owner_count
    WHERE m.id = target.id
      AND NOT (
        target.role = 'owner'
        AND target.status = 'active'
        AND owner_count.value = 1
        AND (${input.role} <> 'owner' OR ${input.status} <> 'active')
      )
    RETURNING m.id, m.clerk_user_id, m.role, m.status
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("Last active owner cannot be changed");
  return {
    membershipId: asString(row.id),
    displayName: asString(row.clerk_user_id),
    email: "",
    role: asString(row.role) as AgentRole,
    status: asString(row.status) as AgentCollaborator["status"],
  };
};

export const listAgentPrivateNotes = async (
  context: AgentAccessContext,
  athleteIdentityId: string,
): Promise<AgentPrivateNote[]> => {
  assertAgentPermission(context, "notes_read");
  if (isAgentFixturesEnabled()) return [];
  const sql = getSql();
  const rows = await sql`
    SELECT n.*
    FROM agency_private_notes n
    JOIN agency_portfolio_entries p
      ON p.workspace_id = n.workspace_id
      AND p.agency_id = n.agency_id
      AND p.athlete_identity_id = n.athlete_identity_id
    WHERE n.workspace_id = ${context.agency.workspaceId}
      AND n.agency_id = ${context.agency.id}::uuid
      AND n.athlete_identity_id = ${athleteIdentityId}::uuid
    ORDER BY n.created_at DESC
  `;
  return rows.map((row) => {
    const value = row as Record<string, unknown>;
    return {
      id: asString(value.id),
      athleteIdentityId: asString(value.athlete_identity_id),
      body: asString(value.body),
      authorClerkUserId: asString(value.author_clerk_user_id),
      createdAt: asString(value.created_at),
      updatedAt: asString(value.updated_at),
    };
  });
};

export const createAgentPrivateNote = async (
  context: AgentAccessContext,
  clerkUserId: string,
  athleteIdentityId: string,
  body: string,
): Promise<AgentPrivateNote> => {
  assertAgentPermission(context, "notes_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const normalizedBody = body.trim();
  if (!normalizedBody || normalizedBody.length > 4000) throw new Error("Invalid note");
  const id = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    INSERT INTO agency_private_notes (
      id,
      workspace_id,
      agency_id,
      athlete_identity_id,
      body,
      author_clerk_user_id
    )
    SELECT
      ${id}::uuid,
      p.workspace_id,
      p.agency_id,
      p.athlete_identity_id,
      ${normalizedBody},
      ${clerkUserId}
    FROM agency_portfolio_entries p
    WHERE p.workspace_id = ${context.agency.workspaceId}
      AND p.agency_id = ${context.agency.id}::uuid
      AND p.athlete_identity_id = ${athleteIdentityId}::uuid
      AND p.status <> 'former'
    RETURNING *
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("Portfolio athlete not found");
  return {
    id: asString(row.id),
    athleteIdentityId: asString(row.athlete_identity_id),
    body: asString(row.body),
    authorClerkUserId: asString(row.author_clerk_user_id),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
};

export const createAgentInvitationIntent = async (
  context: AgentAccessContext,
  clerkUserId: string,
  email: string,
  role: AgentRole,
): Promise<string> => {
  assertAgentPermission(context, "members_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes("@")) throw new Error("Invalid invitation");
  const id = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    INSERT INTO agent_agency_invitations (
      id,
      workspace_id,
      agency_id,
      email,
      role,
      status,
      invited_by_clerk_user_id
    )
    VALUES (
      ${id}::uuid,
      ${context.agency.workspaceId},
      ${context.agency.id}::uuid,
      ${normalizedEmail},
      ${role},
      'invited',
      ${clerkUserId}
    )
    ON CONFLICT (workspace_id, agency_id, lower(btrim(email)))
      WHERE status = 'invited'
    DO NOTHING
    RETURNING id
  `;
  if (!rows[0]) throw new Error("Invitation already exists");
  return id;
};

export const finalizeAgentInvitation = async (
  context: AgentAccessContext,
  invitationId: string,
  clerkInvitationId: string,
): Promise<void> => {
  const sql = getSql();
  const rows = await sql`
    UPDATE agent_agency_invitations
    SET clerk_invitation_id = ${clerkInvitationId}, updated_at = NOW()
    WHERE workspace_id = ${context.agency.workspaceId}
      AND agency_id = ${context.agency.id}::uuid
      AND id = ${invitationId}::uuid
      AND status = 'invited'
      AND clerk_invitation_id IS NULL
    RETURNING id
  `;
  if (!rows[0]) throw new Error("Invitation finalization failed");
};

export const revokeFailedAgentInvitation = async (
  context: AgentAccessContext,
  invitationId: string,
): Promise<void> => {
  const sql = getSql();
  await sql`
    UPDATE agent_agency_invitations
    SET status = 'revoked', revoked_at = NOW(), updated_at = NOW()
    WHERE workspace_id = ${context.agency.workspaceId}
      AND agency_id = ${context.agency.id}::uuid
      AND id = ${invitationId}::uuid
      AND status = 'invited'
  `;
};

export const acceptAgentInvitation = async (
  clerkUserId: string,
  verifiedEmails: string[],
  metadata: Record<string, unknown>,
  acceptanceToken?: string | null,
): Promise<AgentAccessContext | null> => {
  if (!isAgentAccessEnabled() || isAgentFixturesEnabled()) {
    return getAgentAccessContext(clerkUserId);
  }
  const existingContext = await getAgentAccessContext(clerkUserId);
  if (existingContext) return existingContext;
  const agencyId = typeof metadata.agentAgencyId === "string" ? metadata.agentAgencyId.trim() : "";
  const workspaceId = typeof metadata.agentWorkspaceId === "string" ? metadata.agentWorkspaceId.trim() : "";
  const normalizedToken = acceptanceToken?.trim() ?? "";
  const acceptanceTokenHash = normalizedToken
    ? hashAgentInvitationToken(normalizedToken)
    : "";
  if (
    verifiedEmails.length === 0
    || (!acceptanceTokenHash && (!agencyId || !workspaceId))
  ) return null;
  const sql = getSql();
  const membershipId = crypto.randomUUID();
  const rows = await sql`
    WITH claimed AS (
      SELECT i.id, i.workspace_id, i.agency_id, i.role
      FROM agent_agency_invitations i
      JOIN agent_agencies a
        ON a.workspace_id = i.workspace_id
        AND a.id = i.agency_id
        AND (
          a.status = 'active'
          OR (a.status = 'draft' AND i.role = 'owner')
        )
      WHERE i.status = 'invited'
        AND lower(btrim(i.email)) = ANY(${verifiedEmails})
        AND (
          (
            ${acceptanceTokenHash || null}::text IS NOT NULL
            AND i.acceptance_token_hash = ${acceptanceTokenHash || null}
            AND i.expires_at > NOW()
          )
          OR (
            ${acceptanceTokenHash || null}::text IS NULL
            AND i.workspace_id = ${workspaceId}
            AND i.agency_id = ${agencyId || null}::uuid
          )
        )
      ORDER BY i.created_at ASC
      LIMIT 1
      FOR UPDATE OF i SKIP LOCKED
    ),
    inserted AS (
      INSERT INTO agent_agency_memberships (
        id,
        workspace_id,
        agency_id,
        clerk_user_id,
        role,
        status,
        invitation_id
      )
      SELECT
        ${membershipId}::uuid,
        workspace_id,
        agency_id,
        ${clerkUserId},
        role,
        'active',
        id
      FROM claimed
      ON CONFLICT (workspace_id, agency_id, clerk_user_id)
      DO UPDATE SET
        role = EXCLUDED.role,
        status = 'active',
        suspended_at = NULL,
        revoked_at = NULL,
        updated_at = NOW()
      RETURNING workspace_id, agency_id
    )
    UPDATE agent_agency_invitations i
    SET
      status = 'accepted',
      accepted_clerk_user_id = ${clerkUserId},
      accepted_at = NOW(),
      acceptance_token_hash = NULL,
      updated_at = NOW()
    FROM claimed, inserted
    WHERE i.id = claimed.id
    RETURNING i.workspace_id, i.agency_id
  `;
  if (!rows[0]) return null;
  const acceptedAgencyId = asString(rows[0].agency_id);
  const acceptedWorkspaceId = asString(rows[0].workspace_id);
  const activeContext = await getAgentAccessContext(clerkUserId, acceptedAgencyId);
  if (activeContext) return activeContext;
  const pendingOwnerRows = await sql`
    SELECT m.id AS membership_id, m.workspace_id, m.agency_id, m.clerk_user_id, m.role, a.*
    FROM agent_agency_memberships m
    JOIN agent_agencies a
      ON a.workspace_id = m.workspace_id
      AND a.id = m.agency_id
    WHERE m.clerk_user_id = ${clerkUserId}
      AND m.workspace_id = ${acceptedWorkspaceId}
      AND m.agency_id = ${acceptedAgencyId}::uuid
      AND m.status = 'active'
      AND m.role = 'owner'
      AND a.status = 'draft'
    LIMIT 1
  `;
  const pendingOwner = pendingOwnerRows[0] as Record<string, unknown> | undefined;
  if (!pendingOwner) return null;
  return {
    agency: mapAgency(pendingOwner),
    membership: {
      id: asString(pendingOwner.membership_id),
      workspaceId: asString(pendingOwner.workspace_id),
      agencyId: asString(pendingOwner.agency_id),
      clerkUserId: asString(pendingOwner.clerk_user_id),
      role: "owner",
      status: "active",
      permissions: resolveAgentPermissions("owner"),
    },
  };
};

export const reconcileAgentAthleteIdentities = async (
  workspaceId: string,
  actorClerkUserId: string,
  input: { sourceIdentityId: string; targetIdentityId: string; reason: string },
): Promise<{ sourceIdentityId: string; targetIdentityId: string }> => {
  const reason = input.reason.trim();
  if (!reason || input.sourceIdentityId === input.targetIdentityId) {
    throw new Error("Invalid identity reconciliation");
  }
  const eventId = crypto.randomUUID();
  const sql = getSql();
  const rows = await sql`
    WITH source AS (
      SELECT id
      FROM athlete_identities
      WHERE workspace_id = ${workspaceId}
        AND id = ${input.sourceIdentityId}::uuid
        AND identity_kind = 'external'
        AND verification_status IN ('proposed', 'verified')
      FOR UPDATE
    ),
    target AS (
      SELECT id
      FROM athlete_identities
      WHERE workspace_id = ${workspaceId}
        AND id = ${input.targetIdentityId}::uuid
        AND identity_kind = 'klique'
        AND verification_status <> 'archived'
      FOR UPDATE
    ),
    merged AS (
      UPDATE athlete_identities i
      SET
        verification_status = 'merged',
        merged_into_id = target.id,
        updated_at = NOW()
      FROM source, target
      WHERE i.workspace_id = ${workspaceId}
        AND i.id = source.id
      RETURNING i.id AS source_id, target.id AS target_id
    )
    INSERT INTO athlete_identity_merge_events (
      id,
      workspace_id,
      source_identity_id,
      target_identity_id,
      actor_clerk_user_id,
      reason
    )
    SELECT
      ${eventId}::uuid,
      ${workspaceId},
      source_id,
      target_id,
      ${actorClerkUserId},
      ${reason}
    FROM merged
    RETURNING source_identity_id, target_identity_id
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("Identity reconciliation conflict");
  return {
    sourceIdentityId: asString(row.source_identity_id),
    targetIdentityId: asString(row.target_identity_id),
  };
};

export type AgentInvitationSummary = {
  id: string;
  email: string;
  role: AgentRole;
  status: "invited" | "accepted" | "expired" | "revoked";
  createdAt: string;
  expiresAt: string | null;
};

export const listAgentInvitations = async (
  context: AgentAccessContext,
): Promise<AgentInvitationSummary[]> => {
  assertAgentPermission(context, "members_manage");
  if (isAgentFixturesEnabled()) return [];
  const rows = await getSql()`
    SELECT id, email, role, status, created_at, expires_at
    FROM agent_agency_invitations
    WHERE workspace_id = ${context.agency.workspaceId}
      AND agency_id = ${context.agency.id}::uuid
    ORDER BY created_at DESC
  `;
  return rows.map((row) => ({
    id: asString(row.id),
    email: asString(row.email),
    role: asString(row.role) as AgentRole,
    status: asString(row.status) as AgentInvitationSummary["status"],
    createdAt: asString(row.created_at),
    expiresAt: row.expires_at ? asString(row.expires_at) : null,
  }));
};

export const revokeAgentInvitation = async (
  context: AgentAccessContext,
  invitationId: string,
): Promise<string | null> => {
  assertAgentPermission(context, "members_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const rows = await getSql()`
    UPDATE agent_agency_invitations
    SET status = 'revoked', revoked_at = NOW(), updated_at = NOW()
    WHERE workspace_id = ${context.agency.workspaceId}
      AND agency_id = ${context.agency.id}::uuid
      AND id = ${invitationId}::uuid
      AND status = 'invited'
    RETURNING clerk_invitation_id
  `;
  if (!rows[0]) throw new Error("Invitation not found");
  return rows[0].clerk_invitation_id ? asString(rows[0].clerk_invitation_id) : null;
};

export const createAgentAgencyForAdmin = async (
  workspaceId: string,
  actorClerkUserId: string,
  input: Pick<AgentAgency, "displayName" | "legalName" | "agencyKind" | "contactEmail" | "sports" | "countries" | "athleteQuota" | "externalAthleteQuota" | "directoryVisibility">,
): Promise<AgentAgency> => {
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  if (!input.displayName.trim() || !input.contactEmail.includes("@")) {
    throw new Error("Invalid agency profile");
  }
  const rows = await getSql()`
    INSERT INTO agent_agencies (
      id, workspace_id, display_name, legal_name, agency_kind, contact_email,
      sports, countries, athlete_quota, external_athlete_quota, directory_visibility, status,
      created_by_clerk_user_id
    )
    VALUES (
      ${crypto.randomUUID()}::uuid, ${workspaceId}, ${input.displayName.trim()},
      ${input.legalName.trim()}, ${input.agencyKind}, ${input.contactEmail.trim().toLowerCase()},
      ${input.sports}, ${input.countries}, ${input.athleteQuota},
      ${input.externalAthleteQuota}, ${input.directoryVisibility}, 'draft', ${actorClerkUserId}
    )
    RETURNING *
  `;
  return mapAgency(rows[0] as Record<string, unknown>);
};

export const updateAgentAgencyForAdmin = async (
  workspaceId: string,
  agencyId: string,
  input: { status: AgentAgency["status"]; athleteQuota: number | null; externalAthleteQuota: number | null },
): Promise<AgentAgency> => {
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const rows = await getSql()`
    UPDATE agent_agencies
    SET
      status = ${input.status},
      athlete_quota = ${input.athleteQuota},
      external_athlete_quota = ${input.externalAthleteQuota},
      updated_at = NOW()
    WHERE workspace_id = ${workspaceId}
      AND id = ${agencyId}::uuid
      AND status <> 'archived'
      AND (
        ${input.status} <> 'active'
        OR EXISTS (
          SELECT 1
          FROM agent_agency_memberships membership
          WHERE membership.workspace_id = agent_agencies.workspace_id
            AND membership.agency_id = agent_agencies.id
            AND membership.role = 'owner'
            AND membership.status = 'active'
        )
      )
    RETURNING *
  `;
  if (!rows[0]) {
    throw new Error(input.status === "active"
      ? "Agency activation requires an active owner"
      : "Agency not found");
  }
  return mapAgency(rows[0] as Record<string, unknown>);
};

export type AgentIdentityIncident = {
  externalIdentityId: string;
  externalName: string;
  sport: string;
  candidateKliqueIdentityId: string;
  candidateKliqueAthleteId: string;
};

export const listAgentIdentityIncidents = async (
  workspaceId: string,
): Promise<AgentIdentityIncident[]> => {
  if (isAgentFixturesEnabled()) return [];
  const rows = await getSql()`
    SELECT
      external_identity.id AS external_identity_id,
      external_identity.display_name AS external_name,
      external_identity.sport,
      klique_identity.id AS candidate_klique_identity_id,
      klique_identity.klique_athlete_id AS candidate_klique_athlete_id
    FROM athlete_identities external_identity
    JOIN athlete_identities klique_identity
      ON klique_identity.workspace_id = external_identity.workspace_id
      AND klique_identity.identity_kind = 'klique'
      AND lower(btrim(klique_identity.display_name)) = lower(btrim(external_identity.display_name))
    WHERE external_identity.workspace_id = ${workspaceId}
      AND external_identity.identity_kind = 'external'
      AND external_identity.verification_status IN ('proposed', 'verified')
    ORDER BY lower(external_identity.display_name)
  `;
  return rows.map((row) => ({
    externalIdentityId: asString(row.external_identity_id),
    externalName: asString(row.external_name),
    sport: asString(row.sport),
    candidateKliqueIdentityId: asString(row.candidate_klique_identity_id),
    candidateKliqueAthleteId: asString(row.candidate_klique_athlete_id),
  }));
};

export const listAgentMandatesForAdmin = async (
  workspaceId: string,
): Promise<AgentMandate[]> => {
  if (isAgentFixturesEnabled()) return fixtureMandates;
  const rows = await getSql()`
    SELECT m.*, i.display_name AS athlete_name, i.identity_kind AS athlete_identity_kind
    FROM agent_representation_mandates m
    JOIN athlete_identities i
      ON i.workspace_id = m.workspace_id
      AND i.id = m.athlete_identity_id
    WHERE m.workspace_id = ${workspaceId}
      AND (
        m.minor_status IN ('minor', 'unknown')
        OR m.status = 'requested'
      )
    ORDER BY m.requested_at DESC
    LIMIT 100
  `;
  return rows.map((row) => mapMandate(row as Record<string, unknown>));
};

export type AdminAgentCollaborator = AgentCollaborator & { agencyId: string };

export const listAgentCollaboratorsForAdmin = async (
  workspaceId: string,
): Promise<AdminAgentCollaborator[]> => {
  if (isAgentFixturesEnabled()) {
    return fixtureCollaborators.map((item) => ({ ...item, agencyId: fixtureAgencies[0].id }));
  }
  const rows = await getSql()`
    SELECT
      membership.id, membership.agency_id, membership.clerk_user_id,
      membership.role, membership.status,
      COALESCE(access.email, '') AS email
    FROM agent_agency_memberships membership
    LEFT JOIN user_access access ON access.clerk_user_id = membership.clerk_user_id
    WHERE membership.workspace_id = ${workspaceId}
    ORDER BY membership.agency_id, membership.joined_at
  `;
  return rows.map((row) => ({
    membershipId: asString(row.id),
    agencyId: asString(row.agency_id),
    displayName: asString(row.email) || asString(row.clerk_user_id),
    email: asString(row.email),
    role: asString(row.role) as AgentRole,
    status: asString(row.status) as AgentCollaborator["status"],
  }));
};

export const updateAgentCollaboratorForAdmin = async (
  workspaceId: string,
  agencyId: string,
  membershipId: string,
  input: { role: AgentRole; status: AgentCollaborator["status"] },
): Promise<AgentCollaborator> => {
  const agencies = await listAgentAgenciesForAdmin(workspaceId);
  const agency = agencies.find((item) => item.id === agencyId);
  if (!agency) throw new Error("Agency not found");
  return updateAgentCollaborator({
    agency,
    membership: {
      id: "admin-override",
      workspaceId,
      agencyId,
      clerkUserId: "admin-override",
      role: "owner",
      status: "active",
      permissions: resolveAgentPermissions("owner"),
    },
  }, membershipId, input);
};

export const updateExternalAthleteProfile = async (
  context: AgentAccessContext,
  clerkUserId: string,
  athleteIdentityId: string,
  input: {
    clubTeam: string;
    positionDiscipline: string;
    availability: string;
    shortPresentation: string;
    sourceLabel: string;
  },
): Promise<number> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const rows = await getSql()`
    WITH target AS (
      SELECT p.athlete_identity_id
      FROM agency_portfolio_entries p
      JOIN athlete_identities i
        ON i.workspace_id = p.workspace_id
        AND i.id = p.athlete_identity_id
        AND i.identity_kind = 'external'
        AND i.verification_status <> 'merged'
      WHERE p.workspace_id = ${context.agency.workspaceId}
        AND p.agency_id = ${context.agency.id}::uuid
        AND p.athlete_identity_id = ${athleteIdentityId}::uuid
        AND p.status <> 'former'
    ),
    next_version AS (
      SELECT COALESCE(MAX(version), 0) + 1 AS value
      FROM external_athlete_profile_versions
      WHERE workspace_id = ${context.agency.workspaceId}
        AND athlete_identity_id = ${athleteIdentityId}::uuid
    )
    INSERT INTO external_athlete_profile_versions (
      id, workspace_id, athlete_identity_id, version, club_team,
      position_discipline, availability, short_presentation, source_label,
      created_by_clerk_user_id
    )
    SELECT
      ${crypto.randomUUID()}::uuid, ${context.agency.workspaceId},
      target.athlete_identity_id, next_version.value, ${input.clubTeam.trim()},
      ${input.positionDiscipline.trim()}, ${input.availability.trim()},
      ${input.shortPresentation.trim()}, ${input.sourceLabel.trim()}, ${clerkUserId}
    FROM target, next_version
    RETURNING version
  `;
  if (!rows[0]) throw new Error("External athlete not found");
  return Number(rows[0].version);
};

export const addKliqueAthleteConnectionRequest = async (
  context: AgentAccessContext,
  clerkUserId: string,
  permanentAthleteId: string,
): Promise<{ athleteIdentityId: string; portfolioEntryId: string }> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const normalizedId = permanentAthleteId.trim();
  if (!normalizedId) throw new Error("Invalid KLIQUE athlete identifier");
  const portfolioEntryId = crypto.randomUUID();
  const rows = await getSql()`
    INSERT INTO agency_portfolio_entries (
      id, workspace_id, agency_id, athlete_identity_id, status,
      created_by_clerk_user_id
    )
    SELECT
      ${portfolioEntryId}::uuid, ${context.agency.workspaceId},
      ${context.agency.id}::uuid, i.id, 'pending_mandate', ${clerkUserId}
    FROM athlete_identities i
    WHERE i.workspace_id = ${context.agency.workspaceId}
      AND i.identity_kind = 'klique'
      AND i.klique_athlete_id = ${normalizedId}
      AND i.verification_status <> 'archived'
    ON CONFLICT (workspace_id, agency_id, athlete_identity_id) DO NOTHING
    RETURNING id, athlete_identity_id
  `;
  if (!rows[0]) throw new Error("KLIQUE athlete unavailable or already linked");
  return {
    athleteIdentityId: asString(rows[0].athlete_identity_id),
    portfolioEntryId: asString(rows[0].id),
  };
};

export type AgentNotification = {
  id: string;
  title: string;
  body: string;
  actionHref: string;
  readAt: string | null;
  createdAt: string;
};

export const listAgentNotifications = async (
  context: AgentAccessContext,
  clerkUserId: string,
): Promise<AgentNotification[]> => {
  if (isAgentFixturesEnabled()) return [];
  const rows = await getSql()`
    SELECT id, title, body, action_href, read_at, created_at
    FROM agent_mandate_notifications
    WHERE workspace_id = ${context.agency.workspaceId}
      AND agency_id = ${context.agency.id}::uuid
      AND recipient_clerk_user_id = ${clerkUserId}
    ORDER BY created_at DESC
    LIMIT 100
  `;
  return rows.map((row) => ({
    id: asString(row.id),
    title: asString(row.title),
    body: asString(row.body),
    actionHref: asString(row.action_href),
    readAt: row.read_at ? asString(row.read_at) : null,
    createdAt: asString(row.created_at),
  }));
};

export const markAgentNotificationRead = async (
  context: AgentAccessContext,
  clerkUserId: string,
  notificationId: string,
): Promise<void> => {
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  await getSql()`
    UPDATE agent_mandate_notifications
    SET read_at = COALESCE(read_at, NOW())
    WHERE workspace_id = ${context.agency.workspaceId}
      AND agency_id = ${context.agency.id}::uuid
      AND recipient_clerk_user_id = ${clerkUserId}
      AND id = ${notificationId}::uuid
  `;
};

export const createAdminOwnerInvitationIntent = async (
  workspaceId: string,
  agencyId: string,
  actorClerkUserId: string,
  email: string,
  options: {
    acceptanceTokenHash?: string;
    expiresAt?: string;
  } = {},
): Promise<{ invitationId: string; agencyName: string }> => {
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail.includes("@")) throw new Error("Invalid invitation");
  const id = crypto.randomUUID();
  const acceptanceTokenHash = options.acceptanceTokenHash?.trim() || null;
  const expiresAt = options.expiresAt?.trim() || null;
  const rows = await getSql()`
    WITH agency AS (
      SELECT id, display_name
      FROM agent_agencies
      WHERE workspace_id = ${workspaceId}
        AND id = ${agencyId}::uuid
        AND status <> 'archived'
    ),
    inserted AS (
    INSERT INTO agent_agency_invitations (
      id, workspace_id, agency_id, email, role, status, invited_by_clerk_user_id,
      acceptance_token_hash, expires_at
    )
    SELECT
      ${id}::uuid, ${workspaceId}, id, ${normalizedEmail}, 'owner', 'invited',
      ${actorClerkUserId}, ${acceptanceTokenHash}, ${expiresAt}::timestamptz
    FROM agency
    ON CONFLICT (workspace_id, agency_id, lower(btrim(email)))
      WHERE status = 'invited'
    DO NOTHING
    RETURNING id, agency_id
    )
    SELECT inserted.id, agency.display_name
    FROM inserted
    JOIN agency ON agency.id = inserted.agency_id
  `;
  if (!rows[0]) throw new Error("Invitation already exists");
  return {
    invitationId: asString(rows[0].id),
    agencyName: asString(rows[0].display_name),
  };
};

export const finalizeAdminOwnerInvitation = async (
  workspaceId: string,
  agencyId: string,
  invitationId: string,
  clerkInvitationId: string,
): Promise<void> => {
  await getSql()`
    UPDATE agent_agency_invitations
    SET clerk_invitation_id = ${clerkInvitationId}, updated_at = NOW()
    WHERE workspace_id = ${workspaceId}
      AND agency_id = ${agencyId}::uuid
      AND id = ${invitationId}::uuid
      AND status = 'invited'
  `;
};

export const revokeAdminOwnerInvitation = async (
  workspaceId: string,
  agencyId: string,
  invitationId: string,
): Promise<void> => {
  await getSql()`
    UPDATE agent_agency_invitations
    SET
      status = 'revoked',
      acceptance_token_hash = NULL,
      revoked_at = NOW(),
      updated_at = NOW()
    WHERE workspace_id = ${workspaceId}
      AND agency_id = ${agencyId}::uuid
      AND id = ${invitationId}::uuid
      AND status = 'invited'
  `;
};
