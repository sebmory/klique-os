import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { AgentAccessContext, AgentAgency } from "./domain";
import {
  assertAgentPermission,
  evaluateMandateAccess,
} from "./domain";
import {
  fixtureAgencies,
  fixtureMandates,
  fixturePortfolioByAgency,
  getFixtureAgentContext,
  isAgentFixturesEnabled,
} from "./fixtures";
import { getAgentPassportProjection } from "./passports";
import { buildRecruitmentAthleteSummary } from "./recruitment-presentation";
import {
  buildCompatibleComparison,
  isRecruitmentShareAccessible,
  summarizeRecruitmentShares,
  type RecruitmentDossier,
  type RecruitmentDossierDraftInput,
  type RecruitmentDossierEvent,
  type RecruitmentDossierPublicAthlete,
  type RecruitmentDossierPublicProjection,
  type RecruitmentDossierStatus,
  validateRecruitmentDossierInput,
} from "./recruitment-domain";
import {
  listAgentPortfolio,
  requireAgentMandatePermission,
} from "./repository";
import { getAgentSql } from "./postgres";

type RecruitmentDossierSnapshot = {
  title: string;
  recipientClub: string;
  recipientContact: string;
  targetSeason: string;
  introduction: string;
  coverImageUrl: string | null;
  agency: RecruitmentDossierPublicProjection["agency"];
  items: Array<{
    athleteIdentityId: string;
    argument: string;
  }>;
};

const fixtureDossierId = "71111111-1111-4111-8111-111111111111";
export const fixtureRecruitmentDossierToken = "louissaint-recruitment-demo";

const getSql = getAgentSql;

const stringValue = (value: unknown): string => typeof value === "string" ? value : String(value ?? "");
const nullableString = (value: unknown): string | null => {
  const normalized = stringValue(value).trim();
  return normalized || null;
};
const jsonValue = <T>(value: unknown, fallback: T): T => {
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value && typeof value === "object" ? value as T : fallback;
};

const safeAgencyProjection = (agency: AgentAgency): RecruitmentDossierPublicProjection["agency"] => ({
  displayName: agency.displayName,
  legalName: agency.legalName,
  logoUrl: agency.logoUrl,
  contactEmail: agency.contactEmail,
  phone: agency.phone,
  website: agency.website,
  presentation: agency.presentation,
  sports: agency.sports,
  countries: agency.countries,
});

const fixtureDossier = (): RecruitmentDossier => {
  const athletes = fixturePortfolioByAgency[fixtureAgencies[0].id];
  return {
    id: fixtureDossierId,
    title: "Backcourt 2027 · Louissaint Basketball Agency",
    recipientClub: "Helvetia Basketball Club",
    recipientContact: "Direction sportive · Camille Dubois",
    targetSeason: "2027–2028",
    introduction: "Trois profils complémentaires pour renforcer la création, le scoring extérieur et l’intensité défensive du backcourt.",
    coverImageUrl: "/agent-demo/louissaint-dossier-cover.svg",
    status: "active",
    items: [athletes[0], athletes[3], athletes[5]].map((athlete, position) => ({
      id: `72111111-1111-4111-8111-${String(position + 1).padStart(12, "0")}`,
      athleteIdentityId: athlete.athleteIdentityId,
      position,
      argument: [
        "Meneuse créative capable d’organiser le tempo et de mettre ses partenaires en valeur.",
        "Arrière polyvalente, agressive sur les lignes de passe et fiable dans les fins de match.",
        "Combo guard expérimentée, adaptée à un projet européen exigeant.",
      ][position],
    })),
    version: 1,
    share: {
      id: "74111111-1111-4111-8111-111111111111",
      status: "active",
      expiresAt: "2030-12-31T23:59:59.000Z",
      lastViewedAt: null,
      viewCount: 6,
      downloadCount: 2,
      revokedAt: null,
      createdAt: "2026-12-16T10:00:00.000Z",
    },
    shares: [{
      id: "74111111-1111-4111-8111-111111111111",
      status: "active",
      expiresAt: "2030-12-31T23:59:59.000Z",
      lastViewedAt: null,
      viewCount: 6,
      downloadCount: 2,
      revokedAt: null,
      createdAt: "2026-12-16T10:00:00.000Z",
    }],
    tracking: { viewCount: 6, downloadCount: 2, lastViewedAt: null },
    history: [
      {
        id: "73111111-1111-4111-8111-111111111111",
        eventType: "shared",
        actorType: "agent",
        reason: null,
        createdAt: "2026-12-16T10:00:00.000Z",
      },
      {
        id: "73111111-1111-4111-8111-111111111112",
        eventType: "created",
        actorType: "agent",
        reason: null,
        createdAt: "2026-12-15T16:00:00.000Z",
      },
    ],
    createdAt: "2026-12-15T16:00:00.000Z",
    updatedAt: "2026-12-16T10:00:00.000Z",
  };
};

