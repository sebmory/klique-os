import {
  AthletePassportRepository,
  toAthletePassportPrivateDto,
} from "@/lib/athlete-passports/repository";
import { AthletePassportBasketballStatsRepository } from "@/lib/athlete-passports/basketball-stats";
import {
  emptyAthletePassportBadmintonData,
  loadAthletePassportBadmintonData,
  loadAthletePassportBadmintonTournaments,
} from "@/lib/athlete-passports/badminton";
import {
  isAssociationFootballSport,
  loadAthletePassportFootballData,
} from "@/lib/athlete-passports/football";
import { emptyAthletePassportFootballData } from "@/lib/athlete-passports/football-history-repository";
import { validateAthletePassportData } from "@/lib/athlete-passports/validation";
import type {
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportPrivateDto,
  AthletePassportBasketballStats,
  AthletePassportFootballData,
} from "@/types/athlete-passport";
import type {
  AgentAccessContext,
  AgentMandatePermission,
  AgentPortfolioAthlete,
} from "./domain";
import { isAgentFixturesEnabled } from "./fixtures";
import {
  listAgentPortfolio,
  requireAgentMandatePermission,
} from "./repository";
import { loadExternalBasketballStats } from "./external-basketball";
import { getAgentSql } from "./postgres";

const getSql = getAgentSql;

const emptyProjectReference: AthletePassportCrmProjectReference = {
  objective: "",
  longTerm: "",
  desiredAreas: "",
  heightWeight: "",
  birthDate: "",
  nationalities: [],
};

export const filterAgentPassportData = (
  data: AthletePassportData,
  permissions: AgentMandatePermission[],
): AthletePassportData => ({
  ...data,
  ...(!permissions.includes("media") ? {
    portraitUrl: null,
    gallery: [],
    mediaLinks: [],
  } : {}),
  ...(!permissions.includes("statistics") ? { declaredSeasons: [] } : {}),
  ...(!permissions.includes("availability") ? {
    sportingProject: { ...data.sportingProject, availability: "" },
  } : {}),
});

export const filterAgentFootballData = (
  data: AthletePassportFootballData,
  permissions: AgentMandatePermission[],
): AthletePassportFootballData => ({
  ...data,
  ...(!permissions.includes("media") ? {
    highlights: [],
    profile: data.profile ? { ...data.profile, videoLinks: [] } : null,
  } : {}),
  ...(!permissions.includes("availability") ? { availability: null } : {}),
});

export const preserveRestrictedPassportData = (
  data: AthletePassportData,
  current: AthletePassportData | null,
  permissions: AgentMandatePermission[],
): AthletePassportData => {
  if (!permissions.includes("media") && hasAgentPassportMediaChanges(null, data)) {
    throw new Error("Mandate access denied: media");
  }
  if (!permissions.includes("statistics") && data.declaredSeasons?.length) {
    throw new Error("Mandate access denied: statistics");
  }
  if (!permissions.includes("availability") && data.sportingProject.availability) {
    throw new Error("Mandate access denied: availability");
  }
  return {
    ...data,
    ...(!permissions.includes("media") ? {
      portraitUrl: current?.portraitUrl ?? null,
      gallery: current?.gallery ?? [],
      mediaLinks: current?.mediaLinks ?? [],
    } : {}),
    ...(!permissions.includes("statistics")
      ? { declaredSeasons: current?.declaredSeasons ?? [] } : {}),
    ...(!permissions.includes("availability") ? {
      sportingProject: {
        ...data.sportingProject,
        availability: current?.sportingProject.availability ?? "",
      },
    } : {}),
  };
};

