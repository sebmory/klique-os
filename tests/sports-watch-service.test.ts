import { describe, expect, it, vi } from "vitest";
import {
  createSportsWatchService,
  type SportsWatchAdminIdentity,
} from "@/lib/sports-watch/service";
import type {
  CollectedSportsWatchCandidate,
} from "@/lib/sports-watch/bcbulle-collector";
import type { SportsWatchRepository } from "@/lib/sports-watch/repository";
import type { Athlete } from "@/types/athlete";
import type {
  BeBasketBinding,
  IwwfBinding,
  SafvBinding,
  SportsWatchCandidate,
  SportsWatchCollectionObservation,
  SwissBasketballBinding,
  SwissBadmintonBinding,
} from "@/types/sports-watch";
import { validateContextCollectionRequest } from "@/services/context-intelligence/request-validation";

const identity = (workspaceId: string): SportsWatchAdminIdentity => ({
  workspaceId,
  clerkUserId: `admin-${workspaceId}`,
});

const athlete = {
  key: "antoine-majeux",
  athleteId: "antoine-majeux",
  name: "Antoine Majeux",
  sport: "Badminton",
  club: "BC Bulle",
} as Athlete;

const swissVerification = (selectedAthlete = athlete, playerId = "206063") => ({
  athlete: {
    id: selectedAthlete.athleteId!,
    name: selectedAthlete.name,
    sport: selectedAthlete.sport,
    club: selectedAthlete.club,
  },
  officialIdentity: {
    profileUrl: `https://sb.tournamentsoftware.com/player-profile/00000000-0000-4000-8000-${playerId.padStart(12, "0")}`,
    profileUuid: `00000000-0000-4000-8000-${playerId.padStart(12, "0")}`,
    playerId,
    name: selectedAthlete.name,
    club: selectedAthlete.club,
  },
  clubComparison: "matching" as const,
  evidence: [`Identifiant joueur ${playerId}.`],
  verifiedAt: "2026-10-26T10:00:00.000Z",
});

const iwwfAthlete = {
  key: "giuliano-muret",
  athleteId: "giuliano-muret",
  name: "Giuliano Muret",
  sport: "Wakesurf",
  club: "Aloha Wake à Estavayer-le-Lac",
} as Athlete;

const iwwfVerification = (selectedAthlete = iwwfAthlete, officialAthleteId = "SUI982014944") => ({
  athlete: {
    id: selectedAthlete.athleteId!,
    name: selectedAthlete.name,
    sport: selectedAthlete.sport,
    club: selectedAthlete.club,
  },
  officialIdentity: {
    profileUrl: `https://ems.iwwf.sport/Athletes/Profile/${officialAthleteId}`,
    athleteId: officialAthleteId,
    name: selectedAthlete.name,
    birthYear: 2015,
  },
  evidence: [`Identifiant athlète IWWF ${officialAthleteId}.`],
  verifiedAt: "2026-10-26T10:00:00.000Z",
});

const safvAthlete = {
  key: "herez-moussa",
  athleteId: "herez-moussa",
  name: "Herez Moussa",
  sport: "Football américain",
  club: "Lausanne Owls",
} as Athlete;

const safvVerification = () => ({
  athlete: {
    id: safvAthlete.athleteId!,
    name: safvAthlete.name,
    sport: safvAthlete.sport,
    club: safvAthlete.club,
  },
  officialTeam: {
    scheduleUrl: "https://www.safv.ch/spiele-366618v4/leagues/14028",
    leagueId: "14028",
    teamId: "352051",
    teamName: "LUCAF Owls",
    competitionName: "NLB",
    seasonId: "217",
    seasonName: "2026",
  },
  clubComparison: "matching" as const,
  evidence: ["Résultat collectif uniquement."],
  verifiedAt: "2026-07-10T10:00:00.000Z",
});

const beBasketAthlete = {
  key: "mila-benjak",
  athleteId: "mila-benjak",
  name: "Mila Benjak",
  sport: "Basketball",
  club: "BCF Elfic Fribourg",
} as Athlete;

const beBasketVerification = () => ({
  athlete: {
    id: beBasketAthlete.athleteId!,
    name: beBasketAthlete.name,
    sport: beBasketAthlete.sport,
    club: beBasketAthlete.club,
  },
  officialIdentity: {
    calendarUrl: "https://www.bebasket.fr/equipe/bcf-elfic-fribourg/calendrier",
    teamSlug: "bcf-elfic-fribourg",
    teamName: "BCF Elfic Fribourg",
    playerName: "Mila Benjak",
  },
  evidence: ["BeBasket est une source tierce."],
  verifiedAt: "2026-10-27T10:00:00.000Z",
});

const swissBasketballVerification = (teamId: string, teamName: string) => ({
  athlete: {
    id: beBasketAthlete.athleteId!,
    name: beBasketAthlete.name,
    sport: beBasketAthlete.sport,
    club: beBasketAthlete.club,
  },
  officialIdentity: {
    scheduleUrl: `https://swiss.basketball/basketplan/findAllLeagueHoldings.do?lang=fr&xmlView=rss&leagueId=7&federationId=12&seasonId=31`,
    federationId: "12",
    seasonId: "31",
    seasonName: "2026-2027",
    leagueId: "7",
    leagueName: "NLB Women",
    teamId,
    teamName,
    clubId: "199",
    playerId: "71375",
    playerName: "Mila Benjak",
  },
  evidence: [`Équipe officielle ${teamName}.`],
  verifiedAt: "2026-10-27T10:00:00.000Z",
});

const collectedCandidate = (contentHash: string, excerpt: string): CollectedSportsWatchCandidate => ({
  sourceKey: "bc-bulle",
  athlete: {
    id: athlete.athleteId!,
    name: athlete.name,
    sport: athlete.sport,
    club: athlete.club,
  },
  sourceName: "Badminton Club Bulle",
  sourceUrl: "https://bcbulle.ch/feed/",
  articleUrl: "https://bcbulle.ch/resultats-seen-turnier/",
  title: "Résultats : Seen-Turnier",
  excerpt,
  resultKind: "individual_result",
  publicationDate: "2026-10-20T15:26:03.000Z",
  eventDateFrom: "2026-10-18",
  eventDateTo: "2026-10-18",
  collectedAt: "2026-10-26T10:00:00.000Z",
  attributionStatus: "matched",
  attributionEvidence: [
    "Nom complet présent dans la publication officielle de Badminton Club Bulle.",
    "Le sport CRM concorde avec le badminton.",
    "Le club CRM concorde avec BC Bulle.",
  ],
  logicalKey: "logical-key",
  contentHash,
});