const mapEvent = (row: Record<string, unknown>): RecruitmentDossierEvent => ({
  id: stringValue(row.id),
  eventType: stringValue(row.event_type) as RecruitmentDossierEvent["eventType"],
  actorType: stringValue(row.actor_type) as RecruitmentDossierEvent["actorType"],
  reason: nullableString(jsonValue<Record<string, unknown>>(row.metadata, {}).reason),
  createdAt: new Date(stringValue(row.created_at)).toISOString(),
});

const loadDossier = async (
  context: AgentAccessContext,
  dossierId: string,
): Promise<RecruitmentDossier | null> => {
  if (isAgentFixturesEnabled()) {
    return dossierId === fixtureDossierId ? fixtureDossier() : null;
  }
  const sql = getSql();
  const [dossierRows, itemRows, shareRows, eventRows, versionRows] = await Promise.all([
    sql`
      SELECT *
      FROM agent_recruitment_dossiers
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND id = ${dossierId}::uuid
      LIMIT 1
    `,
    sql`
      SELECT id, athlete_identity_id, position, argument
      FROM agent_recruitment_dossier_items
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND dossier_id = ${dossierId}::uuid
      ORDER BY position
    `,
    sql`
      SELECT id, status, expires_at, last_viewed_at, view_count, download_count,
        revoked_at, created_at
      FROM agent_recruitment_dossier_shares
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND dossier_id = ${dossierId}::uuid
      ORDER BY created_at DESC
    `,
    sql`
      SELECT id, event_type, actor_type, metadata, created_at
      FROM agent_recruitment_dossier_events
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND dossier_id = ${dossierId}::uuid
      ORDER BY created_at DESC
      LIMIT 50
    `,
    sql`
      SELECT MAX(version)::int AS version
      FROM agent_recruitment_dossier_versions
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND dossier_id = ${dossierId}::uuid
    `,
  ]);
  const row = dossierRows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const shares = shareRows.map((value) => {
    const share = value as Record<string, unknown>;
    const expiresAt = new Date(stringValue(share.expires_at)).toISOString();
    const status = stringValue(share.status) === "active"
      && new Date(expiresAt).getTime() < Date.now()
        ? "expired"
        : stringValue(share.status) as "active" | "expired" | "revoked";
    return {
      id: stringValue(share.id),
      status,
      expiresAt,
      lastViewedAt: share.last_viewed_at
        ? new Date(stringValue(share.last_viewed_at)).toISOString()
        : null,
      viewCount: Number(share.view_count),
      downloadCount: Number(share.download_count),
      revokedAt: share.revoked_at
        ? new Date(stringValue(share.revoked_at)).toISOString()
        : null,
      createdAt: new Date(stringValue(share.created_at)).toISOString(),
    };
  });
  const share = shares[0] ?? null;
  const activeShare = shares.find((candidate) => candidate.status === "active");
  const interruptionEvent = eventRows.some((event) => {
    const row = event as Record<string, unknown>;
    return stringValue(row.event_type) === "revoked"
      && stringValue(row.actor_type) === "system"
      && jsonValue<Record<string, unknown>>(row.metadata, {}).reason
        === "external_authorization_withdrawn";
  });
  const dossierStatus: RecruitmentDossierStatus =
    stringValue(row.status) === "archived" ? "archived"
      : activeShare ? "active"
        : share?.status === "expired" ? "expired"
          : share?.status === "revoked" && interruptionEvent ? "interrupted"
            : share?.status === "revoked" ? "revoked"
              : "draft";
  return {
    id: stringValue(row.id),
    title: stringValue(row.title),
    recipientClub: stringValue(row.recipient_club),
    recipientContact: stringValue(row.recipient_contact),
    targetSeason: stringValue(row.target_season),
    introduction: stringValue(row.introduction),
    coverImageUrl: nullableString(row.cover_image_url),
    status: dossierStatus,
    items: itemRows.map((item) => ({
      id: stringValue(item.id),
      athleteIdentityId: stringValue(item.athlete_identity_id),
      position: Number(item.position),
      argument: stringValue(item.argument),
    })),
    version: versionRows[0]?.version === null ? null : Number(versionRows[0]?.version),
    share,
    shares,
    tracking: summarizeRecruitmentShares(shares),
    history: eventRows.map((event) => mapEvent(event as Record<string, unknown>)),
    createdAt: new Date(stringValue(row.created_at)).toISOString(),
    updatedAt: new Date(stringValue(row.updated_at)).toISOString(),
  };
};