const fixturePassportData = (athlete: AgentPortfolioAthlete): AthletePassportData => ({
  athleteName: athlete.displayName,
  sport: athlete.sport,
  clubTeam: athlete.clubTeam,
  team: "",
  competition: "",
  positionDiscipline: athlete.positionDiscipline,
  shortPresentation: athlete.identityKind === "external"
    ? "Profil déclaratif fictif financé par l’agence."
    : "Passport membre fictif partagé avec l’agence selon mandat.",
  biography: `${athlete.displayName} combine lecture du jeu, exigence collective et régularité dans les moments décisifs.`,
  strengths: ["Lecture du jeu", "Intensité défensive", "Leadership collectif"],
  birthDate: athlete.birthDate ?? "2002-04-18",
  nationalities: [{ countryCode: "CH", countryName: athlete.country || "Suisse" }],
  heightCm: athlete.heightCm ?? 178,
  weightKg: 68,
  portraitUrl: athlete.portraitUrl,
  honours: [],
  gallery: [],
  mediaLinks: [{
    id: `fixture-video-${athlete.athleteIdentityId}`,
    kind: "highlight",
    label: "Highlights · saison 2026–2027",
    url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
    description: "Sélection de séquences de match.",
    eventDate: "2027-02-15",
    opponent: "Sélection nationale",
    competition: "Championnat suisse",
    thumbnailUrl: null,
    isPrimary: true,
    provenance: "agency_declared",
  }],
  declaredCareer: [{
    id: `fixture-career-${athlete.athleteIdentityId}`,
    season: "2026–2027",
    club: athlete.clubTeam,
    team: "Équipe première",
    competition: "Championnat suisse",
    role: athlete.positionDiscipline,
    summary: "Saison actuelle.",
    provenance: "agency_declared",
  }],
  declaredSeasons: ["2023–2024", "2024–2025", "2025–2026", "2026–2027"]
    .map((season, index) => ({
      id: `fixture-season-${athlete.athleteIdentityId}-${index}`,
      season,
      club: athlete.clubTeam,
      team: "Équipe première",
      competition: "Championnat suisse",
      metrics: [
        { id: `points-${index}`, label: "Points / match", value: String(9.4 + index * 1.7).replace(".", ",") },
        { id: `assists-${index}`, label: "Passes décisives / match", value: String(2.8 + index * 0.5).replace(".", ",") },
        { id: `rebounds-${index}`, label: "Rebonds / match", value: String(3.7 + index * 0.4).replace(".", ",") },
        { id: `minutes-${index}`, label: "Minutes / match", value: String(22 + index * 2) },
        { id: `games-${index}`, label: "Matchs joués", value: String(18 + index) },
        { id: `steals-${index}`, label: "Interceptions / match", value: String(1.1 + index * 0.1).replace(".", ",") },
        { id: `blocks-${index}`, label: "Contres / match", value: String(0.2 + index * 0.1).replace(".", ",") },
        { id: `turnovers-${index}`, label: "Pertes de balle / match", value: String(2.5 - index * 0.2).replace(".", ",") },
        { id: `two-${index}`, label: "Réussite à 2 pts", value: `${48 + index} %` },
        { id: `three-${index}`, label: "Réussite à 3 pts", value: `${32 + index} %` },
        { id: `shots-${index}`, label: "Réussite aux tirs", value: `${42 + index} %` },
        { id: `free-${index}`, label: "Lancers francs", value: `${76 + index} %` },
      ],
      source: "Déclaration de l’agence",
      confirmedAt: "2027-02-15",
      provenance: "agency_declared" as const,
    })),
  sportingProject: {
    availability: athlete.availability,
    soughtProjects: "",
    education: "",
    diploma: "",
    languages: "",
    source: "Fixture locale",
    confirmedAt: null,
  },
  wingspanCm: null,
  standingReachCm: null,
});