const createMemoryRepository = (): SportsWatchRepository => {
  const records: Array<{
    workspaceId: string;
    logicalKey: string;
    contentHash: string;
    candidate: SportsWatchCandidate;
  }> = [];
  let sequence = 0;
  let runActive = false;
  const bindings: Array<{ workspaceId: string; binding: SwissBadmintonBinding }> = [];
  const iwwfBindings: Array<{ workspaceId: string; binding: IwwfBinding }> = [];
  const safvBindings: Array<{ workspaceId: string; binding: SafvBinding }> = [];
  const beBasketBindings: Array<{ workspaceId: string; binding: BeBasketBinding }> = [];
  const swissBasketballBindings: Array<{
    workspaceId: string;
    binding: SwissBasketballBinding;
  }> = [];

  return {
    async startRun() {
      if (runActive) return null;
      runActive = true;
      return "11111111-1111-4111-8111-111111111111";
    },
    async completeRun() {
      runActive = false;
    },
    async failRun() {
      runActive = false;
    },
    async saveCandidates(workspaceId, candidates) {
      let created = 0;
      for (const item of candidates) {
        if (records.some((record) =>
          record.workspaceId === workspaceId
          && record.candidate.athleteId === item.athlete.id
          && record.logicalKey === item.logicalKey
          && record.contentHash === item.contentHash)) {
          continue;
        }
        const previous = records
          .filter((record) =>
            record.workspaceId === workspaceId
            && record.candidate.athleteId === item.athlete.id
            && record.logicalKey === item.logicalKey)
          .at(-1);
        sequence += 1;
        records.push({
          workspaceId,
          logicalKey: item.logicalKey,
          contentHash: item.contentHash,
          candidate: {
            id: `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`,
            athleteId: item.athlete.id,
            athleteName: item.athlete.name,
            sourceName: item.sourceName,
            sourceUrl: item.sourceUrl,
            articleUrl: item.articleUrl,
            title: item.title,
            excerpt: item.excerpt,
            resultKind: item.resultKind,
            publicationDate: item.publicationDate,
            eventDateFrom: item.eventDateFrom,
            eventDateTo: item.eventDateTo,
            collectedAt: item.collectedAt,
            attributionStatus: item.attributionStatus,
            attributionEvidence: item.attributionEvidence,
            verificationStatus: item.verificationStatus ?? "unverified",
            adminStatus: "pending",
            supersedesCandidateId: previous?.candidate.id ?? null,
            version: 1,
          },
        });
        created += 1;
      }
      return created;
    },
    async listCandidates(workspaceId) {
      return records.filter((record) => record.workspaceId === workspaceId).map((record) => record.candidate);
    },
    async listCandidatePage(workspaceId, input) {
      const workspaceCandidates = records
        .filter((record) => record.workspaceId === workspaceId)
        .map((record) => record.candidate);
      const supersededIds = new Set(workspaceCandidates
        .map((candidate) => candidate.supersedesCandidateId)
        .filter((id): id is string => Boolean(id)));
      const ordered = workspaceCandidates
        .filter((record) =>
          input.group === "history"
            ? record.adminStatus === "exploited"
              || record.adminStatus === "rejected"
              || record.adminStatus === "dismissed"
              || supersededIds.has(record.id)
            : record.adminStatus === input.group && !supersededIds.has(record.id))
        .sort((left, right) =>
          right.collectedAt.localeCompare(left.collectedAt)
          || right.id.localeCompare(left.id));
      const afterCursor = input.cursor
        ? ordered.filter((candidate) =>
            candidate.collectedAt < input.cursor!.collectedAt
            || (
              candidate.collectedAt === input.cursor!.collectedAt
              && candidate.id < input.cursor!.id
            ))
        : ordered;
      const items = afterCursor.slice(0, input.limit);
      const hasMore = afterCursor.length > input.limit;
      const last = items.at(-1);
      return {
        group: input.group,
        items,
        hasMore,
        nextCursor: hasMore && last
          ? Buffer.from(JSON.stringify({
              collectedAt: last.collectedAt,
              id: last.id,
            })).toString("base64url")
          : null,
        limit: input.limit,
      };
    },
    async countCandidates(workspaceId) {
      const workspaceCandidates = records
        .filter((record) => record.workspaceId === workspaceId)
        .map((record) => record.candidate);
      return {
        pending: workspaceCandidates.filter((candidate) => candidate.adminStatus === "pending").length,
        validated: workspaceCandidates.filter((candidate) => candidate.adminStatus === "validated").length,
        exploited: workspaceCandidates.filter((candidate) => candidate.adminStatus === "exploited").length,
        rejected: workspaceCandidates.filter((candidate) => candidate.adminStatus === "rejected").length,
        dismissed: workspaceCandidates.filter((candidate) => candidate.adminStatus === "dismissed").length,
        superseded: workspaceCandidates.filter((candidate) =>
          candidate.adminStatus !== "exploited"
          && candidate.adminStatus !== "rejected"
          && candidate.adminStatus !== "dismissed"
          && workspaceCandidates.some((replacement) =>
            replacement.supersedesCandidateId === candidate.id)).length,
        supersededPending: workspaceCandidates.filter((candidate) =>
          candidate.adminStatus === "pending"
          && workspaceCandidates.some((replacement) =>
            replacement.supersedesCandidateId === candidate.id)).length,
        supersededValidated: workspaceCandidates.filter((candidate) =>
          candidate.adminStatus === "validated"
          && workspaceCandidates.some((replacement) =>
            replacement.supersedesCandidateId === candidate.id)).length,
      };
    },
    async countCandidatesByAthlete(workspaceId) {
      const workspaceCandidates = records
        .filter((record) => record.workspaceId === workspaceId)
        .map((record) => record.candidate);
      const supersededIds = new Set(workspaceCandidates
        .map((candidate) => candidate.supersedesCandidateId)
        .filter((id): id is string => Boolean(id)));
      const counts = new Map<string, {
        athleteId: string;
        athleteName: string;
        pending: number;
        validated: number;
      }>();
      for (const candidate of workspaceCandidates) {
        if (supersededIds.has(candidate.id)) continue;
        if (candidate.adminStatus !== "pending" && candidate.adminStatus !== "validated") continue;
        const current = counts.get(candidate.athleteId) ?? {
          athleteId: candidate.athleteId,
          athleteName: candidate.athleteName,
          pending: 0,
          validated: 0,
        };
        current[candidate.adminStatus] += 1;
        counts.set(candidate.athleteId, current);
      }
      return [...counts.values()];
    },
    async getCandidate(workspaceId, candidateId) {
      return records.find((record) =>
        record.workspaceId === workspaceId
        && record.candidate.id === candidateId)?.candidate ?? null;
    },
    async reviewCandidate(input) {
      const record = records.find((item) =>
        item.workspaceId === input.workspaceId
        && item.candidate.id === input.candidateId
        && item.candidate.adminStatus === input.expectedAdminStatus
        && item.candidate.version === input.expectedVersion);
      if (!record) return null;
      record.candidate = {
        ...record.candidate,
        adminStatus: input.status,
        version: record.candidate.version + 1,
      };
      return record.candidate;
    },
    async getValidatedCandidate(workspaceId, candidateId) {
      return records.find((record) =>
        record.workspaceId === workspaceId
        && record.candidate.id === candidateId
        && ["validated", "exploited"].includes(record.candidate.adminStatus))?.candidate ?? null;
    },
    async getArticleCandidates(workspaceId, candidateIds) {
      const supersededIds = new Set(
        records
          .filter((record) => record.workspaceId === workspaceId)
          .map((record) => record.candidate.supersedesCandidateId)
          .filter((candidateId): candidateId is string => Boolean(candidateId)),
      );
      return candidateIds.flatMap((candidateId) => {
        const candidate = records.find((record) =>
          record.workspaceId === workspaceId
          && record.candidate.id === candidateId
          && record.candidate.adminStatus === "validated"
          && !supersededIds.has(record.candidate.id))?.candidate;
        return candidate ? [candidate] : [];
      });
    },
    async getInterviewCandidates(workspaceId, athleteId, preferredCandidateId) {
      const supersededIds = new Set(
        records
          .filter((record) => record.workspaceId === workspaceId)
          .map((record) => record.candidate.supersedesCandidateId)
          .filter((candidateId): candidateId is string => Boolean(candidateId)),
      );
      return records
        .filter((record) =>
          record.workspaceId === workspaceId
          && record.candidate.athleteId === athleteId
          && ["pending", "validated", "exploited"].includes(record.candidate.adminStatus)
          && !supersededIds.has(record.candidate.id))
        .map((record) => record.candidate)
        .sort((left, right) => {
          if (left.id === preferredCandidateId) return -1;
          if (right.id === preferredCandidateId) return 1;
          const leftDate = left.eventDateFrom ?? left.publicationDate ?? left.collectedAt;
          const rightDate = right.eventDateFrom ?? right.publicationDate ?? right.collectedAt;
          return rightDate.localeCompare(leftDate);
        })
        .slice(0, 8);
    },
    async getBriefCandidates(workspaceId, preferredCandidateId) {
      const supersededIds = new Set(
        records
          .filter((record) => record.workspaceId === workspaceId)
          .map((record) => record.candidate.supersedesCandidateId)
          .filter((candidateId): candidateId is string => Boolean(candidateId)),
      );
      return records
        .filter((record) =>
          record.workspaceId === workspaceId
          && ["validated", "exploited"].includes(record.candidate.adminStatus)
          && !supersededIds.has(record.candidate.id))
        .map((record) => record.candidate)
        .sort((left, right) => {
          if (left.id === preferredCandidateId) return -1;
          if (right.id === preferredCandidateId) return 1;
          const leftDate = left.eventDateFrom ?? left.publicationDate ?? left.collectedAt;
          const rightDate = right.eventDateFrom ?? right.publicationDate ?? right.collectedAt;
          return rightDate.localeCompare(leftDate);
        })
        .slice(0, 12);
    },
    async listSwissBindings(workspaceId) {
      return bindings
        .filter((record) => record.workspaceId === workspaceId)
        .map((record) => record.binding);
    },
    async getActiveSwissBinding(workspaceId, athleteId) {
      return bindings.find((record) =>
        record.workspaceId === workspaceId
        && record.binding.athleteId === athleteId
        && record.binding.active)?.binding ?? null;
    },
    async saveSwissBinding(input) {
      const existing = bindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.verification.athlete.id);
      if (existing && existing.binding.version !== input.expectedVersion) return null;
      const duplicate = bindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId !== input.verification.athlete.id
        && record.binding.active
        && (
          record.binding.officialIdentity.playerId === input.verification.officialIdentity.playerId
          || record.binding.officialIdentity.profileUuid === input.verification.officialIdentity.profileUuid
        ));
      if (duplicate) throw Object.assign(new Error("duplicate"), { code: "23505" });
      const binding: SwissBadmintonBinding = {
        id: existing?.binding.id ?? `10000000-0000-4000-8000-${String(bindings.length + 1).padStart(12, "0")}`,
        athleteId: input.verification.athlete.id,
        officialIdentity: input.verification.officialIdentity,
        clubComparison: input.verification.clubComparison,
        evidence: input.verification.evidence,
        verifiedAt: input.verification.verifiedAt,
        confirmedAt: input.confirmedAt,
        active: true,
        disabledAt: null,
        version: existing ? existing.binding.version + 1 : 1,
      };
      if (existing) existing.binding = binding;
      else bindings.push({ workspaceId: input.workspaceId, binding });
      return binding;
    },
    async disableSwissBinding(input) {
      const existing = bindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.athleteId
        && record.binding.active
        && record.binding.version === input.expectedVersion);
      if (!existing) return null;
      existing.binding = {
        ...existing.binding,
        active: false,
        disabledAt: "2026-10-26T10:00:00.000Z",
        version: existing.binding.version + 1,
      };
      return existing.binding;
    },
    async listIwwfBindings(workspaceId) {
      return iwwfBindings
        .filter((record) => record.workspaceId === workspaceId)
        .map((record) => record.binding);
    },
    async getActiveIwwfBinding(workspaceId, athleteId) {
      return iwwfBindings.find((record) =>
        record.workspaceId === workspaceId
        && record.binding.athleteId === athleteId
        && record.binding.active)?.binding ?? null;
    },
    async saveIwwfBinding(input) {
      const existing = iwwfBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.verification.athlete.id);
      if (existing && existing.binding.version !== input.expectedVersion) return null;
      const duplicate = iwwfBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId !== input.verification.athlete.id
        && record.binding.active
        && (
          record.binding.officialIdentity.athleteId === input.verification.officialIdentity.athleteId
          || record.binding.officialIdentity.profileUrl === input.verification.officialIdentity.profileUrl
        ));
      if (duplicate) throw Object.assign(new Error("duplicate"), { code: "23505" });
      const binding: IwwfBinding = {
        id: existing?.binding.id ?? `20000000-0000-4000-8000-${String(iwwfBindings.length + 1).padStart(12, "0")}`,
        athleteId: input.verification.athlete.id,
        officialIdentity: input.verification.officialIdentity,
        evidence: input.verification.evidence,
        verifiedAt: input.verification.verifiedAt,
        confirmedAt: input.confirmedAt,
        active: true,
        disabledAt: null,
        version: existing ? existing.binding.version + 1 : 1,
      };
      if (existing) existing.binding = binding;
      else iwwfBindings.push({ workspaceId: input.workspaceId, binding });
      return binding;
    },
    async disableIwwfBinding(input) {
      const existing = iwwfBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.athleteId
        && record.binding.active
        && record.binding.version === input.expectedVersion);
      if (!existing) return null;
      existing.binding = {
        ...existing.binding,
        active: false,
        disabledAt: "2026-10-26T10:00:00.000Z",
        version: existing.binding.version + 1,
      };
      return existing.binding;
    },
    async listSafvBindings(workspaceId) {
      return safvBindings
        .filter((record) => record.workspaceId === workspaceId)
        .map((record) => record.binding);
    },
    async getActiveSafvBinding(workspaceId, athleteId) {
      return safvBindings.find((record) =>
        record.workspaceId === workspaceId
        && record.binding.athleteId === athleteId
        && record.binding.active)?.binding ?? null;
    },
    async saveSafvBinding(input) {
      const existing = safvBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.verification.athlete.id);
      if (existing && existing.binding.version !== input.expectedVersion) return null;
      const binding: SafvBinding = {
        id: existing?.binding.id ?? `30000000-0000-4000-8000-${String(safvBindings.length + 1).padStart(12, "0")}`,
        athleteId: input.verification.athlete.id,
        officialTeam: input.verification.officialTeam,
        clubComparison: input.verification.clubComparison,
        evidence: input.verification.evidence,
        verifiedAt: input.verification.verifiedAt,
        confirmedAt: input.confirmedAt,
        active: true,
        disabledAt: null,
        version: existing ? existing.binding.version + 1 : 1,
      };
      if (existing) existing.binding = binding;
      else safvBindings.push({ workspaceId: input.workspaceId, binding });
      return binding;
    },
    async disableSafvBinding(input) {
      const existing = safvBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.athleteId
        && record.binding.active
        && record.binding.version === input.expectedVersion);
      if (!existing) return null;
      existing.binding = {
        ...existing.binding,
        active: false,
        disabledAt: "2026-10-26T10:00:00.000Z",
        version: existing.binding.version + 1,
      };
      return existing.binding;
    },
    async listBeBasketBindings(workspaceId) {
      return beBasketBindings
        .filter((record) => record.workspaceId === workspaceId)
        .map((record) => record.binding);
    },
    async getActiveBeBasketBinding(workspaceId, athleteId) {
      return beBasketBindings.find((record) =>
        record.workspaceId === workspaceId
        && record.binding.athleteId === athleteId
        && record.binding.active)?.binding ?? null;
    },
    async saveBeBasketBinding(input) {
      const existing = beBasketBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.verification.athlete.id);
      if (existing && existing.binding.version !== input.expectedVersion) return null;
      const binding: BeBasketBinding = {
        id: existing?.binding.id ?? `40000000-0000-4000-8000-${String(beBasketBindings.length + 1).padStart(12, "0")}`,
        athleteId: input.verification.athlete.id,
        officialIdentity: input.verification.officialIdentity,
        evidence: input.verification.evidence,
        verifiedAt: input.verification.verifiedAt,
        confirmedAt: input.confirmedAt,
        active: true,
        disabledAt: null,
        version: existing ? existing.binding.version + 1 : 1,
      };
      if (existing) existing.binding = binding;
      else beBasketBindings.push({ workspaceId: input.workspaceId, binding });
      return binding;
    },
    async disableBeBasketBinding(input) {
      const existing = beBasketBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.athleteId
        && record.binding.active
        && record.binding.version === input.expectedVersion);
      if (!existing) return null;
      existing.binding = {
        ...existing.binding,
        active: false,
        disabledAt: "2026-10-26T10:00:00.000Z",
        version: existing.binding.version + 1,
      };
      return existing.binding;
    },
    async listSwissBasketballBindings(workspaceId) {
      return swissBasketballBindings
        .filter((record) => record.workspaceId === workspaceId)
        .map((record) => record.binding);
    },
    async getActiveSwissBasketballBindings(workspaceId, athleteId) {
      return swissBasketballBindings
        .filter((record) =>
          record.workspaceId === workspaceId
          && record.binding.athleteId === athleteId
          && record.binding.active)
        .map((record) => record.binding);
    },
    async saveSwissBasketballBinding(input) {
      const official = input.verification.officialIdentity;
      const existing = swissBasketballBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.athleteId === input.verification.athlete.id
        && record.binding.officialIdentity.seasonId === official.seasonId
        && record.binding.officialIdentity.leagueId === official.leagueId
        && record.binding.officialIdentity.teamId === official.teamId);
      if (existing && existing.binding.version !== input.expectedVersion) return null;
      const binding: SwissBasketballBinding = {
        id: existing?.binding.id
          ?? `50000000-0000-4000-8000-${String(swissBasketballBindings.length + 1).padStart(12, "0")}`,
        athleteId: input.verification.athlete.id,
        officialIdentity: official,
        evidence: input.verification.evidence,
        verifiedAt: input.verification.verifiedAt,
        confirmedAt: input.confirmedAt,
        active: true,
        disabledAt: null,
        version: existing ? existing.binding.version + 1 : 1,
      };
      if (existing) existing.binding = binding;
      else swissBasketballBindings.push({ workspaceId: input.workspaceId, binding });
      return binding;
    },
    async disableSwissBasketballBinding(input) {
      const existing = swissBasketballBindings.find((record) =>
        record.workspaceId === input.workspaceId
        && record.binding.id === input.bindingId
        && record.binding.active
        && record.binding.version === input.expectedVersion);
      if (!existing) return null;
      existing.binding = {
        ...existing.binding,
        active: false,
        disabledAt: "2026-10-27T10:00:00.000Z",
        version: existing.binding.version + 1,
      };
      return existing.binding;
    },
    async getManualEntryByIdempotency() {
      return null;
    },
    async getExactManualEntry() {
      return null;
    },
    async listManualEntryDuplicates() {
      return [];
    },
    async createManualEntry() {
      throw new Error("Manual entry is not used by this test repository.");
    },
  };
};