export const listRecruitmentDossiers = async (
  context: AgentAccessContext,
): Promise<RecruitmentDossier[]> => {
  assertAgentPermission(context, "portfolio_read");
  if (isAgentFixturesEnabled()) return [fixtureDossier()];
  await getSql()`
    WITH expired_shares AS (
      UPDATE agent_recruitment_dossier_shares
      SET status = 'expired'
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND status = 'active'
        AND expires_at < NOW()
      RETURNING id, dossier_id
    ),
    expired_dossiers AS (
      UPDATE agent_recruitment_dossiers dossier
      SET status = 'expired', updated_at = NOW()
      WHERE dossier.workspace_id = ${context.agency.workspaceId}
        AND dossier.agency_id = ${context.agency.id}::uuid
        AND dossier.id IN (SELECT dossier_id FROM expired_shares)
        AND dossier.status = 'shared'
        AND NOT EXISTS (
          SELECT 1
          FROM agent_recruitment_dossier_shares active_share
          WHERE active_share.workspace_id = dossier.workspace_id
            AND active_share.agency_id = dossier.agency_id
            AND active_share.dossier_id = dossier.id
            AND active_share.status = 'active'
            AND active_share.expires_at >= NOW()
            AND active_share.id NOT IN (SELECT id FROM expired_shares)
        )
      RETURNING dossier.id
    )
    INSERT INTO agent_recruitment_dossier_events (
      id, workspace_id, agency_id, dossier_id, event_type, actor_type
    )
    SELECT
      gen_random_uuid(), ${context.agency.workspaceId}, ${context.agency.id}::uuid,
      expired_dossiers.id, 'expired', 'system'
    FROM expired_dossiers
  `;
  const rows = await getSql()`
    SELECT id
    FROM agent_recruitment_dossiers
    WHERE workspace_id = ${context.agency.workspaceId}
      AND agency_id = ${context.agency.id}::uuid
    ORDER BY
      CASE status WHEN 'shared' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
      updated_at DESC
  `;
  return (await Promise.all(rows.map((row) =>
    loadDossier(context, stringValue(row.id))))).filter((dossier): dossier is RecruitmentDossier => dossier !== null);
};

export const getRecruitmentDossier = async (
  context: AgentAccessContext,
  dossierId: string,
): Promise<RecruitmentDossier> => {
  assertAgentPermission(context, "portfolio_read");
  const dossier = await loadDossier(context, dossierId);
  if (!dossier) throw new Error("Recruitment dossier not found");
  return dossier;
};

const serializedItems = (input: RecruitmentDossierDraftInput) =>
  input.items.map((item, position) => ({
    id: randomUUID(),
    athlete_identity_id: item.athleteIdentityId,
    position,
    argument: item.argument,
  }));