const fixtureBasketballStats = (athlete: AgentPortfolioAthlete): AthletePassportBasketballStats[] => {
  if (athlete.sport.toLocaleLowerCase("fr") !== "basketball") return [];
  const statistic = (label: string, fallback: number) => {
    const value = Number(athlete.keyStatistics?.find((item) => item.label === label)?.value);
    return Number.isFinite(value) ? value : fallback;
  };
  const pointsAverage = statistic("Points", 10);
  const assistsAverage = statistic("Passes", 3);
  const buildGameSeries = (average: number): number[] => {
    const exactCount = [5, 4, 8, 3, 6, 7].find((count) =>
      Number.isInteger(average * count)) ?? 10;
    const offsets = exactCount === 5
      ? [-2, -1, 0, 1, 2]
      : [-3, -2, -1, 0, 1, 2, 3, -2, 1, 1].slice(0, exactCount);
    const values = offsets.map((offset) => Math.max(0, Math.floor(average) + offset));
    const targetTotal = Math.round(average * values.length);
    const distributionOrder = values
      .map((_, index) => index)
      .sort((left, right) => Math.abs(offsets[left]) - Math.abs(offsets[right]));
    let remaining = targetTotal - values.reduce((total, value) => total + value, 0);
    for (let index = 0; remaining > 0; index += 1) {
      values[distributionOrder[index % distributionOrder.length]] += 1;
      remaining -= 1;
    }
    return values;
  };
  const points = buildGameSeries(pointsAverage);
  const assists = buildGameSeries(assistsAverage);
  const totalPoints = points.reduce((total, value) => total + value, 0);
  const totalAssists = assists.reduce((total, value) => total + value, 0);
  return [{
    season: "2026–2027",
    club: athlete.clubTeam || "Club fictif",
    competition: "Championnat suisse",
    coverage: "documented_matches",
    coverageLabel: `${points.length} rencontres · Données de démonstration`,
    summary: "Données de démonstration.",
    stats: [
      { key: "gamesPlayed", label: "Matchs", value: String(points.length) },
      { key: "pointsPerGame", label: "Points", value: pointsAverage.toFixed(1) },
      { key: "assistsPerGame", label: "Passes", value: assistsAverage.toFixed(1) },
    ],
    career: {
      games: points.length,
      minutes: null,
      points: { total: totalPoints.toFixed(1), average: pointsAverage.toFixed(1) },
      rebounds: null,
      assists: { total: totalAssists.toFixed(1), average: assistsAverage.toFixed(1) },
      steals: null,
      blocks: null,
      fieldGoals: null,
    },
    gameDetails: {
      establishedParticipationCount: points.length,
      namedWithoutEstablishedParticipationCount: 0,
      games: points.map((value, index) => ({
        gameId: `fixture-${athlete.athleteIdentityId}-${index + 1}`,
        date: `2026-${String(10 + Math.floor(index / 4)).padStart(2, "0")}-${String(5 + (index % 4) * 7).padStart(2, "0")}`,
        opponent: `Adversaire fictif ${index + 1}`,
        side: index % 2 === 0 ? "home" : "away",
        points: value,
        assists: assists[index],
      })),
    },
  }];
};

export type AgentPassportProjection = {
  passport: AthletePassportPrivateDto | null;
  basketballStats: Awaited<ReturnType<typeof AthletePassportBasketballStatsRepository.list>>;
  badmintonTournaments: Awaited<ReturnType<typeof loadAthletePassportBadmintonTournaments>>;
  badmintonData: Awaited<ReturnType<typeof loadAthletePassportBadmintonData>>;
  footballData: Awaited<ReturnType<typeof loadAthletePassportFootballData>> | null;
  projectReference: AthletePassportCrmProjectReference;
  allowedPermissions: AgentMandatePermission[];
  canExport: boolean;
  source: "klique_member" | "agency_funded";
};

const findPortfolioAthlete = async (
  context: AgentAccessContext,
  athleteIdentityId: string,
): Promise<AgentPortfolioAthlete> => {
  const athlete = (await listAgentPortfolio(context))
    .find((item) => item.athleteIdentityId === athleteIdentityId);
  if (!athlete) throw new Error("Portfolio athlete not found");
  return athlete;
};

const toPrivateDto = (
  id: string,
  data: AthletePassportData,
  version: number,
  createdAt: string,
  updatedAt: string,
): AthletePassportPrivateDto => ({
  id,
  status: "draft",
  visibility: "private",
  data,
  version,
  createdAt,
  updatedAt,
});

export const hasAgentPassportMediaChanges = (
  current: AthletePassportData | null,
  next: AthletePassportData,
): boolean => {
  const mediaState = (value: AthletePassportData | null) => JSON.stringify({
    portraitUrl: value?.portraitUrl ?? null,
    gallery: value?.gallery ?? [],
    mediaLinks: value?.mediaLinks ?? [],
  });
  return mediaState(current) !== mediaState(next);
};