describe("sports watch service", () => {
  it("collects multiple Swiss Basketball teams, deduplicates common matches and reports partial coverage", async () => {
    const repository = createMemoryRepository();
    const candidate: CollectedSportsWatchCandidate = {
      ...collectedCandidate("swiss-basketball-hash", [
        "Source : Swiss Basketball — source officielle.",
        "Compétition : NLB Women · 2026-2027.",
        "Équipe : Elfic Fribourg Génération.",
        "Match : Elfic Fribourg Génération 63–51 BC Arlesheim.",
        "Présence nominative : Benjak Mila.",
        "Titularisation : non.",
        "Statistiques individuelles explicitement présentes : PTS 16.",
      ].join(" ")),
      sourceKey: "swiss-basketball",
      athlete: {
        id: beBasketAthlete.athleteId!,
        name: beBasketAthlete.name,
        sport: beBasketAthlete.sport,
        club: beBasketAthlete.club,
      },
      sourceName: "Swiss Basketball — source officielle",
      sourceUrl: swissBasketballVerification("1269", "Elfic Fribourg Génération")
        .officialIdentity.scheduleUrl,
      articleUrl: "https://swiss.basketball/basketplan/showGameOverview.do?lang=fr&xmlView=rss&gameId=367576",
      title: "Elfic Fribourg Génération 63–51 BC Arlesheim — Benjak Mila",
      eventDateFrom: "2026-10-25",
      eventDateTo: "2026-10-25",
      logicalKey: "swiss-basketball|31|7|1269|367576|71375",
    };
    const collectSwissBasketball = vi.fn(async (
      _selectedAthlete,
      options: { swissBasketballIdentity?: { teamId: string; teamName: string } },
    ) => {
      if (options.swissBasketballIdentity?.teamId === "8888") {
        throw new Error("feuille indisponible");
      }
      return {
        candidates: [candidate],
        observations: [{
          matchUrl: candidate.articleUrl,
          title: candidate.title,
          eventDate: "2026-10-25",
          status: "participation_explicit" as const,
        }],
        scannedCount: 14,
        recentCount: 1,
      };
    });
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [beBasketAthlete],
      collectors: { "swiss-basketball": collectSwissBasketball },
      verifySwissBasketballBinding: vi.fn(async (_selected, options) =>
        swissBasketballVerification(
          options.teamId,
          options.teamId === "1269"
            ? "Elfic Fribourg Génération"
            : options.teamId === "7777"
              ? "Équipe secondaire"
              : "Équipe indisponible",
        )),
      now: () => new Date("2026-10-27T10:00:00.000Z"),
    });

    for (const teamId of ["1269", "7777", "8888"]) {
      await service.confirmSwissBasketballBinding(
        beBasketAthlete.athleteId,
        "31",
        "7",
        teamId,
        "71375",
        "Mila Benjak",
        true,
        0,
        identity("workspace-a"),
      );
    }
    const run = await service.run(
      "swiss-basketball",
      beBasketAthlete.athleteId,
      identity("workspace-a"),
    );

    expect(collectSwissBasketball).toHaveBeenCalledTimes(3);
    expect(run.createdCount).toBe(1);
    expect(run.message).toContain("Couverture partielle : 1 rattachement en échec");
    expect(run.message).toContain("Équipe indisponible · NLB Women");
    const swissCandidates = run.candidates.filter((item) =>
      item.sourceName === "Swiss Basketball — source officielle");
    expect(swissCandidates).toHaveLength(1);
    const validated = await service.review(
      swissCandidates[0].id,
      "validated",
      swissCandidates[0].version,
      identity("workspace-a"),
    );
    const prefill = await service.buildArticlePrefill(
      validated.id,
      identity("workspace-a"),
    );
    expect(prefill.materials.map((material) => material.text).join(" ")).toContain("PTS 16");
    expect(prefill.materials[0].provenance).toContain(
      "Swiss Basketball — source officielle",
    );
    expect(await service.listBeBasketBindings(identity("workspace-a"))).toEqual([]);
  });

  it("requires explicit Admin confirmation before saving an official identity match", async () => {
    const verifyOfficialIdentity = vi.fn(async () =>
      swissBasketballVerification("1269", "Elfic Fribourg Génération"));
    const service = createSportsWatchService({
      repository: createMemoryRepository(),
      getAthletes: async () => [beBasketAthlete],
      verifySwissBasketballBinding: verifyOfficialIdentity,
    });

    await expect(service.confirmSwissBasketballBinding(
      beBasketAthlete.athleteId,
      "31",
      "7",
      "1269",
      "71375",
      "Mila Benjak",
      false,
      0,
      identity("workspace-a"),
    )).rejects.toThrow("Confirmez explicitement");
    expect(verifyOfficialIdentity).not.toHaveBeenCalled();
    expect(await service.listSwissBasketballBindings(identity("workspace-a"))).toEqual([]);
  });

  it("persists a confirmed CRM-to-official identity difference as binding evidence", async () => {
    const repository = createMemoryRepository();
    const libanAthlete: Athlete = {
      ...beBasketAthlete,
      key: "liban-maxamed",
      athleteId: "liban-maxamed",
      name: "Liban Maxamed",
      club: "Sion Basket",
    };
    const verification = {
      ...swissBasketballVerification("1713", "Sion Basket"),
      athlete: {
        id: "liban-maxamed",
        name: "Liban Maxamed",
        sport: "Basketball",
        club: "Sion Basket",
      },
      officialIdentity: {
        ...swissBasketballVerification("1713", "Sion Basket").officialIdentity,
        leagueId: "3",
        leagueName: "NL1 Men",
        playerId: "76411",
        playerName: "Cadbullahi Maxamed Liban",
      },
    };
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [libanAthlete],
      verifySwissBasketballBinding: vi.fn(async () => verification),
    });

    const binding = await service.confirmSwissBasketballBinding(
      "liban-maxamed",
      "31",
      "3",
      "1713",
      "76411",
      "Cadbullahi Maxamed Liban",
      true,
      0,
      identity("workspace-a"),
    );

    expect(binding.officialIdentity).toMatchObject({
      playerId: "76411",
      playerName: "Cadbullahi Maxamed Liban",
    });
    expect(binding.evidence.join(" ")).toContain(
      "identité CRM Liban Maxamed ↔ identité officielle Cadbullahi Maxamed Liban, joueur 76411",
    );
  });

  it("passes and persists a configured regional federation", async () => {
    const repository = createMemoryRepository();
    const verifyOfficialIdentity = vi.fn(async (
      _selected: unknown,
      options: { federationId?: string },
    ) => ({
      ...swissBasketballVerification("326", "BBC Cossonay U20M   (AVB)"),
      officialIdentity: {
        ...swissBasketballVerification("326", "BBC Cossonay U20M   (AVB)").officialIdentity,
        federationId: options.federationId ?? "12",
        leagueId: "984",
        leagueName: "U 20M",
        playerId: "83782",
        playerName: "Pinton Tylian",
      },
    }));
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [beBasketAthlete],
      verifySwissBasketballBinding: verifyOfficialIdentity,
    });

    const binding = await service.confirmSwissBasketballBinding(
      beBasketAthlete.athleteId,
      "31",
      "984",
      "326",
      "83782",
      "Pinton Tylian",
      true,
      0,
      identity("workspace-a"),
      "6",
    );

    expect(verifyOfficialIdentity).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ federationId: "6" }),
    );
    expect(binding.officialIdentity.federationId).toBe("6");
  });

  it("keeps BeBasket third-party facts unverified through Admin review and Article transfer", async () => {
    const repository = createMemoryRepository();
    const excerpt = [
      "Source : BeBasket — source tierce.",
      "Statut factuel : non vérifié ; aucune corroboration officielle.",
      "Participation explicitement documentée pour Mila Benjak.",
      "Statistiques explicitement présentes : MIN 2:16 · PTS 1 · LF 1/2.",
    ].join(" ");
    const collectBeBasket = vi.fn(async () => ({
      candidates: [{
        ...collectedCandidate("bebasket-hash", excerpt),
        sourceKey: "bebasket" as const,
        athlete: beBasketVerification().athlete,
        sourceName: "BeBasket — source tierce",
        sourceUrl: beBasketVerification().officialIdentity.calendarUrl,
        articleUrl: "https://www.bebasket.fr/match/01a11769-7ce4-7bfe-b0de-89de7cc46107",
        title: "BCF Elfic Fribourg vs Nyon Basket Feminin — Mila Benjak",
        eventDateFrom: "2026-10-25",
        eventDateTo: "2026-10-25",
        logicalKey: "bebasket|match|mila-benjak",
      }],
      observations: [{
        matchUrl: "https://www.bebasket.fr/match/01a11769-7ce4-7bfe-b0de-89de7cc46107",
        title: "BCF Elfic Fribourg vs Nyon Basket Feminin",
        eventDate: "2026-10-25",
        status: "participation_explicit" as SportsWatchCollectionObservation["status"],
      }],
      scannedCount: 1,
      recentCount: 1,
    }));
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [beBasketAthlete],
      collectors: { bebasket: collectBeBasket },
      verifyBeBasketBinding: vi.fn(async () => beBasketVerification()),
      now: () => new Date("2026-10-27T10:00:00.000Z"),
    });

    const binding = await service.confirmBeBasketBinding(
      beBasketAthlete.athleteId,
      beBasketVerification().officialIdentity.calendarUrl,
      beBasketVerification().officialIdentity.teamName,
      beBasketVerification().officialIdentity.playerName,
      0,
      identity("workspace-a"),
    );
    const run = await service.run(
      "bebasket",
      beBasketAthlete.athleteId,
      identity("workspace-a"),
    );

    expect(collectBeBasket).toHaveBeenCalledWith(
      expect.objectContaining({ id: beBasketAthlete.athleteId }),
      expect.objectContaining({ beBasketIdentity: binding.officialIdentity, lookbackDays: 30 }),
    );
    expect(run.message).toContain("Participation explicite : 1");
    const validated = await service.review(
      run.candidates[0].id,
      "validated",
      run.candidates[0].version,
      identity("workspace-a"),
    );
    expect(validated.verificationStatus).toBe("unverified");

    const prefill = await service.buildArticlePrefill(validated.id, identity("workspace-a"));
    expect(prefill.verificationStatus).toBe("unverified");
    expect(prefill.materials.map((material) => material.text).join(" ")).toContain("PTS 1");
    expect(prefill.materials[0].provenance).toContain("BeBasket — source tierce");
    expect(prefill.materials[0].provenance).toContain("Vérification factuelle : non vérifiée");

    collectBeBasket.mockResolvedValueOnce({
      candidates: [],
      observations: [{
        matchUrl: "https://www.bebasket.fr/match/zero-minute-fixture",
        title: "Ravens Geneve vs BCF Elfic Fribourg",
        eventDate: "2026-10-18",
        status: "player_listed_without_participation",
      }],
      scannedCount: 1,
      recentCount: 1,
    });
    const listedOnlyRun = await service.run(
      "bebasket",
      beBasketAthlete.athleteId,
      identity("workspace-a"),
    );
    expect(listedOnlyRun.message).toContain("Joueuse listée sans participation établie : 1");

    const ambiguousUrl = "https://www.bebasket.fr/match/ambiguous-team-fixture";
    collectBeBasket.mockResolvedValueOnce({
      candidates: [],
      observations: [{
        matchUrl: ambiguousUrl,
        title: "Equipe indécidable vs autre équipe",
        eventDate: "2026-10-19",
        status: "team_ambiguous",
      }],
      scannedCount: 1,
      recentCount: 1,
    });
    const ambiguousRun = await service.run(
      "bebasket",
      beBasketAthlete.athleteId,
      identity("workspace-a"),
    );
    expect(ambiguousRun.message).toContain("Feuille ambiguë écartée : 1");
    expect(ambiguousRun.message).toContain(ambiguousUrl);
  });

  it("uses an active SAFV binding and keeps collective provenance unverified for Article", async () => {
    const repository = createMemoryRepository();
    const excerpt = [
      "Résultat collectif — participation individuelle non vérifiée.",
      "NLB 2026.",
      "Équipes dans l’ordre officiel : Langenthal Invaders puis LUCAF Owls.",
      "Score final explicite : 28-7.",
    ].join(" ");
    const collectSafv = vi.fn(async () => ({
      candidates: [{
        ...collectedCandidate("safv-hash", excerpt),
        sourceKey: "safv" as const,
        athlete: safvVerification().athlete,
        sourceName: "SAFV",
        sourceUrl: safvVerification().officialTeam.scheduleUrl,
        articleUrl: "https://www.safv.ch/games/2447915",
        title: "NLB 2026 — Langenthal Invaders vs LUCAF Owls",
        resultKind: "collective_result" as const,
        publicationDate: null,
        eventDateFrom: "2026-07-04",
        eventDateTo: "2026-07-04",
        logicalKey: "safv|14028|2447915",
      }],
      scannedCount: 1,
      recentCount: 1,
    }));
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [safvAthlete],
      collectors: { safv: collectSafv },
      verifySafvTeam: vi.fn(async () => safvVerification()),
      now: () => new Date("2026-07-10T10:00:00.000Z"),
    });

    await expect(service.run("safv", safvAthlete.athleteId, identity("workspace-a")))
      .rejects.toThrow("Configurez et confirmez");

    const binding = await service.confirmSafvBinding(
      safvAthlete.athleteId,
      safvVerification().officialTeam.scheduleUrl,
      "LUCAF Owls",
      0,
      identity("workspace-a"),
    );
    const run = await service.run("safv", safvAthlete.athleteId, identity("workspace-a"));
    expect(collectSafv).toHaveBeenCalledWith(
      expect.objectContaining({ id: safvAthlete.athleteId }),
      expect.objectContaining({ safvTeam: binding.officialTeam }),
    );
    expect(run.createdCount).toBe(1);
    const duplicateRun = await service.run(
      "safv",
      safvAthlete.athleteId,
      identity("workspace-a"),
    );
    expect(duplicateRun.createdCount).toBe(0);
    expect(duplicateRun.candidates).toHaveLength(1);

    const validated = await service.review(
      run.candidates[0].id,
      "validated",
      run.candidates[0].version,
      identity("workspace-a"),
    );
    const prefill = await service.buildArticlePrefill(validated.id, identity("workspace-a"));
    expect(prefill.verificationStatus).toBe("unverified");
    expect(prefill.materials).toHaveLength(1);
    expect(prefill.materials[0].text).toBe(excerpt);

    const disabled = await service.disableSafvBinding(
      safvAthlete.athleteId,
      binding.version,
      identity("workspace-a"),
    );
    expect(disabled.active).toBe(false);
    await expect(service.run("safv", safvAthlete.athleteId, identity("workspace-a")))
      .rejects.toThrow("Configurez et confirmez");
    expect(await service.list(identity("workspace-a"))).toHaveLength(1);
    expect(await service.listSafvBindings(identity("workspace-b"))).toEqual([]);
  });

  it("keeps an honest empty Kempo run and blocks validation when attribution is ambiguous", async () => {
    const repository = createMemoryRepository();
    const ambiguous = {
      ...collectedCandidate("kempo-ambiguous", "Timothée Fuchs participe à une compétition."),
      sourceKey: "kenpokan",
      athlete: {
        id: "timothee-fuchs",
        name: "Timothée Fuchs",
        sport: "Kempo",
        club: "Club inconnu",
      },
      sourceName: "Kenpokan Dojo",
      sourceUrl: "https://kenpokan-dojo.ch/feed/",
      articleUrl: "https://kenpokan-dojo.ch/competition/",
      attributionStatus: "ambiguous" as const,
    };
    let collection = { candidates: [] as CollectedSportsWatchCandidate[], scannedCount: 1, recentCount: 0 };
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [{
        key: "timothee-fuchs",
        athleteId: "timothee-fuchs",
        name: "Timothée Fuchs",
        sport: "Kempo",
        club: "Kenpokandojo",
      } as Athlete],
      collectors: {
        kenpokan: async () => collection,
      },
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });

    const empty = await service.run("kenpokan", "timothee-fuchs", identity("workspace-a"));
    expect(empty).toMatchObject({
      createdCount: 0,
      recentCount: 0,
      message: "Aucune publication Kenpokan Dojo des 30 derniers jours. Aucune archive n’a été remontée.",
    });

    collection = { candidates: [ambiguous], scannedCount: 1, recentCount: 1 };
    const run = await service.run("kenpokan", "timothee-fuchs", identity("workspace-a"));
    await expect(service.review(
      run.candidates[0].id,
      "validated",
      run.candidates[0].version,
      identity("workspace-a"),
    )).rejects.toThrow("attribution de ce candidat est ambiguë");
    await expect(service.review(
      run.candidates[0].id,
      "rejected",
      run.candidates[0].version,
      identity("workspace-a"),
    )).resolves.toMatchObject({ adminStatus: "rejected" });
  });

  it("verifies, confirms and injects an IWWF binding into the shared collector flow", async () => {
    const repository = createMemoryRepository();
    const collectIwwf = vi.fn(async () => ({
      candidates: [{
        ...collectedCandidate("iwwf-hash", "Tour : Final. Score explicite : 36,67."),
        sourceKey: "iwwf-wakesurf",
        athlete: {
          id: iwwfAthlete.athleteId!,
          name: iwwfAthlete.name,
          sport: iwwfAthlete.sport,
          club: iwwfAthlete.club,
        },
        sourceName: "IWWF Event Management System",
        sourceUrl: iwwfVerification().officialIdentity.profileUrl,
        articleUrl: "https://ems.iwwf.sport/Competitions/Details/official",
      }],
      scannedCount: 1,
      recentCount: 1,
    }));
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [iwwfAthlete],
      collectors: { "iwwf-wakesurf": collectIwwf },
      verifyIwwfProfile: vi.fn(async () => iwwfVerification()),
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });

    await expect(service.run(
      "iwwf-wakesurf",
      iwwfAthlete.athleteId,
      identity("workspace-a"),
    )).rejects.toThrow("Configurez et confirmez");

    const binding = await service.confirmIwwfBinding(
      iwwfAthlete.athleteId,
      iwwfVerification().officialIdentity.profileUrl,
      0,
      identity("workspace-a"),
    );
    const result = await service.run(
      "iwwf-wakesurf",
      iwwfAthlete.athleteId,
      identity("workspace-a"),
    );

    expect(binding).toMatchObject({
      athleteId: "giuliano-muret",
      active: true,
      officialIdentity: { athleteId: "SUI982014944" },
    });
    expect(collectIwwf).toHaveBeenCalledWith(
      expect.objectContaining({ id: "giuliano-muret" }),
      expect.objectContaining({
        iwwfProfile: expect.objectContaining({ athleteId: "SUI982014944" }),
      }),
    );
    expect(result).toMatchObject({
      sourceName: "IWWF Event Management System",
      sourceUrl: iwwfVerification().officialIdentity.profileUrl,
      createdCount: 1,
    });
    const candidate = await service.review(
      result.candidates[0].id,
      "validated",
      result.candidates[0].version,
      identity("workspace-a"),
    );
    const prefill = await service.buildArticlePrefill(candidate.id, identity("workspace-a"));
    expect(prefill).toMatchObject({
      athleteId: "giuliano-muret",
      verificationStatus: "unverified",
      materials: [expect.objectContaining({
        text: "Tour : Final. Score explicite : 36,67.",
      })],
    });
    expect(prefill.materials[0].provenance).toContain(
      "https://ems.iwwf.sport/Competitions/Details/official",
    );

    await service.disableIwwfBinding(
      iwwfAthlete.athleteId,
      binding.version,
      identity("workspace-a"),
    );
    await expect(service.run(
      "iwwf-wakesurf",
      iwwfAthlete.athleteId,
      identity("workspace-a"),
    )).rejects.toThrow("Configurez et confirmez");
    expect(await service.list(identity("workspace-a"))).toEqual([
      expect.objectContaining({ id: candidate.id, adminStatus: "validated" }),
    ]);
    expect(await service.listIwwfBindings(identity("workspace-b"))).toEqual([]);
  });

  it("uses the server-selected collector and run key", async () => {
    const repository = createMemoryRepository();
    const startRun = vi.spyOn(repository, "startRun");
    const collectSwiss = vi.fn(async () => ({
      candidates: [{
        ...collectedCandidate("swiss-hash", "Résultat officiel Swiss Badminton."),
        sourceKey: "swiss-badminton",
        sourceName: "Swiss Badminton / Tournamentsoftware",
        sourceUrl: "https://sb.tournamentsoftware.com/player-profile/official",
        articleUrl: "https://sb.tournamentsoftware.com/sport/draw.aspx?id=official&draw=1",
      }],
      scannedCount: 1,
      recentCount: 1,
    }));
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete],
      collectors: { "swiss-badminton": collectSwiss },
      verifySwissProfile: vi.fn(async () => swissVerification()),
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });

    await service.confirmSwissBinding(
      athlete.athleteId,
      swissVerification().officialIdentity.profileUrl,
      "",
      0,
      identity("workspace-a"),
    );
    await service.run("swiss-badminton", athlete.athleteId, identity("workspace-a"));

    expect(collectSwiss).toHaveBeenCalledOnce();
    expect(collectSwiss).toHaveBeenCalledWith(
      expect.objectContaining({ id: "antoine-majeux" }),
      expect.objectContaining({
        swissProfile: expect.objectContaining({ playerId: "206063" }),
      }),
    );
    expect(startRun).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: "workspace-a",
      sourceKey: "swiss-badminton",
      athleteId: "antoine-majeux",
    }));
  });

  it("reports Swiss Badminton partial coverage while preserving exploitable results", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete],
      collectors: {
        "swiss-badminton": async () => ({
          candidates: [{
            ...collectedCandidate("swiss-partial", "Résultat Swiss exploitable."),
            sourceKey: "swiss-badminton",
          }],
          scannedCount: 2,
          recentCount: 1,
          observations: [{
            matchUrl: "https://sb.tournamentsoftware.com/sport/draw.aspx?id=official&draw=11",
            title: "Épreuve ambiguë",
            eventDate: "2026-10-31",
            status: "binding_error",
            warning: "Discipline indécidable. URL : https://sb.tournamentsoftware.com/sport/draw.aspx?id=official&draw=11",
          }],
        }),
      },
      verifySwissProfile: vi.fn(async () => swissVerification()),
      now: () => new Date("2026-11-01T10:00:00.000Z"),
    });
    await service.confirmSwissBinding(
      athlete.athleteId,
      swissVerification().officialIdentity.profileUrl,
      "",
      0,
      identity("workspace-a"),
    );

    const result = await service.run(
      "swiss-badminton",
      athlete.athleteId,
      identity("workspace-a"),
    );

    expect(result.createdCount).toBe(1);
    expect(result.message).toContain("Couverture partielle : 1 rencontre inexploitable écartée.");
    expect(result.message).toContain("draw=11");
    expect(result.message).toContain("1 match récent exploitable examiné.");
    expect(result.candidates).toEqual([
      expect.objectContaining({ excerpt: "Résultat Swiss exploitable." }),
    ]);
  });

  it("distinguishes rejected Swiss Badminton matches from no recent match", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete],
      collectors: {
        "swiss-badminton": async () => ({
          candidates: [],
          scannedCount: 1,
          recentCount: 0,
          observations: [{
            matchUrl: "https://sb.tournamentsoftware.com/sport/draw.aspx?id=official&draw=87",
            title: "Tournoi d’Yverdon-les-Bains — XD - Serie 2 — Kwartfinale",
            eventDate: "",
            status: "binding_error",
            warning: "HTML incomplet. URL : https://sb.tournamentsoftware.com/sport/draw.aspx?id=official&draw=87",
          }],
        }),
      },
      verifySwissProfile: vi.fn(async () => swissVerification()),
      now: () => new Date("2026-12-06T10:00:00.000Z"),
    });
    await service.confirmSwissBinding(
      athlete.athleteId,
      swissVerification().officialIdentity.profileUrl,
      "",
      0,
      identity("workspace-a"),
    );

    const result = await service.run(
      "swiss-badminton",
      athlete.athleteId,
      identity("workspace-a"),
    );

    expect(result.message).toContain(
      "Des rencontres ont été détectées, mais aucune rencontre récente n’est exploitable.",
    );
    expect(result.message).not.toContain(
      "Aucun résultat Swiss Badminton daté des 30 derniers jours.",
    );
  });

  it("keeps an exploited identical result archived and creates a pending successor for a modified result", async () => {
    const repository = createMemoryRepository();
    let current = collectedCandidate("hash-v1", "Antoine Majeux termine à la 2ème place.");
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete],
      collectors: {
        "bc-bulle": async () => ({ candidates: [current], scannedCount: 1, recentCount: 1 }),
      },
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });

    const first = await service.run("bc-bulle", athlete.athleteId, identity("workspace-a"));
    expect(first.createdCount).toBe(1);
    const firstCandidate = first.candidates[0];
    const validated = await service.review(
      firstCandidate.id,
      "validated",
      firstCandidate.version,
      identity("workspace-a"),
    );
    await service.review(
      validated.id,
      "exploited",
      validated.version,
      identity("workspace-a"),
    );

    const duplicate = await service.run("bc-bulle", athlete.athleteId, identity("workspace-a"));
    expect(duplicate.createdCount).toBe(0);
    expect(duplicate.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: firstCandidate.id, adminStatus: "exploited" }),
    ]));

    current = collectedCandidate("hash-v2", "Antoine Majeux termine à la 1ère place.");
    const modified = await service.run("bc-bulle", athlete.athleteId, identity("workspace-a"));
    expect(modified.createdCount).toBe(1);
    expect(modified.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: firstCandidate.id, adminStatus: "exploited" }),
      expect.objectContaining({
        excerpt: "Antoine Majeux termine à la 1ère place.",
        adminStatus: "pending",
        supersedesCandidateId: firstCandidate.id,
      }),
    ]));
  });

  it("restores an exploited result without changing factual validation and refuses another workspace", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete],
      collectors: {
        "bc-bulle": async () => ({
          candidates: [collectedCandidate("hash-v1", "Résultat fixture.")],
          scannedCount: 1,
          recentCount: 1,
        }),
      },
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });
    const run = await service.run("bc-bulle", athlete.athleteId, identity("workspace-a"));
    const validated = await service.review(
      run.candidates[0].id,
      "validated",
      run.candidates[0].version,
      identity("workspace-a"),
    );
    const exploited = await service.review(
      validated.id,
      "exploited",
      validated.version,
      identity("workspace-a"),
    );

    expect(exploited).toMatchObject({
      adminStatus: "exploited",
      verificationStatus: "unverified",
    });
    await expect(service.buildArticlePrefill(exploited.id, identity("workspace-a")))
      .resolves.toMatchObject({ candidateId: exploited.id });
    await expect(service.review(
      exploited.id,
      "validated",
      exploited.version,
      identity("workspace-b"),
    )).rejects.toMatchObject({ code: "not_found" });

    const restored = await service.review(
      exploited.id,
      "validated",
      exploited.version,
      identity("workspace-a"),
    );
    expect(restored).toMatchObject({
      adminStatus: "validated",
      verificationStatus: "unverified",
    });
  });

  it("reconstructs a faithful Article material only for a validated candidate in the same workspace", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete],
      collectors: {
        "bc-bulle": async () => ({
          candidates: [collectedCandidate("hash-v1", "Antoine Majeux termine à la 2ème place.")],
          scannedCount: 1,
          recentCount: 1,
        }),
      },
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });
    const run = await service.run("bc-bulle", athlete.athleteId, identity("workspace-a"));
    const candidate = await service.review(
      run.candidates[0].id,
      "validated",
      run.candidates[0].version,
      identity("workspace-a"),
    );

    const prefill = await service.buildArticlePrefill(candidate.id, identity("workspace-a"));
    expect(prefill).toMatchObject({
      candidateId: candidate.id,
      athleteId: "antoine-majeux",
      verificationStatus: "unverified",
      materials: [expect.objectContaining({
        kind: "note",
        text: "Antoine Majeux termine à la 2ème place.",
        sourceDate: "2026-10-18",
      })],
    });
    expect(prefill.materials[0].provenance).toContain("Vérification factuelle : non vérifiée");
    expect(prefill.materials[0]).toMatchObject({
      sourceType: "external",
      verificationStatus: "unverified",
      statementType: "editorial_lead",
      sourceUrl: "https://bcbulle.ch/resultats-seen-turnier/",
    });

    await expect(service.buildArticlePrefill(candidate.id, identity("workspace-b")))
      .rejects.toMatchObject({ code: "not_found" });
  });

  it("builds Interview context by CRM athlete and workspace with the explicit match first", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates("workspace-a", [
      {
        ...collectedCandidate("older-match", "Score collectif : 72-68."),
        logicalKey: "older-match",
        title: "Match explicitement choisi",
        resultKind: "collective_result",
        eventDateFrom: "2026-10-10",
        eventDateTo: "2026-10-10",
      },
      {
        ...collectedCandidate("latest-match", "Actualité plus récente."),
        logicalKey: "latest-match",
        title: "Match le plus récent",
        eventDateFrom: "2026-10-24",
        eventDateTo: "2026-10-24",
      },
    ]);
    await repository.saveCandidates("workspace-b", [{
      ...collectedCandidate("other-workspace", "Ne doit jamais sortir."),
      logicalKey: "other-workspace",
      title: "Autre espace",
      eventDateFrom: "2026-10-25",
      eventDateTo: "2026-10-25",
    }]);
    const candidates = await repository.listCandidates("workspace-a");
    const explicit = candidates.find((candidate) => candidate.title === "Match explicitement choisi");
    const verifiedLatest = candidates.find((candidate) => candidate.title === "Match le plus récent");
    if (verifiedLatest) verifiedLatest.verificationStatus = "verified";

    const context = await service.buildInterviewContext(
      athlete.athleteId,
      explicit?.id,
      identity("workspace-a"),
    );

    expect(context.selectedCandidateId).toBe(explicit?.id);
    expect(context.candidates.map((candidate) => candidate.title)).toEqual([
      "Match explicitement choisi",
      "Match le plus récent",
    ]);
    expect(context.candidates[0]).toMatchObject({
      resultKind: "collective_result",
      provesIndividualParticipation: false,
      materials: [expect.objectContaining({
        verificationStatus: "unverified",
        statementType: "editorial_lead",
        sourceDate: "2026-10-10",
      })],
    });
    expect(context.candidates[1]).toMatchObject({
      provesIndividualParticipation: true,
      materials: [expect.objectContaining({
        verificationStatus: "verified",
        statementType: "fact",
      })],
    });
    expect(context.candidates.some((candidate) => candidate.title === "Autre espace")).toBe(false);
  });

  it("builds brief context with eligible news only, the explicit candidate first, and workspace isolation", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates("workspace-a", [
      {
        ...collectedCandidate("brief-pending", "Résultat en attente de revue."),
        logicalKey: "brief-pending",
        title: "Actualité en attente",
        eventDateFrom: "2026-11-01",
        eventDateTo: "2026-11-01",
      },
      {
        ...collectedCandidate("brief-validated", "Victoire fictive 21-15."),
        logicalKey: "brief-validated",
        title: "Actualité validée",
        eventDateFrom: "2026-10-20",
        eventDateTo: "2026-10-20",
      },
      {
        ...collectedCandidate("brief-exploited", "Récente actualité exploitée."),
        logicalKey: "brief-exploited",
        title: "Actualité exploitée",
        eventDateFrom: "2026-11-05",
        eventDateTo: "2026-11-05",
      },
    ]);
    await repository.saveCandidates("workspace-b", [{
      ...collectedCandidate("brief-other-workspace", "Ne doit jamais sortir."),
      logicalKey: "brief-other-workspace",
      title: "Autre espace",
      eventDateFrom: "2026-11-06",
      eventDateTo: "2026-11-06",
    }]);
    const candidates = await repository.listCandidates("workspace-a");
    const pending = candidates.find((candidate) => candidate.title === "Actualité en attente");
    const validated = candidates.find((candidate) => candidate.title === "Actualité validée");
    const exploited = candidates.find((candidate) => candidate.title === "Actualité exploitée");
    if (validated) validated.adminStatus = "validated";
    if (exploited) exploited.adminStatus = "exploited";

    const freeContext = await service.buildBriefContext(null, identity("workspace-a"));
    expect(freeContext.selectedCandidateId).toBeNull();
    expect(freeContext.candidates.map((candidate) => candidate.title)).toEqual([
      "Actualité exploitée",
      "Actualité validée",
    ]);

    const explicitContext = await service.buildBriefContext(
      validated?.id,
      identity("workspace-a"),
    );
    expect(explicitContext.selectedCandidateId).toBe(validated?.id);
    expect(explicitContext.candidates[0]?.title).toBe("Actualité validée");

    await expect(service.buildBriefContext(pending?.id, identity("workspace-a")))
      .rejects.toMatchObject({ code: "not_found" });
    await expect(service.buildBriefContext(validated?.id, identity("workspace-b")))
      .rejects.toMatchObject({ code: "not_found" });
  });

  it("exposes verified statistics only for verified individual participation", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates("workspace-a", [
      {
        ...collectedCandidate(
          "brief-individual",
          "Résultat individuel explicitement attribué dans le document importé. Statistiques individuelles confirmées : Points : 18 ; Rebonds : 7.",
        ),
        logicalKey: "brief-individual",
        title: "Performance individuelle vérifiée",
        resultKind: "individual_result",
        eventDateFrom: "2026-11-08",
        eventDateTo: "2026-11-08",
      },
      {
        ...collectedCandidate(
          "brief-collective",
          "Résultat collectif — participation individuelle non vérifiée. Propositions statistiques non attribuées : Points : 21.",
        ),
        logicalKey: "brief-collective",
        title: "Résultat collectif avec piste",
        resultKind: "collective_result",
        eventDateFrom: "2026-11-07",
        eventDateTo: "2026-11-07",
      },
    ]);
    const candidates = await repository.listCandidates("workspace-a");
    for (const candidate of candidates) {
      candidate.adminStatus = "validated";
      candidate.verificationStatus = "verified";
    }

    const context = await service.buildBriefContext(null, identity("workspace-a"));
    const individual = context.candidates.find((candidate) =>
      candidate.title === "Performance individuelle vérifiée");
    const collective = context.candidates.find((candidate) =>
      candidate.title === "Résultat collectif avec piste");

    expect(individual?.provesIndividualParticipation).toBe(true);
    expect(individual?.verifiedStatistics).toEqual([
      { label: "Points", value: "18" },
      { label: "Rebonds", value: "7" },
    ]);
    // Un résultat collectif ne prouve pas une participation individuelle :
    // la proposition de 21 points reste une piste sans statistique vérifiée.
    expect(collective?.provesIndividualParticipation).toBe(false);
    expect(collective?.verifiedStatistics).toEqual([]);
  });

  it("keeps long Sports Watch sources valid while notes and unverified statistics remain editorial leads", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates("workspace-a", [{
      ...collectedCandidate(
        "interview-long-source",
        "Source fictive : résultat collectif 82–74. Piste non vérifiée : PTS 21.",
      ),
      logicalKey: "interview-long-source",
      sourceName: "Swiss Basketball — source officielle fictive",
      articleUrl: `https://example.test/match/${"source-longue-".repeat(18)}`,
      title: "Sion fictif 82–74 Neuchâtel fictif",
      resultKind: "collective_result",
      eventDateFrom: "2026-11-13",
      eventDateTo: "2026-11-13",
    }]);
    const [candidate] = await repository.listCandidates("workspace-a");
    if (!candidate) throw new Error("Candidat Sports Watch fictif manquant.");

    const context = await service.buildInterviewContext(
      athlete.athleteId,
      candidate.id,
      identity("workspace-a"),
    );
    const material = context.candidates[0].materials[0];
    const request = validateContextCollectionRequest({
      subject: {
        id: athlete.athleteId,
        displayName: athlete.name,
        source: "crm",
        type: "person",
      },
      selectedConnectorIds: ["manual", "external_news"],
      manualContext: "Demander comment l’athlète envisage la suite.",
      manualEditorialMaterials: context.candidates[0].materials,
      contentType: "interview",
      interviewType: "after_match",
    });

    expect(material.provenance.length).toBeLessThanOrEqual(160);
    expect(material.sourceUrl).toBe(candidate.articleUrl);
    expect(material).toMatchObject({
      verificationStatus: "unverified",
      statementType: "editorial_lead",
    });
    expect(request.manualContext).toBe("Demander comment l’athlète envisage la suite.");
    expect(request.selectedConnectorIds).toContain("external_news");
  });

  it("prepares several faithful results without assigning multiple athletes to one person", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    const secondAthlete = {
      ...athlete,
      id: "second-athlete",
      name: "Deuxième Athlète",
    };
    await repository.saveCandidates("workspace-a", [
      {
        ...collectedCandidate(
          "simple",
          "Open — MS (simple) — Finale. Ordre officiel : Antoine Majeux puis Rival. Vainqueur explicite : Antoine Majeux. Scores dans l’ordre officiel : 21-18. Score du point de vue d’Antoine Majeux : 21-18.",
        ),
        logicalKey: "simple",
        title: "Open — MS",
      },
      {
        ...collectedCandidate(
          "double",
          "Open — MD (double) — Finale. Équipe 1 officielle : Antoine Majeux et Partenaire. Équipe 2 officielle : Rival A et Rival B. Équipe d’Antoine Majeux : Antoine Majeux et Partenaire. Partenaire d’Antoine Majeux : Partenaire. Adversaires : Rival A et Rival B. Équipe gagnante explicite : Antoine Majeux et Partenaire. Scores dans l’ordre officiel des équipes : 21-19. Scores du point de vue de l’équipe d’Antoine Majeux : 21-19.",
        ),
        logicalKey: "double",
        title: "Open — MD",
      },
      {
        ...collectedCandidate(
          "mixed",
          "Open — XD (mixte) — Finale. Équipe 1 officielle : Antoine Majeux et Partenaire. Équipe 2 officielle : Rival A et Rival B. Équipe d’Antoine Majeux : Antoine Majeux et Partenaire. Partenaire d’Antoine Majeux : Partenaire. Adversaires : Rival A et Rival B. Équipe gagnante explicite : Rival A et Rival B. Scores dans l’ordre officiel des équipes : 18-21. Scores du point de vue de l’équipe d’Antoine Majeux : 18-21.",
        ),
        logicalKey: "mixed",
        title: "Open — XD",
      },
      {
        ...collectedCandidate(
          "second-athlete",
          "Compétition : Meeting. Équipe : Club B. Statistiques explicitement présentes : 12 points.",
        ),
        athlete: secondAthlete,
        logicalKey: "second-athlete",
        title: "Meeting — Deuxième Athlète",
      },
    ]);
    const pending = await repository.listCandidates("workspace-a");
    const validated = [];
    for (const candidate of pending) {
      validated.push(await service.review(
        candidate.id,
        "validated",
        candidate.version,
        identity("workspace-a"),
      ));
    }

    const prefill = await service.buildArticlePrefillFromSelection(
      validated.map((candidate) => candidate.id),
      identity("workspace-a"),
    );

    expect(prefill.athleteId).toBeNull();
    expect(prefill.athleteIds).toEqual(expect.arrayContaining([
      "antoine-majeux",
      "second-athlete",
    ]));
    expect(prefill.materials.every((material) => material.text.length <= 680)).toBe(true);
    const transferredText = prefill.materials.map((material) => material.text).join(" ");
    expect(transferredText).toContain("Open — MS (simple)");
    expect(transferredText).toContain("Open — MD (double)");
    expect(transferredText).toContain("Open — XD (mixte)");
    expect(transferredText).toContain("Athlète : Antoine Majeux.");
    expect(transferredText).toContain("Athlète : Deuxième Athlète.");
    expect(transferredText).toContain("Équipe : Club B.");
    expect(transferredText).toContain("12 points");
    expect((await repository.listCandidates("workspace-a")).every((candidate) =>
      candidate.adminStatus === "validated")).toBe(true);
  });

  it("reports cross-source duplicates without merging their statistics", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates("workspace-a", [
      {
        ...collectedCandidate(
          "third-party",
          "Source : BeBasket. Match : Lions 80–70 Bears. Statistiques explicitement présentes : PTS 12.",
        ),
        logicalKey: "third-party",
        sourceName: "BeBasket — source tierce",
        articleUrl: "https://bebasket.example/match/42",
        title: "Lions 80–70 Bears — Antoine Majeux",
      },
      {
        ...collectedCandidate(
          "official",
          "Source : Swiss Basketball. Match : Lions 80–70 Bears. Statistiques individuelles explicitement présentes : PTS 14.",
        ),
        logicalKey: "official",
        sourceName: "Swiss Basketball — source officielle",
        articleUrl: "https://swissbasketball.example/game/9001",
        title: "Lions 80–70 Bears — Antoine Majeux",
      },
    ]);
    const pending = await repository.listCandidates("workspace-a");
    const validated = [];
    for (const candidate of pending) {
      validated.push(await service.review(
        candidate.id,
        "validated",
        candidate.version,
        identity("workspace-a"),
      ));
    }

    const prefill = await service.buildArticlePrefillFromSelection(
      validated.map((candidate) => candidate.id),
      identity("workspace-a"),
    );

    expect(prefill.potentialDuplicates).toHaveLength(1);
    expect(prefill.potentialDuplicates[0].candidates.map((candidate) =>
      candidate.sourceName)).toEqual(expect.arrayContaining([
      "BeBasket — source tierce",
      "Swiss Basketball — source officielle",
    ]));
    const transferredText = prefill.materials.map((material) => material.text).join(" ");
    expect(transferredText).toContain("PTS 12");
    expect(transferredText).toContain("PTS 14");
  });

  it("dismisses a validated result idempotently, preserves deduplication and restores it", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    const fixture = {
      ...collectedCandidate("dismissed", "Actualité validée mais non retenue."),
      logicalKey: "dismissed-result",
    };
    await repository.saveCandidates("workspace-a", [fixture]);
    const pending = (await repository.listCandidates("workspace-a"))[0];
    const validated = await service.review(
      pending.id,
      "validated",
      pending.version,
      identity("workspace-a"),
    );

    const dismissed = await service.review(
      validated.id,
      "dismissed",
      validated.version,
      identity("workspace-a"),
    );
    const repeated = await service.review(
      validated.id,
      "dismissed",
      validated.version,
      identity("workspace-a"),
    );

    expect(dismissed.adminStatus).toBe("dismissed");
    expect(repeated).toEqual(dismissed);
    expect(await repository.saveCandidates("workspace-a", [fixture])).toBe(0);
    await expect(service.review(
      dismissed.id,
      "exploited",
      dismissed.version,
      identity("workspace-a"),
    )).rejects.toThrow("Seul un résultat validé");
    await expect(service.review(
      dismissed.id,
      "validated",
      dismissed.version,
      identity("workspace-b"),
    )).rejects.toMatchObject({ code: "not_found" });

    const restored = await service.review(
      dismissed.id,
      "validated",
      dismissed.version,
      identity("workspace-a"),
    );
    expect(restored.adminStatus).toBe("validated");
  });

  it("keeps rejected and exploited results distinct from non-exploited results", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates("workspace-a", [
      { ...collectedCandidate("rejected", "Information à rejeter."), logicalKey: "rejected" },
      { ...collectedCandidate("exploited", "Information à exploiter."), logicalKey: "exploited" },
    ]);
    const pending = await repository.listCandidates("workspace-a");
    const rejected = await service.review(
      pending.find((candidate) => candidate.excerpt === "Information à rejeter.")!.id,
      "rejected",
      pending.find((candidate) => candidate.excerpt === "Information à rejeter.")!.version,
      identity("workspace-a"),
    );
    const validated = await service.review(
      pending.find((candidate) => candidate.excerpt === "Information à exploiter.")!.id,
      "validated",
      pending.find((candidate) => candidate.excerpt === "Information à exploiter.")!.version,
      identity("workspace-a"),
    );
    const exploited = await service.review(
      validated.id,
      "exploited",
      validated.version,
      identity("workspace-a"),
    );

    expect(rejected.adminStatus).toBe("rejected");
    expect(exploited.adminStatus).toBe("exploited");
    await expect(service.review(
      rejected.id,
      "dismissed",
      rejected.version,
      identity("workspace-a"),
    )).rejects.toThrow("Seule une actualité à exploiter");
    await expect(service.review(
      exploited.id,
      "dismissed",
      exploited.version,
      identity("workspace-a"),
    )).rejects.toThrow("Seule une actualité à exploiter");
  });

  it("rejects capacity overflow, another workspace, replaced and newly ineligible candidates", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates("workspace-a", [{
      ...collectedCandidate("eligible", "Résultat encore éligible."),
      logicalKey: "eligible",
    }, {
      ...collectedCandidate("replaced-v1", "Ancienne version."),
      logicalKey: "replaced",
    }]);
    await repository.saveCandidates("workspace-b", [{
      ...collectedCandidate("other-workspace", "Résultat isolé."),
      logicalKey: "other-workspace",
    }]);
    const initial = await repository.listCandidates("workspace-a");
    const eligible = await service.review(
      initial.find((candidate) => candidate.title === "Résultats : Seen-Turnier"
        && candidate.excerpt === "Résultat encore éligible.")!.id,
      "validated",
      initial.find((candidate) => candidate.excerpt === "Résultat encore éligible.")!.version,
      identity("workspace-a"),
    );
    const replaced = await service.review(
      initial.find((candidate) => candidate.excerpt === "Ancienne version.")!.id,
      "validated",
      initial.find((candidate) => candidate.excerpt === "Ancienne version.")!.version,
      identity("workspace-a"),
    );
    const other = (await repository.listCandidates("workspace-b"))[0];
    await repository.saveCandidates("workspace-a", [{
      ...collectedCandidate("replaced-v2", "Nouvelle version."),
      logicalKey: "replaced",
    }]);

    await expect(service.buildArticlePrefillFromSelection(
      [eligible.id, other.id],
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "conflict" });
    await expect(service.buildArticlePrefillFromSelection(
      [replaced.id],
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "conflict" });

    const exploited = await service.review(
      eligible.id,
      "exploited",
      eligible.version,
      identity("workspace-a"),
    );
    await expect(service.buildArticlePrefillFromSelection(
      [exploited.id],
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "conflict" });

    await repository.saveCandidates("workspace-a", [{
      ...collectedCandidate(
        "too-large",
        Array.from({ length: 13 }, (_, index) =>
          `${index}-${"information ".repeat(62)}`).join(" "),
      ),
      logicalKey: "too-large",
    }]);
    const oversized = (await repository.listCandidates("workspace-a"))
      .find((candidate) => candidate.excerpt.startsWith("0-information"))!;
    const validatedOversized = await service.review(
      oversized.id,
      "validated",
      oversized.version,
      identity("workspace-a"),
    );
    await expect(service.buildArticlePrefillFromSelection(
      [validatedOversized.id],
      identity("workspace-a"),
    )).rejects.toThrow(/limite de 12 matières Article|au-delà de la limite de 12/);
  });

  it("keeps distinct verified profiles isolated by athlete and workspace", async () => {
    const repository = createMemoryRepository();
    const secondAthlete = {
      ...athlete,
      key: "second-athlete",
      athleteId: "second-athlete",
      name: "Deuxième Athlète",
      club: "Autre Club",
    } as Athlete;
    const verifySwissProfile = vi.fn(async (selected: {
      id: string;
      name: string;
      sport: string;
      club: string;
    }) => swissVerification(
      selected.id === athlete.athleteId ? athlete : secondAthlete,
      selected.id === athlete.athleteId ? "206063" : "306064",
    ));
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete, secondAthlete],
      verifySwissProfile,
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });

    await service.confirmSwissBinding(
      athlete.athleteId,
      swissVerification(athlete, "206063").officialIdentity.profileUrl,
      "",
      0,
      identity("workspace-a"),
    );
    await service.confirmSwissBinding(
      secondAthlete.athleteId,
      swissVerification(secondAthlete, "306064").officialIdentity.profileUrl,
      "",
      0,
      identity("workspace-a"),
    );

    expect(await service.listSwissBindings(identity("workspace-a"))).toHaveLength(2);
    expect(await service.listSwissBindings(identity("workspace-b"))).toEqual([]);
    await expect(service.run(
      "swiss-badminton",
      athlete.athleteId,
      identity("workspace-b"),
    )).rejects.toThrow("Configurez et confirmez");
  });

  it("rejects a duplicate active official profile in the same workspace", async () => {
    const repository = createMemoryRepository();
    const secondAthlete = {
      ...athlete,
      key: "second-athlete",
      athleteId: "second-athlete",
      name: "Deuxième Athlète",
    } as Athlete;
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete, secondAthlete],
      verifySwissProfile: vi.fn(async (selected) => ({
        ...swissVerification(athlete, "206063"),
        athlete: selected,
        officialIdentity: {
          ...swissVerification(athlete, "206063").officialIdentity,
          name: selected.name,
        },
      })),
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });

    await service.confirmSwissBinding(
      athlete.athleteId,
      swissVerification().officialIdentity.profileUrl,
      "",
      0,
      identity("workspace-a"),
    );
    await expect(service.confirmSwissBinding(
      secondAthlete.athleteId,
      swissVerification().officialIdentity.profileUrl,
      "206063",
      0,
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "conflict" });
  });

  it("disables and re-verifies a binding without deleting historical candidates", async () => {
    const repository = createMemoryRepository();
    const verifySwissProfile = vi.fn(async () => swissVerification());
    const service = createSportsWatchService({
      repository,
      getAthletes: async () => [athlete],
      verifySwissProfile,
      collectors: {
        "swiss-badminton": async () => ({
          candidates: [{
            ...collectedCandidate("swiss-history", "Résultat Swiss historique."),
            sourceKey: "swiss-badminton",
          }],
          scannedCount: 1,
          recentCount: 1,
        }),
      },
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    });

    const active = await service.confirmSwissBinding(
      athlete.athleteId,
      swissVerification().officialIdentity.profileUrl,
      "",
      0,
      identity("workspace-a"),
    );
    await service.run("swiss-badminton", athlete.athleteId, identity("workspace-a"));
    const disabled = await service.disableSwissBinding(
      athlete.athleteId,
      active.version,
      identity("workspace-a"),
    );

    expect(disabled.active).toBe(false);
    expect(await service.list(identity("workspace-a"))).toEqual([
      expect.objectContaining({ excerpt: "Résultat Swiss historique." }),
    ]);
    await expect(service.run(
      "swiss-badminton",
      athlete.athleteId,
      identity("workspace-a"),
    )).rejects.toThrow("Configurez et confirmez");

    const reactivated = await service.confirmSwissBinding(
      athlete.athleteId,
      swissVerification().officialIdentity.profileUrl,
      "206063",
      disabled.version,
      identity("workspace-a"),
    );
    expect(reactivated.active).toBe(true);
    expect(verifySwissProfile).toHaveBeenCalledTimes(2);
  });

  it("paginates status groups independently with global totals and workspace isolation", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates(
      "workspace-a",
      Array.from({ length: 60 }, (_, index) => ({
        ...collectedCandidate(`content-${index}`, `Résultat ${index}.`),
        logicalKey: `logical-${index}`,
        contentHash: `content-${index}`,
        collectedAt: new Date(Date.UTC(2026, 9, 26, 10, index)).toISOString(),
      })),
    );
    await repository.saveCandidates("workspace-b", [{
      ...collectedCandidate("isolated", "Résultat isolé."),
      logicalKey: "isolated",
    }]);
    const initial = await repository.listCandidates("workspace-a");
    const validated = [];
    for (const candidate of initial.slice(0, 6)) {
      validated.push(await service.review(
        candidate.id,
        "validated",
        candidate.version,
        identity("workspace-a"),
      ));
    }

    const dashboard = await service.dashboard(identity("workspace-a"));
    expect(dashboard.totals).toEqual({
      pending: 54,
      validated: 6,
      exploited: 0,
      rejected: 0,
      dismissed: 0,
      superseded: 0,
      supersededPending: 0,
      supersededValidated: 0,
    });
    expect(dashboard.pages.pending.items).toHaveLength(20);
    expect(dashboard.pages.pending.hasMore).toBe(true);
    expect(dashboard.pages.validated.items.map((candidate) => candidate.id).sort())
      .toEqual(validated.map((candidate) => candidate.id).sort());

    const pendingIds = new Set(dashboard.pages.pending.items.map((candidate) => candidate.id));
    let cursor = dashboard.pages.pending.nextCursor;
    while (cursor) {
      const page = await service.listPage(
        "pending",
        cursor,
        20,
        identity("workspace-a"),
      );
      for (const candidate of page.items) {
        expect(pendingIds.has(candidate.id)).toBe(false);
        pendingIds.add(candidate.id);
      }
      cursor = page.nextCursor;
    }
    expect(pendingIds.size).toBe(54);

    const dismissed = await service.review(
      validated[0].id,
      "dismissed",
      validated[0].version,
      identity("workspace-a"),
    );
    const afterDismissal = await service.dashboard(identity("workspace-a"));
    expect(afterDismissal.totals.validated).toBe(5);
    expect(afterDismissal.totals.dismissed).toBe(1);
    expect(afterDismissal.pages.history.items).toEqual([
      expect.objectContaining({ id: dismissed.id, adminStatus: "dismissed" }),
    ]);
    await service.review(
      dismissed.id,
      "validated",
      dismissed.version,
      identity("workspace-a"),
    );
    expect((await service.dashboard(identity("workspace-a"))).totals).toMatchObject({
      validated: 6,
      dismissed: 0,
    });
    expect((await service.dashboard(identity("workspace-b"))).totals).toMatchObject({
      pending: 1,
      validated: 0,
    });

    await expect(service.listPage(
      "unknown",
      null,
      20,
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "validation" });
    await expect(service.listPage(
      "pending",
      "invalid",
      20,
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "validation" });
    await expect(service.listPage(
      "pending",
      Buffer.from(JSON.stringify({
        collectedAt: "2026-10-26T10:00:00.000Z",
        id: "00000000-0000-4000-8000-000000000001",
        extra: true,
      })).toString("base64url"),
      20,
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "validation" });
    await expect(service.listPage(
      "pending",
      Buffer.from(JSON.stringify({
        collectedAt: "2026-10-26T10:00:00Z",
        id: "00000000-0000-4000-8000-000000000001",
      })).toString("base64url"),
      20,
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "validation" });
    await expect(service.listPage(
      "pending",
      null,
      51,
      identity("workspace-a"),
    )).rejects.toMatchObject({ code: "validation" });
  });

  it("keeps superseded pending or validated versions in paginated history", async () => {
    const repository = createMemoryRepository();
    const service = createSportsWatchService({ repository });
    await repository.saveCandidates("workspace-a", [{
      ...collectedCandidate("version-1", "Ancienne version."),
      logicalKey: "shared-result",
    }]);
    const original = (await repository.listCandidates("workspace-a"))[0];
    await service.review(
      original.id,
      "validated",
      original.version,
      identity("workspace-a"),
    );
    await repository.saveCandidates("workspace-a", [{
      ...collectedCandidate("version-2", "Nouvelle version."),
      logicalKey: "shared-result",
    }]);

    const dashboard = await service.dashboard(identity("workspace-a"));
    expect(dashboard.totals).toMatchObject({
      pending: 1,
      validated: 1,
      superseded: 1,
      supersededPending: 0,
      supersededValidated: 1,
    });
    expect(dashboard.pages.pending.items).toEqual([
      expect.objectContaining({ excerpt: "Nouvelle version." }),
    ]);
    expect(dashboard.pages.validated.items).toEqual([]);
    expect(dashboard.pages.history.items).toEqual([
      expect.objectContaining({ id: original.id, adminStatus: "validated" }),
    ]);
    expect(dashboard.athleteTotals).toEqual([
      expect.objectContaining({ pending: 1, validated: 0 }),
    ]);
  });
});