export const createRecruitmentDossier = async (
  context: AgentAccessContext,
  clerkUserId: string,
  rawInput: RecruitmentDossierDraftInput,
): Promise<RecruitmentDossier> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const input = validateRecruitmentDossierInput(rawInput);
  const portfolioIds = new Set((await listAgentPortfolio(context)).map((athlete) => athlete.athleteIdentityId));
  if (input.items.some((item) => !portfolioIds.has(item.athleteIdentityId))) {
    throw new Error("Recruitment athlete unavailable");
  }
  const dossierId = randomUUID();
  const items = serializedItems(input);
  await getSql()`
    WITH inserted AS (
      INSERT INTO agent_recruitment_dossiers (
        id, workspace_id, agency_id, title, recipient_club, recipient_contact,
        target_season, introduction, cover_image_url, status,
        created_by_clerk_user_id, updated_by_clerk_user_id
      )
      VALUES (
        ${dossierId}::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
        ${input.title}, ${input.recipientClub}, ${input.recipientContact},
        ${input.targetSeason}, ${input.introduction}, ${input.coverImageUrl}, 'draft',
        ${clerkUserId}, ${clerkUserId}
      )
      RETURNING id
    ),
    inserted_items AS (
      INSERT INTO agent_recruitment_dossier_items (
        id, workspace_id, agency_id, dossier_id, athlete_identity_id, position, argument
      )
      SELECT
        item.id::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
        inserted.id, item.athlete_identity_id::uuid, item.position, item.argument
      FROM inserted
      CROSS JOIN jsonb_to_recordset(${JSON.stringify(items)}::jsonb)
        AS item(id text, athlete_identity_id text, position int, argument text)
    )
    INSERT INTO agent_recruitment_dossier_events (
      id, workspace_id, agency_id, dossier_id, event_type, actor_type, actor_clerk_user_id
    )
    SELECT
      ${randomUUID()}::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
      inserted.id, 'created', 'agent', ${clerkUserId}
    FROM inserted
  `;
  return getRecruitmentDossier(context, dossierId);
};

export const updateRecruitmentDossier = async (
  context: AgentAccessContext,
  clerkUserId: string,
  dossierId: string,
  rawInput: RecruitmentDossierDraftInput,
): Promise<RecruitmentDossier> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const input = validateRecruitmentDossierInput(rawInput);
  const portfolioIds = new Set((await listAgentPortfolio(context)).map((athlete) => athlete.athleteIdentityId));
  if (input.items.some((item) => !portfolioIds.has(item.athleteIdentityId))) {
    throw new Error("Recruitment athlete unavailable");
  }
  const items = serializedItems(input);
  const rows = await getSql()`
    WITH updated AS (
      UPDATE agent_recruitment_dossiers
      SET
        title = ${input.title},
        recipient_club = ${input.recipientClub},
        recipient_contact = ${input.recipientContact},
        target_season = ${input.targetSeason},
        introduction = ${input.introduction},
        cover_image_url = ${input.coverImageUrl},
        status = CASE WHEN status IN ('revoked', 'expired') THEN 'draft' ELSE status END,
        updated_by_clerk_user_id = ${clerkUserId},
        updated_at = NOW()
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND id = ${dossierId}::uuid
        AND status <> 'archived'
      RETURNING id
    ),
    deleted_items AS (
      DELETE FROM agent_recruitment_dossier_items
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND dossier_id IN (SELECT id FROM updated)
      RETURNING id
    ),
    inserted_items AS (
      INSERT INTO agent_recruitment_dossier_items (
        id, workspace_id, agency_id, dossier_id, athlete_identity_id, position, argument
      )
      SELECT
        item.id::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
        updated.id, item.athlete_identity_id::uuid, item.position, item.argument
      FROM updated
      CROSS JOIN (SELECT COUNT(*) FROM deleted_items) deleted_dependency
      CROSS JOIN jsonb_to_recordset(${JSON.stringify(items)}::jsonb)
        AS item(id text, athlete_identity_id text, position int, argument text)
    )
    INSERT INTO agent_recruitment_dossier_events (
      id, workspace_id, agency_id, dossier_id, event_type, actor_type, actor_clerk_user_id
    )
    SELECT
      ${randomUUID()}::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
      updated.id, 'updated', 'agent', ${clerkUserId}
    FROM updated
    RETURNING dossier_id
  `;
  if (!rows[0]) throw new Error("Recruitment dossier not found");
  return getRecruitmentDossier(context, dossierId);
};