export const getAgentPassportProjection = async (
  context: AgentAccessContext,
  athleteIdentityId: string,
): Promise<AgentPassportProjection> => {
  const mandate = await requireAgentMandatePermission(context, athleteIdentityId, "profile");
  const athlete = await findPortfolioAthlete(context, athleteIdentityId);
  const canReadStatistics = mandate.permissions.includes("statistics");
  const canExport = mandate.permissions.includes("exports");

  if (isAgentFixturesEnabled()) {
    const data = filterAgentPassportData(fixturePassportData(athlete), mandate.permissions);
    return {
      passport: toPrivateDto(
        `fixture-passport-${athleteIdentityId}`,
        data,
        athlete.profileVersion ?? 1,
        mandate.requestedAt,
        mandate.updatedAt,
      ),
      basketballStats: canReadStatistics ? fixtureBasketballStats(athlete) : [],
      badmintonTournaments: [],
      badmintonData: emptyAthletePassportBadmintonData(),
      footballData: null,
      projectReference: emptyProjectReference,
      allowedPermissions: mandate.permissions,
      canExport,
      source: athlete.identityKind === "klique" ? "klique_member" : "agency_funded",
    };
  }

  if (athlete.identityKind === "klique") {
    if (!athlete.kliqueAthleteId) throw new Error("KLIQUE athlete identity is incomplete");
    const record = await AthletePassportRepository.get(
      context.agency.workspaceId,
      athlete.kliqueAthleteId,
    );
    if (!record) {
      return {
        passport: null,
        basketballStats: [],
        badmintonTournaments: [],
        badmintonData: emptyAthletePassportBadmintonData(),
        footballData: null,
        projectReference: emptyProjectReference,
        allowedPermissions: mandate.permissions,
        canExport,
        source: "klique_member",
      };
    }
    const passport = toAthletePassportPrivateDto({
      ...record,
      data: filterAgentPassportData(record.data, mandate.permissions),
    });
    const basketball = /\bbasket(?:ball)?\b/i.test(record.data.sport);
    const badminton = /\bbadminton\b/i.test(record.data.sport);
    const football = isAssociationFootballSport(record.data.sport);
    const [basketballStats, badmintonTournaments, badmintonData, footballData] =
      await Promise.all([
        canReadStatistics && basketball
          ? AthletePassportBasketballStatsRepository.list(context.agency.workspaceId, athlete.kliqueAthleteId)
          : [],
        canReadStatistics && badminton
          ? loadAthletePassportBadmintonTournaments(context.agency.workspaceId, athlete.kliqueAthleteId)
          : [],
        canReadStatistics && badminton
          ? loadAthletePassportBadmintonData(context.agency.workspaceId, athlete.kliqueAthleteId)
          : emptyAthletePassportBadmintonData(),
        canReadStatistics && football
          ? loadAthletePassportFootballData(context.agency.workspaceId, athlete.kliqueAthleteId)
          : null,
      ]);
    return {
      passport,
      basketballStats,
      badmintonTournaments,
      badmintonData,
      footballData: footballData ? filterAgentFootballData(footballData, mandate.permissions) : null,
      projectReference: emptyProjectReference,
      allowedPermissions: mandate.permissions,
      canExport,
      source: "klique_member",
    };
  }

  const sql = getSql();
  const rows = await sql`
    SELECT id, data, version, created_at, updated_at
    FROM agent_funded_passports
    WHERE workspace_id = ${context.agency.workspaceId}
      AND athlete_identity_id = ${athleteIdentityId}::uuid
      AND status = 'draft'
      AND eligibility_state = 'eligible'
    LIMIT 1
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  const data = row
    ? validateAthletePassportData(
        typeof row.data === "string" ? JSON.parse(row.data) : row.data,
      )
    : null;
  const basketballStats = data
    && canReadStatistics
    && /\bbasket(?:ball)?\b/i.test(data.sport)
    ? await loadExternalBasketballStats(context.agency.workspaceId, athleteIdentityId)
    : [];
  return {
    passport: data ? toPrivateDto(
      String(row?.id),
      filterAgentPassportData(data, mandate.permissions),
      Number(row?.version),
      new Date(String(row?.created_at)).toISOString(),
      new Date(String(row?.updated_at)).toISOString(),
    ) : null,
    basketballStats,
    badmintonTournaments: [],
    badmintonData: emptyAthletePassportBadmintonData(),
    footballData: data && isAssociationFootballSport(data.sport)
      ? emptyAthletePassportFootballData()
      : null,
    projectReference: emptyProjectReference,
    allowedPermissions: mandate.permissions,
    canExport,
    source: "agency_funded",
  };
};

export const saveAgentFundedPassport = async (
  context: AgentAccessContext,
  clerkUserId: string,
  athleteIdentityId: string,
  rawData: unknown,
  expectedVersion: number | null,
): Promise<AthletePassportPrivateDto> => {
  const mandate = await requireAgentMandatePermission(context, athleteIdentityId, "profile");
  const athlete = await findPortfolioAthlete(context, athleteIdentityId);
  if (athlete.identityKind !== "external") throw new Error("External athlete required");
  if (isAgentFixturesEnabled()) throw new Error("Fixtures are read-only");
  const submittedData = validateAthletePassportData(rawData);
  if (!submittedData.athleteName.trim() || !submittedData.sport.trim()) throw new Error("Invalid Passport data");
  const passportId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const sql = getSql();
  const currentRows = await sql`
    SELECT data
    FROM agent_funded_passports
    WHERE workspace_id = ${context.agency.workspaceId}
      AND athlete_identity_id = ${athleteIdentityId}::uuid
    LIMIT 1
  `;
  const currentData = currentRows[0]
    ? validateAthletePassportData(
        typeof currentRows[0].data === "string"
          ? JSON.parse(currentRows[0].data)
          : currentRows[0].data,
      )
    : null;
  const data = preserveRestrictedPassportData(submittedData, currentData, mandate.permissions);
  const rows = await sql`
    WITH current AS (
      SELECT id, version
      FROM agent_funded_passports
      WHERE workspace_id = ${context.agency.workspaceId}
        AND athlete_identity_id = ${athleteIdentityId}::uuid
      FOR UPDATE
    ),
    updated AS (
      UPDATE agent_funded_passports p
      SET
        funding_agency_id = ${context.agency.id}::uuid,
        data = ${JSON.stringify(data)}::jsonb,
        version = p.version + 1,
        eligibility_state = 'eligible',
        updated_by_clerk_user_id = ${clerkUserId},
        updated_at = NOW()
      FROM current
      WHERE p.id = current.id
        AND current.version = ${expectedVersion}::int
      RETURNING p.*
    ),
    inserted AS (
      INSERT INTO agent_funded_passports (
        id,
        workspace_id,
        athlete_identity_id,
        funding_agency_id,
        status,
        visibility,
        data,
        version,
        eligibility_state,
        created_by_clerk_user_id,
        updated_by_clerk_user_id
      )
      SELECT
        ${passportId}::uuid,
        ${context.agency.workspaceId},
        ${athleteIdentityId}::uuid,
        ${context.agency.id}::uuid,
        'draft',
        'private',
        ${JSON.stringify(data)}::jsonb,
        1,
        'eligible',
        ${clerkUserId},
        ${clerkUserId}
      WHERE NOT EXISTS (SELECT 1 FROM current)
        AND ${expectedVersion}::int IS NULL
      RETURNING *
    ),
    saved AS (
      SELECT * FROM updated
      UNION ALL
      SELECT * FROM inserted
    ),
    history AS (
      INSERT INTO agent_funded_passport_versions (
        id,
        workspace_id,
        passport_id,
        athlete_identity_id,
        funding_agency_id,
        version,
        data,
        source_kind,
        created_by_clerk_user_id
      )
      SELECT
        ${versionId}::uuid,
        workspace_id,
        id,
        athlete_identity_id,
        funding_agency_id,
        version,
        data,
        'agency_declared',
        ${clerkUserId}
      FROM saved
    )
    SELECT id, data, version, created_at, updated_at
    FROM saved
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("Passport version conflict");
  return toPrivateDto(
    String(row.id),
    filterAgentPassportData(
      validateAthletePassportData(typeof row.data === "string" ? JSON.parse(row.data) : row.data),
      mandate.permissions,
    ),
    Number(row.version),
    new Date(String(row.created_at)).toISOString(),
    new Date(String(row.updated_at)).toISOString(),
  );
};