export const duplicateRecruitmentDossier = async (
  context: AgentAccessContext,
  clerkUserId: string,
  dossierId: string,
): Promise<RecruitmentDossier> => {
  const source = await getRecruitmentDossier(context, dossierId);
  const duplicated = await createRecruitmentDossier(context, clerkUserId, {
    title: `${source.title} · copie`,
    recipientClub: source.recipientClub,
    recipientContact: source.recipientContact,
    targetSeason: source.targetSeason,
    introduction: source.introduction,
    coverImageUrl: source.coverImageUrl,
    items: source.items.map((item) => ({
      athleteIdentityId: item.athleteIdentityId,
      argument: item.argument,
    })),
  });
  if (!isAgentFixturesEnabled()) {
    await getSql()`
      INSERT INTO agent_recruitment_dossier_events (
        id, workspace_id, agency_id, dossier_id, event_type, actor_type,
        actor_clerk_user_id, metadata
      )
      VALUES (
        ${randomUUID()}::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
        ${duplicated.id}::uuid, 'duplicated', 'agent', ${clerkUserId},
        ${JSON.stringify({ sourceDossierId: dossierId })}::jsonb
      )
    `;
  }
  return duplicated;
};

const projectSnapshot = async (
  context: AgentAccessContext,
  dossierId: string,
  version: number,
  snapshot: RecruitmentDossierSnapshot,
  expiresAt: string | null,
): Promise<RecruitmentDossierPublicProjection> => {
  const portfolio = await listAgentPortfolio(context);
  const athletes: RecruitmentDossierPublicAthlete[] = [];
  const generatedAt = new Date().toISOString();
  for (const item of snapshot.items) {
    const athlete = portfolio.find((candidate) =>
      candidate.athleteIdentityId === item.athleteIdentityId);
    if (!athlete) continue;
    try {
      await requireAgentMandatePermission(context, item.athleteIdentityId, "third_party_presentation");
      const passport = await getAgentPassportProjection(context, item.athleteIdentityId);
      const projectedAthlete = { argument: item.argument, portfolio: athlete, passport };
      athletes.push({
        ...projectedAthlete,
        summary: buildRecruitmentAthleteSummary(projectedAthlete, generatedAt),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (
        message === "Mandate required"
        || message === "Portfolio athlete not found"
        || message.startsWith("Mandate access denied")
      ) {
        continue;
      }
      throw error;
    }
  }
  return {
    dossierId,
    version,
    title: snapshot.title,
    recipientClub: snapshot.recipientClub,
    recipientContact: snapshot.recipientContact,
    targetSeason: snapshot.targetSeason,
    introduction: snapshot.introduction,
    coverImageUrl: snapshot.coverImageUrl,
    agency: snapshot.agency,
    athletes,
    comparison: buildCompatibleComparison(athletes),
    generatedAt,
    expiresAt,
    canDownload: athletes.some((athlete) => athlete.passport.canExport),
  };
};

const snapshotFromDossier = (
  context: AgentAccessContext,
  dossier: RecruitmentDossier,
): RecruitmentDossierSnapshot => ({
  title: dossier.title,
  recipientClub: dossier.recipientClub,
  recipientContact: dossier.recipientContact,
  targetSeason: dossier.targetSeason,
  introduction: dossier.introduction,
  coverImageUrl: dossier.coverImageUrl,
  agency: safeAgencyProjection(context.agency),
  items: dossier.items.map((item) => ({
    athleteIdentityId: item.athleteIdentityId,
    argument: item.argument,
  })),
});

export const previewRecruitmentDossier = async (
  context: AgentAccessContext,
  dossierId: string,
): Promise<RecruitmentDossierPublicProjection> => {
  const dossier = await getRecruitmentDossier(context, dossierId);
  return projectSnapshot(
    context,
    dossier.id,
    dossier.version ?? 0,
    snapshotFromDossier(context, dossier),
    dossier.share?.expiresAt ?? null,
  );
};

export const previewRecruitmentDossierInput = async (
  context: AgentAccessContext,
  dossierId: string,
  rawInput: RecruitmentDossierDraftInput,
): Promise<RecruitmentDossierPublicProjection> => {
  await getRecruitmentDossier(context, dossierId);
  const input = validateRecruitmentDossierInput(rawInput);
  return projectSnapshot(context, dossierId, 0, {
    title: input.title,
    recipientClub: input.recipientClub,
    recipientContact: input.recipientContact,
    targetSeason: input.targetSeason,
    introduction: input.introduction,
    coverImageUrl: input.coverImageUrl,
    agency: safeAgencyProjection(context.agency),
    items: input.items,
  }, null);
};

export const shareRecruitmentDossier = async (
  context: AgentAccessContext,
  clerkUserId: string,
  dossierId: string,
  expiresAt: string,
): Promise<{ dossier: RecruitmentDossier; token: string }> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const expiration = new Date(expiresAt);
  if (Number.isNaN(expiration.getTime()) || expiration.getTime() <= Date.now()) {
    throw new Error("Invalid recruitment share expiration");
  }
  const dossier = await getRecruitmentDossier(context, dossierId);
  const snapshot = snapshotFromDossier(context, dossier);
  const preview = await projectSnapshot(context, dossier.id, dossier.version ?? 0, snapshot, expiresAt);
  if (preview.athletes.length === 0) throw new Error("No athlete authorized for sharing");
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const versionId = randomUUID();
  const shareId = randomUUID();
  const rows = await getSql()`
    WITH next_version AS (
      SELECT COALESCE(MAX(version), 0) + 1 AS value
      FROM agent_recruitment_dossier_versions
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND dossier_id = ${dossierId}::uuid
    ),
    inserted_version AS (
      INSERT INTO agent_recruitment_dossier_versions (
        id, workspace_id, agency_id, dossier_id, version, snapshot,
        created_by_clerk_user_id
      )
      SELECT
        ${versionId}::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
        ${dossierId}::uuid, next_version.value, ${JSON.stringify(snapshot)}::jsonb,
        ${clerkUserId}
      FROM next_version
      RETURNING id
    ),
    inserted_share AS (
      INSERT INTO agent_recruitment_dossier_shares (
        id, workspace_id, agency_id, dossier_id, version_id, token_hash,
        status, expires_at, created_by_clerk_user_id
      )
      SELECT
        ${shareId}::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
        ${dossierId}::uuid, inserted_version.id, ${tokenHash}, 'active',
        ${expiration.toISOString()}::timestamptz, ${clerkUserId}
      FROM inserted_version
      RETURNING id
    ),
    updated_dossier AS (
      UPDATE agent_recruitment_dossiers
      SET status = 'shared', updated_by_clerk_user_id = ${clerkUserId}, updated_at = NOW()
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND id = ${dossierId}::uuid
        AND status <> 'archived'
      RETURNING id
    )
    INSERT INTO agent_recruitment_dossier_events (
      id, workspace_id, agency_id, dossier_id, event_type, actor_type,
      actor_clerk_user_id, metadata
    )
    SELECT
      ${randomUUID()}::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
      updated_dossier.id, 'shared', 'agent', ${clerkUserId},
      ${JSON.stringify({ shareId, expiresAt: expiration.toISOString() })}::jsonb
    FROM updated_dossier, inserted_share
    RETURNING dossier_id
  `;
  if (!rows[0]) throw new Error("Recruitment dossier not found");
  return { dossier: await getRecruitmentDossier(context, dossierId), token };
};

export const revokeRecruitmentDossier = async (
  context: AgentAccessContext,
  clerkUserId: string,
  dossierId: string,
  shareId?: string,
): Promise<RecruitmentDossier> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const rows = await getSql()`
    WITH revoked AS (
      UPDATE agent_recruitment_dossier_shares
      SET status = 'revoked', revoked_at = NOW()
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND dossier_id = ${dossierId}::uuid
        AND (${shareId ?? null}::uuid IS NULL OR id = ${shareId ?? null}::uuid)
        AND status = 'active'
      RETURNING dossier_id, id
    ),
    updated AS (
      UPDATE agent_recruitment_dossiers
      SET
        status = CASE WHEN EXISTS (
          SELECT 1
          FROM agent_recruitment_dossier_shares remaining
          WHERE remaining.workspace_id = agent_recruitment_dossiers.workspace_id
            AND remaining.agency_id = agent_recruitment_dossiers.agency_id
            AND remaining.dossier_id = agent_recruitment_dossiers.id
            AND remaining.status = 'active'
            AND remaining.expires_at >= NOW()
            AND remaining.id NOT IN (SELECT id FROM revoked)
        ) THEN 'shared' ELSE 'revoked' END,
        updated_by_clerk_user_id = ${clerkUserId},
        updated_at = NOW()
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND id = ${dossierId}::uuid
        AND EXISTS (SELECT 1 FROM revoked)
      RETURNING id
    )
    INSERT INTO agent_recruitment_dossier_events (
      id, workspace_id, agency_id, dossier_id, event_type, actor_type,
      actor_clerk_user_id, metadata
    )
    SELECT
      gen_random_uuid(), ${context.agency.workspaceId}, ${context.agency.id}::uuid,
      updated.id, 'revoked', 'agent', ${clerkUserId},
      jsonb_build_object('shareId', revoked.id, 'scope', 'share_link')
    FROM updated, revoked
    RETURNING dossier_id
  `;
  if (!rows[0]) throw new Error("Recruitment share not found");
  return getRecruitmentDossier(context, dossierId);
};

export const archiveRecruitmentDossier = async (
  context: AgentAccessContext,
  clerkUserId: string,
  dossierId: string,
): Promise<RecruitmentDossier> => {
  assertAgentPermission(context, "portfolio_manage");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const rows = await getSql()`
    WITH revoked AS (
      UPDATE agent_recruitment_dossier_shares
      SET status = 'revoked', revoked_at = NOW()
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND dossier_id = ${dossierId}::uuid
        AND status = 'active'
    ),
    updated AS (
      UPDATE agent_recruitment_dossiers
      SET
        status = 'archived',
        archived_at = NOW(),
        updated_by_clerk_user_id = ${clerkUserId},
        updated_at = NOW()
      WHERE workspace_id = ${context.agency.workspaceId}
        AND agency_id = ${context.agency.id}::uuid
        AND id = ${dossierId}::uuid
      RETURNING id
    )
    INSERT INTO agent_recruitment_dossier_events (
      id, workspace_id, agency_id, dossier_id, event_type, actor_type, actor_clerk_user_id
    )
    SELECT
      ${randomUUID()}::uuid, ${context.agency.workspaceId}, ${context.agency.id}::uuid,
      updated.id, 'archived', 'agent', ${clerkUserId}
    FROM updated
    RETURNING dossier_id
  `;
  if (!rows[0]) throw new Error("Recruitment dossier not found");
  return getRecruitmentDossier(context, dossierId);
};

const publicContext = async (
  workspaceId: string,
  agencyId: string,
): Promise<AgentAccessContext> => {
  if (isAgentFixturesEnabled()) {
    const context = getFixtureAgentContext("fixture-public-recruitment");
    if (!context || context.agency.id !== agencyId) throw new Error("Recruitment share unavailable");
    return context;
  }
  const rows = await getSql()`
    SELECT *
    FROM agent_agencies
    WHERE workspace_id = ${workspaceId}
      AND id = ${agencyId}::uuid
      AND status = 'active'
    LIMIT 1
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("Recruitment share unavailable");
  const agency: AgentAgency = {
    id: stringValue(row.id),
    workspaceId: stringValue(row.workspace_id),
    displayName: stringValue(row.display_name),
    legalName: stringValue(row.legal_name),
    agencyKind: row.agency_kind === "independent" ? "independent" : "structured",
    logoUrl: nullableString(row.logo_url),
    contactEmail: stringValue(row.contact_email),
    phone: stringValue(row.phone),
    website: stringValue(row.website),
    presentation: stringValue(row.presentation),
    sports: jsonValue<string[]>(row.sports, []),
    countries: jsonValue<string[]>(row.countries, []),
    licences: [],
    socialLinks: [],
    athleteQuota: row.athlete_quota === null ? null : Number(row.athlete_quota),
    externalAthleteQuota: row.external_athlete_quota === null ? null : Number(row.external_athlete_quota),
    directoryVisibility: row.directory_visibility === "private" ? "private" : "public",
    status: "active",
  };
  return {
    agency,
    membership: {
      id: "public-recruitment-recipient",
      workspaceId,
      agencyId,
      clerkUserId: "public-recruitment-recipient",
      role: "analyst",
      status: "active",
      permissions: ["portfolio_read", "passport_read"],
    },
  };
};

const fixtureSnapshot = (): RecruitmentDossierSnapshot => {
  const dossier = fixtureDossier();
  return {
    ...snapshotFromDossier(getFixtureAgentContext("fixture-public-recruitment")!, dossier),
  };
};

const exportableRecruitmentProjection = (
  projection: RecruitmentDossierPublicProjection,
): RecruitmentDossierPublicProjection => {
  const athletes = projection.athletes.filter((athlete) => athlete.passport.canExport);
  if (!athletes.length) throw new Error("Recruitment export unavailable");
  return {
    ...projection,
    athletes,
    comparison: buildCompatibleComparison(athletes),
    canDownload: true,
  };
};

export const loadPublicRecruitmentDossier = async (
  token: string,
  accessKind: "view" | "download" = "view",
): Promise<RecruitmentDossierPublicProjection> => {
  if (!token.trim()) throw new Error("Recruitment share unavailable");
  if (isAgentFixturesEnabled()) {
    if (token !== fixtureRecruitmentDossierToken) throw new Error("Recruitment share unavailable");
    const agency = fixtureAgencies[0];
    const share = fixtureDossier().share;
    if (!share || !isRecruitmentShareAccessible(share.status, share.expiresAt)) {
      throw new Error("Recruitment share unavailable");
    }
    const projection = await projectSnapshot(
      await publicContext(agency.workspaceId, agency.id),
      fixtureDossierId,
      1,
      fixtureSnapshot(),
      share.expiresAt,
    );
    return accessKind === "download" ? exportableRecruitmentProjection(projection) : projection;
  }
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const rows = await getSql()`
    SELECT
      share.id AS share_id,
      share.workspace_id,
      share.agency_id,
      share.dossier_id,
      share.status AS share_status,
      share.expires_at,
      version.version,
      version.snapshot
    FROM agent_recruitment_dossier_shares share
    JOIN agent_recruitment_dossier_versions version
      ON version.id = share.version_id
      AND version.workspace_id = share.workspace_id
      AND version.agency_id = share.agency_id
    JOIN agent_recruitment_dossiers dossier
      ON dossier.id = share.dossier_id
      AND dossier.workspace_id = share.workspace_id
      AND dossier.agency_id = share.agency_id
    WHERE share.token_hash = ${tokenHash}
      AND share.status = 'active'
      AND share.expires_at >= NOW()
      AND dossier.status NOT IN ('revoked', 'archived')
    LIMIT 1
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("Recruitment share unavailable");
  const workspaceId = stringValue(row.workspace_id);
  const agencyId = stringValue(row.agency_id);
  const dossierId = stringValue(row.dossier_id);
  const context = await publicContext(workspaceId, agencyId);
  const projected = await projectSnapshot(
    context,
    dossierId,
    Number(row.version),
    jsonValue<RecruitmentDossierSnapshot>(row.snapshot, {
      title: "",
      recipientClub: "",
      recipientContact: "",
      targetSeason: "",
      introduction: "",
      coverImageUrl: null,
      agency: safeAgencyProjection(context.agency),
      items: [],
    }),
    new Date(stringValue(row.expires_at)).toISOString(),
  );
  const projection = accessKind === "download"
    ? exportableRecruitmentProjection(projected) : projected;
  await getSql()`
    WITH tracked AS (
      UPDATE agent_recruitment_dossier_shares
      SET
        view_count = view_count + ${accessKind === "view" ? 1 : 0},
        download_count = download_count + ${accessKind === "download" ? 1 : 0},
        last_viewed_at = CASE WHEN ${accessKind === "view"} THEN NOW() ELSE last_viewed_at END
      WHERE id = ${stringValue(row.share_id)}::uuid
      RETURNING dossier_id
    )
    INSERT INTO agent_recruitment_dossier_events (
      id, workspace_id, agency_id, dossier_id, event_type, actor_type, metadata
    )
    SELECT
      ${randomUUID()}::uuid, ${workspaceId}, ${agencyId}::uuid, tracked.dossier_id,
      ${accessKind === "download" ? "downloaded" : "viewed"}, 'recipient',
      jsonb_build_object('shareId', ${stringValue(row.share_id)}::uuid)
    FROM tracked
  `;
  return projection;
};

export const fixtureRecruitmentMandateAccessIsValid = (): boolean => {
  const selectedIds = new Set(fixtureDossier().items.map((item) => item.athleteIdentityId));
  const context = getFixtureAgentContext("fixture-public-recruitment");
  return Boolean(context) && fixtureMandates
    .filter((mandate) => selectedIds.has(mandate.athleteIdentityId))
    .every((mandate) =>
      evaluateMandateAccess({
        context: context!,
        mandate,
        permission: "third_party_presentation",
        now: new Date("2026-12-16T12:00:00.000Z"),
      }).allowed);
};
