import { getCurrentUserAccessProfile } from "@/lib/clerk-access/service";
import type { SportsWatchCrmAthlete } from "@/lib/google-sheets";
import {
  localAdminFixtureAthletes,
  localIntroductionFixturesEnabled,
} from "@/lib/partner-athlete-introductions/local-fixtures";
import {
  SportsWatchAthleteDirectory,
  sportsWatchAthleteDirectoryErrorMessage,
} from "@/lib/sports-watch/athlete-directory";
import {
  BEBASKET_BASE_URL,
  BEBASKET_SOURCE_NAME,
  collectBeBasketCandidates,
  verifyBeBasketBinding,
} from "@/lib/sports-watch/bebasket-collector";
import {
  BC_BULLE_FEED_URL,
  BC_BULLE_SOURCE_NAME,
  SportsWatchSourceError,
  collectBcBulleCandidates,
  type CollectedSportsWatchCandidate,
  type SportsWatchAthleteSnapshot,
} from "@/lib/sports-watch/bcbulle-collector";
import {
  IWWF_BASE_URL,
  IWWF_WAKESURF_SOURCE_NAME,
  collectIwwfWakesurfCandidates,
  verifyIwwfProfile,
  type IwwfProfileConfig,
} from "@/lib/sports-watch/iwwf-wakesurf-collector";
import {
  KENPOKAN_FEED_URL,
  KENPOKAN_SOURCE_NAME,
  collectKenpokanCandidates,
} from "@/lib/sports-watch/kenpokan-collector";
import {
  SAFV_BASE_URL,
  SAFV_SOURCE_NAME,
  collectSafvCandidates,
  verifySafvTeam,
  type SafvTeamConfig,
} from "@/lib/sports-watch/safv-collector";
import {
  FOOTBALL_PUBLIC_SOURCE_KEY,
  FOOTSTATS_BASE_URL,
  FOOTSTATS_SOURCE_NAME,
  collectFootballPublicCandidates,
} from "@/lib/sports-watch/football-public-collector";
import { FootballPublicRepository } from "@/lib/sports-watch/football-public-repository";
import {
  SWISS_BADMINTON_BASE_URL,
  SWISS_BADMINTON_SOURCE_NAME,
  collectSwissBadmintonCandidates,
  verifySwissBadmintonProfile,
  type SwissBadmintonProfileConfig,
} from "@/lib/sports-watch/swiss-badminton-collector";
import { isSwissBadmintonAutomatedCollectionEnabled } from "@/lib/sports-watch/activation";
import {
  SWISS_BASKETBALL_BASE_URL,
  SWISS_BASKETBALL_DEFAULT_FEDERATION_ID,
  SWISS_BASKETBALL_SOURCE_NAME,
  collectSwissBasketballCandidates,
  verifySwissBasketballBinding,
} from "@/lib/sports-watch/swiss-basketball-collector";
import {
  PostgresSportsWatchRepository,
  type SportsWatchRepository,
} from "@/lib/sports-watch/repository";
import type {
  BeBasketBinding,
  BeBasketBindingVerification,
  BeBasketOfficialIdentity,
  FootballCollectionReport,
  FootballPublicBinding,
  IwwfBinding,
  IwwfIdentityVerification,
  SafvBinding,
  SafvTeamVerification,
  SportsWatchAdminStatus,
  SportsWatchArticlePrefill,
  SportsWatchCandidate,
  SportsWatchCandidateDashboard,
  SportsWatchCandidateGroup,
  SportsWatchCandidatePage,
  SportsWatchCollectionObservation,
  SportsWatchCollectionSourceKey,
  SportsWatchRunResult,
  SportsWatchInterviewContext,
  SportsWatchInterviewCandidate,
  SportsWatchBriefContext,
  SportsWatchVerifiedStatistic,
  SwissBasketballBinding,
  SwissBasketballBindingVerification,
  SwissBasketballOfficialIdentity,
  SwissBadmintonBinding,
  SwissBadmintonIdentityVerification,
  SportsWatchPotentialDuplicate,
} from "@/types/sports-watch";
import { MANUAL_EDITORIAL_PROVENANCE_LIMIT } from "@/types/context-intelligence";
import {
  MANUAL_EDITORIAL_MATERIAL_LIMIT,
  MANUAL_EDITORIAL_TEXT_LIMIT,
  type ManualEditorialMaterial,
} from "@/types/context-intelligence";
import { buildSportsWatchTournamentGroups } from "@/lib/sports-watch/presentation";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const splitEditorialText = (value: string): string[] => {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const word of words) {
    if (word.length > MANUAL_EDITORIAL_TEXT_LIMIT) {
      throw new SportsWatchError(
        "validation",
        "Le contenu transféré contient un élément indivisible trop long pour le formulaire Article.",
      );
    }
    const next = current ? `${current} ${word}` : word;
    if (next.length <= MANUAL_EDITORIAL_TEXT_LIMIT) {
      current = next;
    } else {
      chunks.push(current);
      current = word;
    }
  }
  if (current) chunks.push(current);
  if (chunks.length > MANUAL_EDITORIAL_MATERIAL_LIMIT) {
    throw new SportsWatchError(
      "validation",
      `Le contenu transféré dépasse la limite de ${MANUAL_EDITORIAL_MATERIAL_LIMIT} matières Article.`,
    );
  }
  return chunks;
};

type SportsWatchEditorialSegmentKind =
  | "context"
  | "score"
  | "quarters"
  | "presence"
  | "starter"
  | "participation"
  | "statistics"
  | "reserve";

const splitEditorialStatements = (value: string): string[] =>
  Array.from(value.trim().matchAll(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g), (match) => match[0].trim())
    .filter(Boolean);

const sportsWatchSegmentKind = (statement: string): SportsWatchEditorialSegmentKind => {
  const normalized = statement
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (
    /aucune valeur n['’]est deduite/.test(normalized)
    || /(?:donnee|statistique|information)s? (?:absente|indisponible)s?[^.]*ne (?:doit|peut) pas etre deduite/.test(normalized)
  ) {
    return "reserve";
  }
  if (
    /^(?:match|resultat|score(?: tel qu['’]affiche)?)\s*:/.test(normalized)
    && /\b\d{1,3}\s*[–—-]\s*\d{1,3}\b/.test(normalized)
  ) {
    return "score";
  }
  if (/quart-temps|\bq[1-4]\s*\d{1,3}\s*[–—-]\s*\d{1,3}\b/.test(normalized)) return "quarters";
  if (/presence nominative|identifiant joueur/.test(normalized)) return "presence";
  if (/titularisation\s*:/.test(normalized)) return "starter";
  if (/participation (?:individuelle )?(?:etablie|confirmee|explicite)/.test(normalized)) return "participation";
  if (/statistiques? individuelles?|\bpts?\s*\d{1,3}\b|\b\d{1,3}\s+points?\b/.test(normalized)) {
    return "statistics";
  }
  return "context";
};

const sportsWatchFactScope = (candidate: SportsWatchCandidate): string => {
  const officialMatchId = candidate.articleUrl.match(/[?&](?:gameId|game_id)=([^&#]+)/i)?.[1];
  return `sports-watch:${officialMatchId ? `match-${officialMatchId}` : `candidate-${candidate.id}`}`;
};

const sportsWatchFactKey = (
  candidate: SportsWatchCandidate,
  scope: string,
  kind: Exclude<SportsWatchEditorialSegmentKind, "reserve">,
): string => {
  if (kind === "score" || kind === "quarters") return `${scope}:${kind}`;
  if (kind === "context") return `${scope}:candidate-${candidate.id}:${kind}`;
  return `${scope}:athlete-${candidate.athleteId}:${kind}`;
};

export const buildSportsWatchArticleMaterials = (
  candidate: SportsWatchCandidate,
  provenance: string,
  sourceDate: string,
  text = candidate.excerpt,
): ManualEditorialMaterial[] => {
  const segments: Array<{ kind: SportsWatchEditorialSegmentKind; statements: string[] }> = [];
  for (const statement of splitEditorialStatements(text)) {
    const kind = sportsWatchSegmentKind(statement);
    const previous = segments.at(-1);
    if (previous?.kind === kind) {
      previous.statements.push(statement);
    } else {
      segments.push({ kind, statements: [statement] });
    }
  }

  const factScope = sportsWatchFactScope(candidate);
  const materials: ManualEditorialMaterial[] = [];
  const occurrenceByKind = new Map<SportsWatchEditorialSegmentKind, number>();
  for (const { kind, statements } of segments) {
    const occurrence = (occurrenceByKind.get(kind) ?? 0) + 1;
    occurrenceByKind.set(kind, occurrence);
    const chunks = splitEditorialText(statements.join(" "));
    for (const [partIndex, chunk] of chunks.entries()) {
      const isReserve = kind === "reserve";
      materials.push({
        id: `sports-watch-${candidate.id}-${materials.length + 1}`,
        kind: "note",
        text: chunk,
        provenance,
        sourceDate,
        sourceType: "external",
        verificationStatus: candidate.verificationStatus === "verified"
          ? "verified"
          : candidate.verificationStatus === "disputed"
            ? "rejected"
            : "unverified",
        statementType:
          candidate.verificationStatus === "verified" && !isReserve
            ? "fact"
            : "editorial_lead",
        category: isReserve
          ? "user_note"
          : candidate.resultKind === "news_excerpt"
            ? "recent_news"
            : candidate.resultKind === "participation"
              ? "event"
              : "result",
        sourceUrl: candidate.articleUrl,
        ...(!isReserve
          ? {
              factKey: [
                sportsWatchFactKey(
                  candidate,
                  factScope,
                  kind as Exclude<SportsWatchEditorialSegmentKind, "reserve">,
                ),
                occurrence > 1 ? `occurrence-${occurrence}` : "",
                chunks.length > 1 ? `part-${partIndex + 1}` : "",
              ].filter(Boolean).join(":"),
            }
          : {}),
      });
    }
  }
  if (materials.length > MANUAL_EDITORIAL_MATERIAL_LIMIT) {
    throw new SportsWatchError(
      "validation",
      `Le contenu transféré dépasse la limite de ${MANUAL_EDITORIAL_MATERIAL_LIMIT} matières Article.`,
    );
  }
  return materials;
};

const normalizeMatchEvidence = (value: string): string =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr")
    .replace(/[–—]/g, "-")
    .replace(/[^a-z0-9-]+/g, " ")
    .trim();

const explicitMatchEvidence = (candidate: SportsWatchCandidate): {
  score: string | null;
  tokens: Set<string>;
} | null => {
  const match = candidate.excerpt.match(/\bMatch\s*:\s*([^.]*)\./i)?.[1];
  const participants = candidate.excerpt.match(
    /\bParticipants dans l’ordre du document\s*:\s*([^.]*)\./i,
  )?.[1];
  const importedScore = candidate.excerpt.match(/\bScore tel qu’affiché\s*:\s*([^.]*)\./i)?.[1];
  const evidence = match ?? (participants && importedScore
    ? `${participants} ${importedScore}`
    : null);
  if (!evidence) return null;
  const normalized = normalizeMatchEvidence(evidence);
  const score = normalized.match(/\b\d+\s*-\s*\d+\b/)?.[0].replace(/\s+/g, "") ?? null;
  if (!score) return null;
  const athleteTokens = new Set(normalizeMatchEvidence(candidate.athleteName).split(" "));
  const ignored = new Set(["match", "contre", "versus", "avec", "dans", "ordre", "document"]);
  const tokens = new Set(
    normalized
      .replace(/\b\d+\s*-\s*\d+\b/g, " ")
      .split(/\s+/)
      .filter((token) => token.length >= 3 && !athleteTokens.has(token) && !ignored.has(token)),
  );
  return { score, tokens };
};

const potentialDuplicateReason = (
  left: SportsWatchCandidate,
  right: SportsWatchCandidate,
): string | null => {
  if (left.athleteId !== right.athleteId || left.sourceName === right.sourceName) return null;
  const leftUrl = left.articleUrl.trim().replace(/\/+$/, "").toLocaleLowerCase("fr");
  const rightUrl = right.articleUrl.trim().replace(/\/+$/, "").toLocaleLowerCase("fr");
  if (leftUrl && leftUrl === rightUrl) {
    return "Même URL de résultat fournie par plusieurs sources.";
  }
  if (!left.eventDateFrom || left.eventDateFrom !== right.eventDateFrom) return null;
  const leftEvidence = explicitMatchEvidence(left);
  const rightEvidence = explicitMatchEvidence(right);
  if (!leftEvidence || !rightEvidence || leftEvidence.score !== rightEvidence.score) return null;
  const sharedTokens = [...leftEvidence.tokens].filter((token) => rightEvidence.tokens.has(token));
  return sharedTokens.length >= 2
    ? "Même athlète, même date, même score explicite et participants ou équipes concordants."
    : null;
};

const findPotentialDuplicates = (
  candidates: SportsWatchCandidate[],
): SportsWatchPotentialDuplicate[] => {
  const duplicates: SportsWatchPotentialDuplicate[] = [];
  for (let leftIndex = 0; leftIndex < candidates.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < candidates.length; rightIndex += 1) {
      const left = candidates[leftIndex];
      const right = candidates[rightIndex];
      const reason = potentialDuplicateReason(left, right);
      if (!reason) continue;
      const pair = [left, right].sort((a, b) => a.id.localeCompare(b.id));
      duplicates.push({
        id: pair.map((candidate) => candidate.id).join(":"),
        reason,
        candidates: pair.map((candidate) => ({
          id: candidate.id,
          athleteName: candidate.athleteName,
          sourceName: candidate.sourceName,
          articleUrl: candidate.articleUrl,
          title: candidate.title,
          eventDateFrom: candidate.eventDateFrom,
        })),
      });
    }
  }
  return duplicates;
};

export const buildCandidateProvenance = (candidate: SportsWatchCandidate): string => {
  const verificationLabel = candidate.verificationStatus === "verified"
    ? "vérifiée"
    : candidate.verificationStatus === "disputed"
      ? "contestée"
      : "non vérifiée";
  const eventLabel = `${dateLabel(candidate.eventDateFrom)}${
    candidate.eventDateTo && candidate.eventDateTo !== candidate.eventDateFrom
      ? ` au ${dateLabel(candidate.eventDateTo)}`
      : ""
  }`;
  const suffix = ` · Événement : ${eventLabel} · Vérification factuelle : ${verificationLabel}`;
  const availableSourceLength = Math.max(
    1,
    MANUAL_EDITORIAL_PROVENANCE_LIMIT - suffix.length,
  );
  const sourceName = candidate.sourceName.length > availableSourceLength
    ? `${candidate.sourceName.slice(0, Math.max(1, availableSourceLength - 1)).trimEnd()}…`
    : candidate.sourceName;
  return `${sourceName}${suffix}`;
};

const articleResultKindLabel: Record<SportsWatchCandidate["resultKind"], string> = {
  collective_result: "résultat collectif, sans participation individuelle déduite",
  individual_result: "participation individuelle établie",
  news_excerpt: "extrait éditorial attribué, sans performance individuelle déduite",
  participation: "présence ou participation selon les éléments explicites de la source",
};

const toInterviewCandidateView = (
  candidate: SportsWatchCandidate,
): SportsWatchInterviewCandidate => {
  const sourceDate = candidate.eventDateFrom
    ?? candidate.publicationDate?.slice(0, 10)
    ?? candidate.collectedAt.slice(0, 10);
  const text = [
    `Athlète associé : ${candidate.athleteName}.`,
    `Statut factuel : ${articleResultKindLabel[candidate.resultKind]}.`,
    `Actualité : ${candidate.title}.`,
    candidate.excerpt,
  ].join(" ");
  return {
    id: candidate.id,
    athleteId: candidate.athleteId,
    athleteName: candidate.athleteName,
    sourceName: candidate.sourceName,
    articleUrl: candidate.articleUrl,
    title: candidate.title,
    excerpt: candidate.excerpt,
    resultKind: candidate.resultKind,
    publicationDate: candidate.publicationDate,
    eventDateFrom: candidate.eventDateFrom,
    eventDateTo: candidate.eventDateTo,
    collectedAt: candidate.collectedAt,
    verificationStatus: candidate.verificationStatus,
    adminStatus: candidate.adminStatus,
    provesIndividualParticipation:
      candidate.verificationStatus === "verified"
      && (candidate.resultKind === "individual_result"
        || candidate.resultKind === "participation"),
    materials: buildSportsWatchArticleMaterials(
      candidate,
      buildCandidateProvenance(candidate),
      sourceDate,
      text,
    ),
  };
};

const readTournamentId = (articleUrl: string): string | null => {
  try {
    return new URL(articleUrl).searchParams.get("id");
  } catch {
    return null;
  }
};

const toInterviewTournamentViews = (candidates: SportsWatchCandidate[]) =>
  buildSportsWatchTournamentGroups(candidates)
    .filter((group) =>
      group.sourceName === "Swiss Badminton / Tournamentsoftware"
      && group.disciplines.length > 0)
    .map((group) => {
      const disciplines = group.disciplines.map((discipline) => ({
        discipline: discipline.discipline,
        matches: discipline.matches
          .filter((match) => match.countedInSummary)
          .map((match) => ({
            candidateId: match.candidate.id,
            title: match.candidate.title,
            discipline: match.discipline,
            tableau: match.eventCode,
            round: match.round,
            partner: match.partner,
            opponents: match.opponents,
            outcome: match.outcome,
            outcomeLabel: match.outcomeLabel,
            athleteScore: match.athleteScore,
            eventDate: match.candidate.eventDateFrom,
            sourceName: match.candidate.sourceName,
            sourceUrl: match.candidate.articleUrl,
            verificationStatus: match.candidate.verificationStatus,
            materials: toInterviewCandidateView(match.candidate).materials,
          })),
      }));
      const allCandidateIds = disciplines.flatMap((discipline) =>
        discipline.matches.map((match) => match.candidateId));
      const firstMatch = disciplines.flatMap((discipline) => discipline.matches)[0];
      const coveragePartial = group.unstructuredCount > 0;
      return {
        id: group.key,
        tournamentId: firstMatch ? readTournamentId(firstMatch.sourceUrl) : null,
        title: group.competitionName,
        sourceName: group.sourceName,
        sourceUrl: group.sourceUrl,
        eventDateFrom: group.eventDateFrom,
        eventDateTo: group.eventDateTo,
        coveragePartial,
        coverageNote: coveragePartial
          ? `${group.unstructuredCount} résultat${group.unstructuredCount > 1 ? "s" : ""} de cette édition n’a pas pu être structuré par discipline.`
          : null,
        allCandidateIds,
        disciplines,
      };
    });

// Seules les statistiques d’une participation individuelle vérifiée fondent l’angle « Performance individuelle ».
export const extractVerifiedBriefStatistics = (
  candidate: SportsWatchCandidate,
): SportsWatchVerifiedStatistic[] => {
  if (candidate.verificationStatus !== "verified") return [];
  if (
    candidate.resultKind !== "individual_result"
    && candidate.resultKind !== "participation"
  ) {
    return [];
  }
  const statistics: SportsWatchVerifiedStatistic[] = [];
  const seen = new Set<string>();
  const push = (label: string, value: string | number | null | undefined, unit?: string | null) => {
    if (value === null || value === undefined) return;
    const text = `${String(value).trim()}${unit ? ` ${unit.trim()}` : ""}`.trim();
    if (!text || !label.trim()) return;
    const key = `${label.trim().toLocaleLowerCase("fr")}|${text.toLocaleLowerCase("fr")}`;
    if (seen.has(key)) return;
    seen.add(key);
    statistics.push({ label: label.trim(), value: text });
  };
  const manual = candidate.manualEntry;
  if (manual) {
    for (const statistic of manual.statistics) {
      push(statistic.label, statistic.value, statistic.unit);
    }
    if (manual.basketball) {
      push("Points", manual.basketball.points);
      push("Rebonds", manual.basketball.rebounds);
      push("Passes décisives", manual.basketball.assists);
      push("Interceptions", manual.basketball.steals);
      push("Contres", manual.basketball.blocks);
      push("Minutes jouées", manual.basketball.minutes);
    }
    if (manual.football) {
      push("Buts", manual.football.goals);
      push("Passes décisives", manual.football.assists);
      push("Minutes jouées", manual.football.minutes);
    }
  }
  const confirmed = candidate.excerpt.match(
    /Statistiques individuelles confirmées\s*:\s*([^.]*)\./i,
  )?.[1];
  if (confirmed) {
    for (const fragment of confirmed.split(";")) {
      const separatorIndex = fragment.indexOf(":");
      if (separatorIndex === -1) continue;
      push(fragment.slice(0, separatorIndex), fragment.slice(separatorIndex + 1).trim());
    }
  }
  return statistics;
};

const sourceDefinitions: Record<SportsWatchCollectionSourceKey, {
  name: string;
  url: string;
  noRecentMessage: string;
}> = {
  "bc-bulle": {
    name: BC_BULLE_SOURCE_NAME,
    url: BC_BULLE_FEED_URL,
    noRecentMessage: "Aucune publication BC Bulle des 30 derniers jours. Aucune archive n’a été remontée.",
  },
  "football-public": {
    name: FOOTSTATS_SOURCE_NAME,
    url: FOOTSTATS_BASE_URL,
    noRecentMessage: "Aucun résultat collectif Footstats terminé dans les 30 derniers jours.",
  },

  "swiss-badminton": {
    name: SWISS_BADMINTON_SOURCE_NAME,
    url: SWISS_BADMINTON_BASE_URL,
    noRecentMessage: "Aucun résultat Swiss Badminton daté des 30 derniers jours. Aucun résultat ancien n’a été remonté.",
  },
  "iwwf-wakesurf": {
    name: IWWF_WAKESURF_SOURCE_NAME,
    url: IWWF_BASE_URL,
    noRecentMessage: "Aucun résultat IWWF daté des 30 derniers jours. Aucun résultat ancien n’a été remonté.",
  },
  kenpokan: {
    name: KENPOKAN_SOURCE_NAME,
    url: KENPOKAN_FEED_URL,
    noRecentMessage: "Aucune publication Kenpokan Dojo des 30 derniers jours. Aucune archive n’a été remontée.",
  },
  safv: {
    name: SAFV_SOURCE_NAME,
    url: SAFV_BASE_URL,
    noRecentMessage: "Aucun résultat collectif SAFV terminé dans les 30 derniers jours. Aucun match futur ou ancien n’a été remonté.",
  },
  bebasket: {
    name: BEBASKET_SOURCE_NAME,
    url: BEBASKET_BASE_URL,
    noRecentMessage: "Aucun match BeBasket daté des 30 derniers jours n’a été découvert depuis ce calendrier.",
  },
  "swiss-basketball": {
    name: SWISS_BASKETBALL_SOURCE_NAME,
    url: SWISS_BASKETBALL_BASE_URL,
    noRecentMessage: "Aucun match Swiss Basketball terminé dans les 30 derniers jours pour les rattachements actifs.",
  },
};

export type SportsWatchAdminIdentity = {
  workspaceId: string;
  clerkUserId: string;
};

export class SportsWatchError extends Error {
  constructor(
    public readonly code: "forbidden" | "validation" | "not_found" | "conflict" | "source",
    message: string,
  ) {
    super(message);
    this.name = "SportsWatchError";
  }
}

const normalize = (value: unknown): string => String(value ?? "").trim();

const requireUuid = (value: unknown): string => {
  const id = normalize(value);
  if (!UUID_PATTERN.test(id)) throw new SportsWatchError("validation", "Le candidat de veille est invalide.");
  return id;
};

const SPORTS_WATCH_DEFAULT_PAGE_LIMIT = 20;
const SPORTS_WATCH_MAX_PAGE_LIMIT = 50;

const requireCandidateGroup = (value: unknown): SportsWatchCandidateGroup => {
  const group = normalize(value);
  if (group !== "pending" && group !== "validated" && group !== "history") {
    throw new SportsWatchError("validation", "Le groupe d’actualités demandé est invalide.");
  }
  return group;
};

const requireCandidatePageLimit = (value: unknown): number => {
  if (value === undefined || value === null || value === "") {
    return SPORTS_WATCH_DEFAULT_PAGE_LIMIT;
  }
  const normalized = normalize(value);
  if (!/^\d+$/.test(normalized)) {
    throw new SportsWatchError("validation", "La limite de pagination est invalide.");
  }
  const limit = Number(normalized);
  if (!Number.isInteger(limit) || limit < 1 || limit > SPORTS_WATCH_MAX_PAGE_LIMIT) {
    throw new SportsWatchError(
      "validation",
      `La limite doit être comprise entre 1 et ${SPORTS_WATCH_MAX_PAGE_LIMIT}.`,
    );
  }
  return limit;
};

const requireCandidateCursor = (
  value: unknown,
): { collectedAt: string; id: string } | null => {
  const cursor = normalize(value);
  if (!cursor) return null;
  if (cursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw new SportsWatchError("validation", "Le curseur de pagination est invalide.");
  }
  try {
    const decodedText = Buffer.from(cursor, "base64url").toString("utf8");
    if (Buffer.from(decodedText).toString("base64url") !== cursor) {
      throw new Error("non-canonical cursor");
    }
    const decoded = JSON.parse(decodedText) as {
      collectedAt?: unknown;
      id?: unknown;
    };
    if (
      typeof decoded !== "object"
      || decoded === null
      || Object.keys(decoded).sort().join(",") !== "collectedAt,id"
    ) {
      throw new Error("invalid cursor shape");
    }
    const collectedAt = normalize(decoded.collectedAt);
    const id = normalize(decoded.id);
    const timestamp = new Date(collectedAt);
    if (
      !UUID_PATTERN.test(id)
      || !collectedAt
      || Number.isNaN(timestamp.getTime())
      || collectedAt !== timestamp.toISOString()
    ) {
      throw new Error("invalid cursor");
    }
    return { collectedAt: timestamp.toISOString(), id };
  } catch {
    throw new SportsWatchError("validation", "Le curseur de pagination est invalide.");
  }
};

const requireSourceKey = (value: unknown): SportsWatchCollectionSourceKey => {
  const sourceKey = normalize(value);
  if (
    sourceKey !== "bc-bulle"
    && sourceKey !== "swiss-badminton"
    && sourceKey !== "iwwf-wakesurf"
    && sourceKey !== "kenpokan"
    && sourceKey !== "safv"
    && sourceKey !== "bebasket"
    && sourceKey !== "swiss-basketball"
    && sourceKey !== FOOTBALL_PUBLIC_SOURCE_KEY
  ) {
    throw new SportsWatchError("validation", "Sélectionnez une source de veille valide.");
  }
  return sourceKey;
};

export const requireSportsWatchAdmin = async (request: Request): Promise<SportsWatchAdminIdentity> => {
  const profile = await getCurrentUserAccessProfile(request);
  const access = profile?.userAccess;
  const identity = {
    workspaceId: normalize(access?.workspaceId),
    clerkUserId: normalize(profile?.clerkUser.id),
  };
  if (!identity.workspaceId || !identity.clerkUserId || access?.role !== "admin" || access.status !== "active") {
    throw new SportsWatchError("forbidden", "Un accès Admin actif est requis.");
  }
  return identity;
};

const resolveSelectedAthlete = (
  athleteIdValue: unknown,
  athletes: readonly SportsWatchCrmAthlete[],
): SportsWatchAthleteSnapshot => {
  const requestedId = normalize(athleteIdValue);
  if (!requestedId) throw new SportsWatchError("validation", "Sélectionnez un athlète CRM.");
  const athlete = athletes.find((item) =>
    normalize(item.key) === requestedId || normalize(item.athleteId) === requestedId);
  if (!athlete) throw new SportsWatchError("not_found", "L’athlète CRM sélectionné est introuvable.");
  const id = normalize(athlete.athleteId) || normalize(athlete.key);
  if (!id || !normalize(athlete.name)) {
    throw new SportsWatchError("validation", "La fiche Athlète ne possède pas d’identité exploitable.");
  }
  return {
    id,
    name: normalize(athlete.name),
    sport: normalize(athlete.sport),
    club: normalize(athlete.club),
  };
};

type SportsWatchCollector = (
  athlete: SportsWatchAthleteSnapshot,
  options: {
    lookbackDays: number;
    dependencies: { now: () => Date };
    swissProfile?: SwissBadmintonProfileConfig;
    iwwfProfile?: IwwfProfileConfig;
    safvTeam?: SafvTeamConfig;
    beBasketIdentity?: BeBasketOfficialIdentity;
    swissBasketballIdentity?: SwissBasketballOfficialIdentity;
    footballBinding?: FootballPublicBinding;
  },
) => Promise<{
  candidates: CollectedSportsWatchCandidate[];
  scannedCount: number;
  recentCount: number;
  observations?: SportsWatchCollectionObservation[];
  footballReport?: FootballCollectionReport;
}>;

type SportsWatchServiceDependencies = {
  repository: SportsWatchRepository;
  getAthletes: (identity: SportsWatchAdminIdentity) => Promise<SportsWatchCrmAthlete[]>;
  collectors: Record<SportsWatchCollectionSourceKey, SportsWatchCollector>;
  verifySwissProfile: typeof verifySwissBadmintonProfile;
  verifyIwwfProfile: typeof verifyIwwfProfile;
  verifySafvTeam: typeof verifySafvTeam;
  verifyBeBasketBinding: typeof verifyBeBasketBinding;
  verifySwissBasketballBinding: typeof verifySwissBasketballBinding;
  now: () => Date;
};

const defaultDependencies: SportsWatchServiceDependencies = {
  repository: PostgresSportsWatchRepository,
  getAthletes: (identity) => localIntroductionFixturesEnabled()
    ? Promise.resolve(localAdminFixtureAthletes())
    : SportsWatchAthleteDirectory.resolve({
        ...identity,
        accessRole: "admin",
        accessStatus: "active",
      }),
  collectors: {
    "bc-bulle": collectBcBulleCandidates,
    "swiss-badminton": (athlete, options) =>
      collectSwissBadmintonCandidates(athlete, {
        lookbackDays: options.lookbackDays,
        dependencies: options.dependencies,
        profile: options.swissProfile,
      }),
    "iwwf-wakesurf": (athlete, options) =>
      collectIwwfWakesurfCandidates(athlete, {
        lookbackDays: options.lookbackDays,
        dependencies: options.dependencies,
        profile: options.iwwfProfile,
      }),
    kenpokan: collectKenpokanCandidates,
    safv: (athlete, options) =>
      collectSafvCandidates(athlete, {
        lookbackDays: options.lookbackDays,
        dependencies: options.dependencies,
        team: options.safvTeam,
      }),
    bebasket: (athlete, options) =>
      collectBeBasketCandidates(athlete, {
        lookbackDays: options.lookbackDays,
        dependencies: options.dependencies,
        identity: options.beBasketIdentity,
      }),
    "swiss-basketball": (athlete, options) =>
      collectSwissBasketballCandidates(athlete, {
        lookbackDays: options.lookbackDays,
        dependencies: options.dependencies,
        identity: options.swissBasketballIdentity,
      }),
    "football-public": (athlete, options) => {
      if (!options.footballBinding) {
        throw new SportsWatchSourceError("Le rattachement football vérifié est absent.");
      }
      return collectFootballPublicCandidates(athlete, {
        lookbackDays: options.lookbackDays,
        dependencies: options.dependencies,
        binding: options.footballBinding,
      }).then((result) => ({
        candidates: result.candidates,
        scannedCount: result.scannedCount,
        recentCount: result.recentCount,
        footballReport: result.report,
      }));
    },
  },
  verifySwissProfile: verifySwissBadmintonProfile,
  verifyIwwfProfile,
  verifySafvTeam,
  verifyBeBasketBinding,
  verifySwissBasketballBinding,
  now: () => new Date(),
};

const runMessage = (
  sourceKey: SportsWatchCollectionSourceKey,
  recentCount: number,
  createdCount: number,
  candidateCount: number,
  observations: SportsWatchCollectionObservation[] = [],
): string => {
  const partialFailures = observations
    .filter((observation) => observation.status === "binding_error")
    .map((observation) => observation.warning ?? observation.matchUrl);
  if (sourceKey === "swiss-badminton" && partialFailures.length > 0) {
    return [
      `Couverture partielle : ${partialFailures.length} rencontre${partialFailures.length === 1 ? "" : "s"} inexploitable${partialFailures.length === 1 ? "" : "s"} écartée${partialFailures.length === 1 ? "" : "s"}.`,
      ...partialFailures,
      recentCount === 0
        ? "Des rencontres ont été détectées, mais aucune rencontre récente n’est exploitable."
        : `${recentCount} match${recentCount === 1 ? "" : "es"} récent${recentCount === 1 ? "" : "s"} exploitable${recentCount === 1 ? "" : "s"} examiné${recentCount === 1 ? "" : "s"}.`,
      createdCount === 0
        ? "Aucun nouveau candidat."
        : `${createdCount} nouveau${createdCount === 1 ? "" : "x"} candidat${createdCount === 1 ? "" : "s"} soumis à la revue Admin.`,
    ].join(" ");
  }
  if (recentCount === 0 && sourceKey !== "swiss-basketball") {
    return sourceDefinitions[sourceKey].noRecentMessage;
  }
  if (sourceKey === "bebasket" && observations.length > 0) {
    const count = (status: SportsWatchCollectionObservation["status"]) =>
      observations.filter((observation) => observation.status === status).length;
    const ambiguousWarnings = observations
      .filter((observation) => observation.status === "team_ambiguous")
      .map((observation) => observation.warning ?? `Feuille ambiguë : ${observation.matchUrl}`);
    return [
      `${observations.length} match${observations.length === 1 ? "" : "es"} récent${observations.length === 1 ? "" : "s"} examiné${observations.length === 1 ? "" : "s"}.`,
      `Feuille absente : ${count("sheet_absent")}.`,
      `Joueuse absente : ${count("player_absent")}.`,
      `Joueuse listée sans participation établie : ${count("player_listed_without_participation")}.`,
      `Participation explicite : ${count("participation_explicit")}.`,
      `Feuille ambiguë écartée : ${count("team_ambiguous")}.`,
      ...ambiguousWarnings,
      createdCount === 0
        ? "Aucun nouveau candidat : les participations étaient absentes ou déjà collectées sans modification."
        : `${createdCount} nouveau${createdCount === 1 ? "" : "x"} candidat${createdCount === 1 ? "" : "s"} soumis à la revue Admin.`,
    ].join(" ");
  }
  if (sourceKey === "swiss-basketball") {
    const participationCount = observations.filter((observation) =>
      observation.status === "participation_explicit").length;
    const listedCount = observations.filter((observation) =>
      observation.status === "player_listed_without_participation").length;
    const absentCount = observations.filter((observation) =>
      observation.status === "player_absent").length;
    return [
      `${recentCount} match${recentCount === 1 ? "" : "es"} terminé${recentCount === 1 ? "" : "s"} examiné${recentCount === 1 ? "" : "s"}.`,
      `Participation établie : ${participationCount}.`,
      `Présence sans participation établie : ${listedCount}.`,
      `Joueuse absente de la feuille : ${absentCount}.`,
      partialFailures.length > 0
        ? `Couverture partielle : ${partialFailures.length} rattachement${partialFailures.length === 1 ? "" : "s"} en échec. ${partialFailures.join(" ")}`
        : "Tous les rattachements actifs ont été lus.",
      createdCount === 0
        ? "Aucun nouveau candidat."
        : `${createdCount} nouveau${createdCount === 1 ? "" : "x"} candidat${createdCount === 1 ? "" : "s"} soumis à la revue Admin.`,
    ].join(" ");
  }
  if (candidateCount === 0) {
    return "Aucune publication récente ne peut être attribuée à cet athlète avec les éléments disponibles.";
  }
  if (createdCount === 0) {
    return "Les publications attribuables avaient déjà été collectées sans modification.";
  }
  return `${createdCount} nouveau${createdCount === 1 ? "" : "x"} candidat${createdCount === 1 ? "" : "s"} ajouté${createdCount === 1 ? "" : "s"}.`;
};

const dateLabel = (value: string | null): string => value?.slice(0, 10) ?? "inconnue";

const isPostgresUniqueViolation = (error: unknown): boolean =>
  typeof error === "object"
  && error !== null
  && "code" in error
  && (error as { code?: unknown }).code === "23505";

export const createSportsWatchService = (
  overrides: Partial<Omit<SportsWatchServiceDependencies, "collectors">> & {
    collectors?: Partial<SportsWatchServiceDependencies["collectors"]>;
  } = {},
) => {
  const dependencies: SportsWatchServiceDependencies = {
    ...defaultDependencies,
    ...overrides,
    collectors: {
      ...defaultDependencies.collectors,
      ...overrides.collectors,
    },
  };
  const resolveAuthoritativeAthlete = async (
    athleteId: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SportsWatchAthleteSnapshot> => {
    try {
      return resolveSelectedAthlete(athleteId, await dependencies.getAthletes(identity));
    } catch (error) {
      if (error instanceof SportsWatchError) throw error;
      console.error("[sports_watch] Impossible de résoudre le registre CRM des athlètes.", {
        workspaceId: identity.workspaceId,
        clerkUserId: identity.clerkUserId,
        error,
      });
      throw new SportsWatchError("source", sportsWatchAthleteDirectoryErrorMessage(error));
    }
  };
  const verifySwissBinding = async (
    athleteId: unknown,
    profileUrl: unknown,
    playerId: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SwissBadmintonIdentityVerification> => {
    if (
      process.env.NODE_ENV !== "test"
      && !isSwissBadmintonAutomatedCollectionEnabled()
    ) {
      throw new SportsWatchError(
        "validation",
        "La vérification automatisée Swiss Badminton est désactivée. Les routes officielles identifiées par l’audit interdisent la collecte automatisée ; utilisez l’import manuel structuré.",
      );
    }
    const athlete = await resolveAuthoritativeAthlete(athleteId, identity);
    const url = normalize(profileUrl);
    if (!url) throw new SportsWatchError("validation", "Saisissez l’URL du profil officiel.");
    try {
      return await dependencies.verifySwissProfile(athlete, {
        profileUrl: url,
        playerId: normalize(playerId) || undefined,
        dependencies: { now: dependencies.now },
      });
    } catch (error) {
      if (error instanceof SportsWatchError) throw error;
      throw new SportsWatchError(
        "source",
        error instanceof Error ? error.message : "La vérification du profil officiel a échoué.",
      );
    }
  };
  const verifyIwwfBinding = async (
    athleteId: unknown,
    profileUrl: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<IwwfIdentityVerification> => {
    const athlete = await resolveAuthoritativeAthlete(athleteId, identity);
    const url = normalize(profileUrl);
    if (!url) throw new SportsWatchError("validation", "Saisissez l’URL du profil IWWF officiel.");
    try {
      return await dependencies.verifyIwwfProfile(athlete, {
        profileUrl: url,
        dependencies: { now: dependencies.now },
      });
    } catch (error) {
      if (error instanceof SportsWatchError) throw error;
      throw new SportsWatchError(
        "source",
        error instanceof Error ? error.message : "La vérification du profil IWWF a échoué.",
      );
    }
  };
  const verifySafvBinding = async (
    athleteId: unknown,
    scheduleUrl: unknown,
    teamName: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SafvTeamVerification> => {
    const athlete = await resolveAuthoritativeAthlete(athleteId, identity);
    const url = normalize(scheduleUrl);
    const officialTeamName = normalize(teamName);
    if (!url) throw new SportsWatchError("validation", "Saisissez l’URL du calendrier SAFV.");
    if (!officialTeamName) throw new SportsWatchError("validation", "Saisissez le nom officiel de l’équipe.");
    try {
      return await dependencies.verifySafvTeam(athlete, {
        scheduleUrl: url,
        teamName: officialTeamName,
        dependencies: { now: dependencies.now },
      });
    } catch (error) {
      if (error instanceof SportsWatchError) throw error;
      throw new SportsWatchError(
        "source",
        error instanceof Error ? error.message : "La vérification de l’équipe SAFV a échoué.",
      );
    }
  };
  const verifyConfiguredBeBasketBinding = async (
    athleteId: unknown,
    calendarUrl: unknown,
    teamName: unknown,
    playerName: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<BeBasketBindingVerification> => {
    const athlete = await resolveAuthoritativeAthlete(athleteId, identity);
    const url = normalize(calendarUrl);
    const team = normalize(teamName);
    const player = normalize(playerName);
    if (!url) throw new SportsWatchError("validation", "Saisissez l’URL du calendrier BeBasket.");
    if (!team) throw new SportsWatchError("validation", "Saisissez le nom de l’équipe BeBasket.");
    if (!player) throw new SportsWatchError("validation", "Saisissez le nom complet de la joueuse.");
    try {
      return await dependencies.verifyBeBasketBinding(athlete, {
        calendarUrl: url,
        teamName: team,
        playerName: player,
        dependencies: { now: dependencies.now },
      });
    } catch (error) {
      if (error instanceof SportsWatchError) throw error;
      throw new SportsWatchError(
        "source",
        error instanceof Error ? error.message : "La vérification du rattachement BeBasket a échoué.",
      );
    }
  };
  const verifyConfiguredSwissBasketballBinding = async (
    athleteId: unknown,
    seasonId: unknown,
    leagueId: unknown,
    teamId: unknown,
    officialPlayerId: unknown,
    officialPlayerName: unknown,
    identity: SportsWatchAdminIdentity,
    federationId: unknown = SWISS_BASKETBALL_DEFAULT_FEDERATION_ID,
  ): Promise<SwissBasketballBindingVerification> => {
    const athlete = await resolveAuthoritativeAthlete(athleteId, identity);
    const federation = normalize(federationId) || SWISS_BASKETBALL_DEFAULT_FEDERATION_ID;
    const season = normalize(seasonId);
    const league = normalize(leagueId);
    const team = normalize(teamId);
    const playerId = normalize(officialPlayerId);
    const playerName = normalize(officialPlayerName);
    if (!season || !league || !team || !playerId || !playerName) {
      throw new SportsWatchError(
        "validation",
        "Saisissez les identifiants officiels de saison, ligue, équipe et joueur, ainsi que le nom officiel.",
      );
    }
    try {
      return await dependencies.verifySwissBasketballBinding(athlete, {
        federationId: federation,
        seasonId: season,
        leagueId: league,
        teamId: team,
        officialPlayerId: playerId,
        officialPlayerName: playerName,
        dependencies: { now: dependencies.now },
      });
    } catch (error) {
      if (error instanceof SportsWatchError) throw error;
      throw new SportsWatchError(
        "source",
        error instanceof Error ? error.message : "La vérification Swiss Basketball a échoué.",
      );
    }
  };
  return {
  async dashboard(
    identity: SportsWatchAdminIdentity,
    limitValue?: unknown,
  ): Promise<SportsWatchCandidateDashboard> {
    const limit = requireCandidatePageLimit(limitValue);
    const [pending, validated, history, totals, athleteTotals] = await Promise.all([
      dependencies.repository.listCandidatePage(identity.workspaceId, {
        group: "pending",
        cursor: null,
        limit,
      }),
      dependencies.repository.listCandidatePage(identity.workspaceId, {
        group: "validated",
        cursor: null,
        limit,
      }),
      dependencies.repository.listCandidatePage(identity.workspaceId, {
        group: "history",
        cursor: null,
        limit,
      }),
      dependencies.repository.countCandidates(identity.workspaceId),
      dependencies.repository.countCandidatesByAthlete(identity.workspaceId),
    ]);
    return {
      pages: { pending, validated, history },
      totals,
      athleteTotals,
    };
  },

  async listPage(
    groupValue: unknown,
    cursorValue: unknown,
    limitValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SportsWatchCandidatePage> {
    const group = requireCandidateGroup(groupValue);
    const cursor = requireCandidateCursor(cursorValue);
    const limit = requireCandidatePageLimit(limitValue);
    return dependencies.repository.listCandidatePage(identity.workspaceId, {
      group,
      cursor,
      limit,
    });
  },

  async list(identity: SportsWatchAdminIdentity): Promise<SportsWatchCandidate[]> {
    return dependencies.repository.listCandidates(identity.workspaceId);
  },

  async listSwissBindings(identity: SportsWatchAdminIdentity): Promise<SwissBadmintonBinding[]> {
    return dependencies.repository.listSwissBindings(identity.workspaceId);
  },

  async listIwwfBindings(identity: SportsWatchAdminIdentity): Promise<IwwfBinding[]> {
    return dependencies.repository.listIwwfBindings(identity.workspaceId);
  },

  async listSafvBindings(identity: SportsWatchAdminIdentity): Promise<SafvBinding[]> {
    return dependencies.repository.listSafvBindings(identity.workspaceId);
  },

  async listBeBasketBindings(identity: SportsWatchAdminIdentity): Promise<BeBasketBinding[]> {
    return dependencies.repository.listBeBasketBindings(identity.workspaceId);
  },

  async listSwissBasketballBindings(
    identity: SportsWatchAdminIdentity,
  ): Promise<SwissBasketballBinding[]> {
    return dependencies.repository.listSwissBasketballBindings(identity.workspaceId);
  },

  verifySwissBinding,
  verifyIwwfBinding,
  verifySafvBinding,
  verifyBeBasketBinding: verifyConfiguredBeBasketBinding,
  verifySwissBasketballBinding: verifyConfiguredSwissBasketballBinding,

  async confirmSwissBinding(
    athleteId: unknown,
    profileUrl: unknown,
    playerId: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SwissBadmintonBinding> {
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const verification = await verifySwissBinding(
      athleteId,
      profileUrl,
      playerId,
      identity,
    );
    try {
      const binding = await dependencies.repository.saveSwissBinding({
        workspaceId: identity.workspaceId,
        verification,
        expectedVersion,
        clerkUserId: identity.clerkUserId,
        confirmedAt: dependencies.now().toISOString(),
      });
      if (!binding) {
        throw new SportsWatchError(
          "conflict",
          "Le rattachement a été modifié. Rechargez sa configuration avant de confirmer.",
        );
      }
      return binding;
    } catch (error) {
      if (error instanceof SportsWatchError) throw error;
      if (isPostgresUniqueViolation(error)) {
        throw new SportsWatchError(
          "conflict",
          "Ce profil ou cet identifiant joueur est déjà rattaché à un autre athlète actif de cet espace.",
        );
      }
      throw error;
    }
  },

  async disableSwissBinding(
    athleteId: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SwissBadmintonBinding> {
    const selectedAthleteId = normalize(athleteId);
    if (!selectedAthleteId) {
      throw new SportsWatchError("validation", "Le rattachement Swiss Badminton est invalide.");
    }
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const binding = await dependencies.repository.disableSwissBinding({
      workspaceId: identity.workspaceId,
      athleteId: selectedAthleteId,
      expectedVersion,
      clerkUserId: identity.clerkUserId,
    });
    if (!binding) {
      throw new SportsWatchError(
        "conflict",
        "Le rattachement a été modifié, désactivé ou n’est pas accessible dans cet espace.",
      );
    }
    return binding;
  },

  async confirmIwwfBinding(
    athleteId: unknown,
    profileUrl: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<IwwfBinding> {
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const verification = await verifyIwwfBinding(athleteId, profileUrl, identity);
    try {
      const binding = await dependencies.repository.saveIwwfBinding({
        workspaceId: identity.workspaceId,
        verification,
        expectedVersion,
        clerkUserId: identity.clerkUserId,
        confirmedAt: dependencies.now().toISOString(),
      });
      if (!binding) {
        throw new SportsWatchError(
          "conflict",
          "Le rattachement a été modifié. Rechargez sa configuration avant de confirmer.",
        );
      }
      return binding;
    } catch (error) {
      if (error instanceof SportsWatchError) throw error;
      if (isPostgresUniqueViolation(error)) {
        throw new SportsWatchError(
          "conflict",
          "Ce profil ou cet identifiant IWWF est déjà rattaché à un autre athlète actif de cet espace.",
        );
      }
      throw error;
    }
  },

  async disableIwwfBinding(
    athleteId: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<IwwfBinding> {
    const selectedAthleteId = normalize(athleteId);
    if (!selectedAthleteId) {
      throw new SportsWatchError("validation", "Le rattachement IWWF est invalide.");
    }
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const binding = await dependencies.repository.disableIwwfBinding({
      workspaceId: identity.workspaceId,
      athleteId: selectedAthleteId,
      expectedVersion,
      clerkUserId: identity.clerkUserId,
    });
    if (!binding) {
      throw new SportsWatchError(
        "conflict",
        "Le rattachement a été modifié, désactivé ou n’est pas accessible dans cet espace.",
      );
    }
    return binding;
  },

  async confirmSafvBinding(
    athleteId: unknown,
    scheduleUrl: unknown,
    teamName: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SafvBinding> {
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const verification = await verifySafvBinding(
      athleteId,
      scheduleUrl,
      teamName,
      identity,
    );
    const binding = await dependencies.repository.saveSafvBinding({
      workspaceId: identity.workspaceId,
      verification,
      expectedVersion,
      clerkUserId: identity.clerkUserId,
      confirmedAt: dependencies.now().toISOString(),
    });
    if (!binding) {
      throw new SportsWatchError(
        "conflict",
        "Le rattachement a été modifié. Rechargez sa configuration avant de confirmer.",
      );
    }
    return binding;
  },

  async disableSafvBinding(
    athleteId: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SafvBinding> {
    const selectedAthleteId = normalize(athleteId);
    if (!selectedAthleteId) {
      throw new SportsWatchError("validation", "Le rattachement SAFV est invalide.");
    }
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const binding = await dependencies.repository.disableSafvBinding({
      workspaceId: identity.workspaceId,
      athleteId: selectedAthleteId,
      expectedVersion,
      clerkUserId: identity.clerkUserId,
    });
    if (!binding) {
      throw new SportsWatchError(
        "conflict",
        "Le rattachement a été modifié, désactivé ou n’est pas accessible dans cet espace.",
      );
    }
    return binding;
  },

  async confirmBeBasketBinding(
    athleteId: unknown,
    calendarUrl: unknown,
    teamName: unknown,
    playerName: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<BeBasketBinding> {
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const verification = await verifyConfiguredBeBasketBinding(
      athleteId,
      calendarUrl,
      teamName,
      playerName,
      identity,
    );
    const binding = await dependencies.repository.saveBeBasketBinding({
      workspaceId: identity.workspaceId,
      verification,
      expectedVersion,
      clerkUserId: identity.clerkUserId,
      confirmedAt: dependencies.now().toISOString(),
    });
    if (!binding) {
      throw new SportsWatchError(
        "conflict",
        "Le rattachement a été modifié. Rechargez sa configuration avant de confirmer.",
      );
    }
    return binding;
  },

  async disableBeBasketBinding(
    athleteId: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<BeBasketBinding> {
    const selectedAthleteId = normalize(athleteId);
    if (!selectedAthleteId) {
      throw new SportsWatchError("validation", "Le rattachement BeBasket est invalide.");
    }
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const binding = await dependencies.repository.disableBeBasketBinding({
      workspaceId: identity.workspaceId,
      athleteId: selectedAthleteId,
      expectedVersion,
      clerkUserId: identity.clerkUserId,
    });
    if (!binding) {
      throw new SportsWatchError(
        "conflict",
        "Le rattachement a été modifié, désactivé ou n’est pas accessible dans cet espace.",
      );
    }
    return binding;
  },

  async confirmSwissBasketballBinding(
    athleteId: unknown,
    seasonId: unknown,
    leagueId: unknown,
    teamId: unknown,
    officialPlayerId: unknown,
    officialPlayerName: unknown,
    identityMatchConfirmed: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
    federationId: unknown = SWISS_BASKETBALL_DEFAULT_FEDERATION_ID,
  ): Promise<SwissBasketballBinding> {
    if (identityMatchConfirmed !== true) {
      throw new SportsWatchError(
        "validation",
        "Confirmez explicitement que l’identité CRM et l’identité officielle désignent la même personne.",
      );
    }
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const verification = await verifyConfiguredSwissBasketballBinding(
      athleteId,
      seasonId,
      leagueId,
      teamId,
      officialPlayerId,
      officialPlayerName,
      identity,
      federationId,
    );
    const confirmedVerification: SwissBasketballBindingVerification = {
      ...verification,
      evidence: [
        ...verification.evidence,
        `Correspondance explicitement confirmée par l’Admin : identité CRM ${verification.athlete.name} ↔ identité officielle ${verification.officialIdentity.playerName}, joueur ${verification.officialIdentity.playerId}.`,
      ],
    };
    const binding = await dependencies.repository.saveSwissBasketballBinding({
      workspaceId: identity.workspaceId,
      verification: confirmedVerification,
      expectedVersion,
      clerkUserId: identity.clerkUserId,
      confirmedAt: dependencies.now().toISOString(),
    });
    if (!binding) {
      throw new SportsWatchError(
        "conflict",
        "Le rattachement a été modifié. Rechargez sa configuration avant de confirmer.",
      );
    }
    return binding;
  },

  async disableSwissBasketballBinding(
    bindingIdValue: unknown,
    expectedVersionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SwissBasketballBinding> {
    const bindingId = requireUuid(bindingIdValue);
    const expectedVersion = Number(expectedVersionValue);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new SportsWatchError("validation", "La version du rattachement est invalide.");
    }
    const binding = await dependencies.repository.disableSwissBasketballBinding({
      workspaceId: identity.workspaceId,
      bindingId,
      expectedVersion,
      clerkUserId: identity.clerkUserId,
    });
    if (!binding) {
      throw new SportsWatchError(
        "conflict",
        "Le rattachement a été modifié, désactivé ou n’est pas accessible dans cet espace.",
      );
    }
    return binding;
  },

  async run(
    sourceKeyValue: unknown,
    athleteId: unknown,
    identity: SportsWatchAdminIdentity,
    options: {
      preparedAthlete?: SportsWatchAthleteSnapshot;
      refreshBatchId?: string;
    } = {},
  ): Promise<SportsWatchRunResult> {
    const sourceKey = requireSourceKey(sourceKeyValue);
    if (
      sourceKey === "swiss-badminton"
      && process.env.NODE_ENV !== "test"
      && !isSwissBadmintonAutomatedCollectionEnabled()
    ) {
      throw new SportsWatchError(
        "validation",
        "La collecte automatisée Swiss Badminton est désactivée. Sont suspendus : lancement Admin, actualisation quotidienne Sports Watch et actualisation automatique du Player Passport. L’import manuel structuré reste disponible.",
      );
    }
    const source = sourceDefinitions[sourceKey];
    const athlete = options.preparedAthlete
      ?? await resolveAuthoritativeAthlete(athleteId, identity);
    if (normalize(athleteId) !== athlete.id) {
      throw new SportsWatchError("validation", "L’athlète préparé ne correspond pas à la tâche.");
    }
    const swissBinding = sourceKey === "swiss-badminton"
      ? await dependencies.repository.getActiveSwissBinding(identity.workspaceId, athlete.id)
      : null;
    const iwwfBinding = sourceKey === "iwwf-wakesurf"
      ? await dependencies.repository.getActiveIwwfBinding(identity.workspaceId, athlete.id)
      : null;
    const safvBinding = sourceKey === "safv"
      ? await dependencies.repository.getActiveSafvBinding(identity.workspaceId, athlete.id)
      : null;
    const beBasketBinding = sourceKey === "bebasket"
      ? await dependencies.repository.getActiveBeBasketBinding(identity.workspaceId, athlete.id)
      : null;
    const swissBasketballBindings = sourceKey === "swiss-basketball"
      ? await dependencies.repository.getActiveSwissBasketballBindings(
        identity.workspaceId,
        athlete.id,
      )
      : [];
    const footballBinding = sourceKey === FOOTBALL_PUBLIC_SOURCE_KEY
      ? await FootballPublicRepository.getVerifiedBinding(identity.workspaceId, athlete.id)
      : null;
    if (sourceKey === "swiss-badminton" && !swissBinding) {
      throw new SportsWatchError(
        "validation",
        "Configurez et confirmez le profil Swiss Badminton de cet athlète avant de lancer la veille.",
      );
    }
    if (sourceKey === "iwwf-wakesurf" && !iwwfBinding) {
      throw new SportsWatchError(
        "validation",
        "Configurez et confirmez le profil IWWF de cet athlète avant de lancer la veille.",
      );
    }
    if (sourceKey === "safv" && !safvBinding) {
      throw new SportsWatchError(
        "validation",
        "Configurez et confirmez l’équipe SAFV de cet athlète avant de lancer la veille.",
      );
    }
    if (sourceKey === "bebasket" && !beBasketBinding) {
      throw new SportsWatchError(
        "validation",
        "Configurez et confirmez l’équipe et la joueuse BeBasket avant de lancer la veille.",
      );
    }
    if (sourceKey === "swiss-basketball" && swissBasketballBindings.length === 0) {
      throw new SportsWatchError(
        "validation",
        "Configurez et confirmez au moins une équipe Swiss Basketball avant de lancer la veille.",
      );
    }
    if (sourceKey === FOOTBALL_PUBLIC_SOURCE_KEY && !footballBinding) {
      throw new SportsWatchError(
        "validation",
        "Configurez et confirmez le rattachement Footstats de Matheus avant de lancer le pilote.",
      );
    }
    if (swissBasketballBindings.length > 8) {
      throw new SportsWatchError(
        "validation",
        "La collecte Swiss Basketball est limitée à 8 rattachements actifs par athlète.",
      );
    }
    const now = dependencies.now().toISOString();
    const runId = await dependencies.repository.startRun({
      workspaceId: identity.workspaceId,
      sourceKey,
      athleteId: athlete.id,
      athleteName: athlete.name,
      clerkUserId: identity.clerkUserId,
      now,
      refreshBatchId: options.refreshBatchId,
    });
    if (!runId) {
      throw new SportsWatchError("conflict", `Une collecte ${source.name} est déjà en cours pour cet espace.`);
    }

    try {
      const collection: Awaited<ReturnType<SportsWatchCollector>> =
        sourceKey === "swiss-basketball"
        ? await (async () => {
            const candidates: CollectedSportsWatchCandidate[] = [];
            const observations: SportsWatchCollectionObservation[] = [];
            let scannedCount = 0;
            let recentCount = 0;
            let successfulBindings = 0;
            for (const binding of swissBasketballBindings) {
              try {
                const result = await dependencies.collectors["swiss-basketball"](athlete, {
                  lookbackDays: 30,
                  dependencies: { now: dependencies.now },
                  swissBasketballIdentity: binding.officialIdentity,
                });
                successfulBindings += 1;
                scannedCount += result.scannedCount;
                recentCount += result.recentCount;
                candidates.push(...result.candidates);
                observations.push(...(result.observations ?? []));
              } catch (error) {
                observations.push({
                  matchUrl: binding.officialIdentity.scheduleUrl,
                  title: `${binding.officialIdentity.teamName} · ${binding.officialIdentity.leagueName}`,
                  eventDate: dependencies.now().toISOString().slice(0, 10),
                  status: "binding_error",
                  warning: `${binding.officialIdentity.teamName} · ${binding.officialIdentity.leagueName} : ${error instanceof Error ? error.message : "collecte indisponible"}.`,
                });
              }
            }
            if (successfulBindings === 0) {
              throw new SportsWatchError(
                "source",
                observations.map((observation) => observation.warning).filter(Boolean).join(" "),
              );
            }
            const uniqueCandidates = [...new Map(candidates.map((candidate) => [
              `${candidate.logicalKey}|${candidate.contentHash}`,
              candidate,
            ])).values()];
            return {
              candidates: uniqueCandidates,
              observations,
              scannedCount,
              recentCount,
            };
          })()
        : await dependencies.collectors[sourceKey](athlete, {
            lookbackDays: 30,
            dependencies: { now: dependencies.now },
            swissProfile: swissBinding?.officialIdentity,
            iwwfProfile: iwwfBinding?.officialIdentity,
            safvTeam: safvBinding?.officialTeam,
            beBasketIdentity: beBasketBinding?.officialIdentity,
            footballBinding: footballBinding ?? undefined,
          });
      const correctedCount = footballBinding
        ? 0
        : await dependencies.repository.countCandidateCorrections?.(
            identity.workspaceId,
            collection.candidates,
          ) ?? 0;
      const createdCount = footballBinding
        ? await FootballPublicRepository.saveCollectedCandidates(
            identity.workspaceId,
            collection.candidates,
          )
        : await dependencies.repository.saveCandidates(
            identity.workspaceId,
            collection.candidates,
          );
      const message = collection.footballReport
        ? [
            collection.footballReport.partialCoverage
              ? "Couverture partielle."
              : "Couverture complète des sources configurées.",
            `${collection.footballReport.matchesExamined} match(s) examiné(s).`,
            `${collection.footballReport.lineupsFound} feuille(s) trouvée(s).`,
            `${collection.footballReport.namedPresenceFound} présence(s) nominative(s).`,
            createdCount === 0
              ? "Aucun nouveau candidat."
              : `${createdCount} nouveau(x) candidat(s) soumis à la revue Admin.`,
          ].join(" ")
        : runMessage(
            sourceKey,
            collection.recentCount,
            createdCount,
            collection.candidates.length,
            collection.observations,
          );
      await dependencies.repository.completeRun({
        workspaceId: identity.workspaceId,
        runId,
        scannedCount: collection.scannedCount,
        recentCount: collection.recentCount,
        createdCount,
        message,
      });
      return {
        sourceName: source.name,
        sourceUrl: swissBinding?.officialIdentity.profileUrl
          ?? iwwfBinding?.officialIdentity.profileUrl
          ?? safvBinding?.officialTeam.scheduleUrl
          ?? beBasketBinding?.officialIdentity.calendarUrl
          ?? swissBasketballBindings[0]?.officialIdentity.scheduleUrl
          ?? (footballBinding
            ? `${FOOTSTATS_BASE_URL}de/teams/${footballBinding.footstatsTeamId}/matches/`
            : null)
          ?? source.url,
        message,
        scannedCount: collection.scannedCount,
        recentCount: collection.recentCount,
        createdCount,
        correctedCount,
        observations: collection.observations,
        footballReport: collection.footballReport,
        candidates: await dependencies.repository.listCandidates(identity.workspaceId),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : `La collecte ${source.name} a échoué.`;
      await dependencies.repository.failRun({ workspaceId: identity.workspaceId, runId, message });
      if (error instanceof SportsWatchError) throw error;
      throw new SportsWatchError("source", message);
    }
  },

  async review(
    candidateIdValue: unknown,
    statusValue: unknown,
    versionValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SportsWatchCandidate> {
    const candidateId = requireUuid(candidateIdValue);
    const status = normalize(statusValue) as SportsWatchAdminStatus;
    const version = Number(versionValue);
    if (
      !["validated", "exploited", "rejected", "dismissed"].includes(status)
      || !Number.isInteger(version)
      || version < 1
    ) {
      throw new SportsWatchError("validation", "Décision ou version invalide.");
    }
    const current = await dependencies.repository.getCandidate(
      identity.workspaceId,
      candidateId,
    );
    if (!current) {
      throw new SportsWatchError(
        "not_found",
        "Candidat introuvable dans cet espace.",
      );
    }
    if (current.adminStatus === status) return current;
    if (status === "validated") {
      if (current.attributionStatus === "ambiguous") {
        throw new SportsWatchError(
          "validation",
          "L’attribution de ce candidat est ambiguë. La validation éditoriale est bloquée.",
        );
      }
    }
    if (status === "exploited" && current.adminStatus !== "validated") {
      throw new SportsWatchError(
        "validation",
        "Seul un résultat validé éditorialement peut être marqué comme exploité.",
      );
    }
    if (status === "dismissed" && current.adminStatus !== "validated") {
      throw new SportsWatchError(
        "validation",
        "Seule une actualité à exploiter peut être classée comme non exploitée.",
      );
    }
    if (
      status === "validated"
      && !["pending", "rejected", "exploited", "dismissed"].includes(current.adminStatus)
    ) {
      throw new SportsWatchError("validation", "Cette transition éditoriale n’est pas autorisée.");
    }
    const candidate = await dependencies.repository.reviewCandidate({
      workspaceId: identity.workspaceId,
      candidateId,
      status: status as Exclude<SportsWatchAdminStatus, "pending">,
      expectedAdminStatus: current.adminStatus,
      expectedVersion: version,
      clerkUserId: identity.clerkUserId,
    });
    if (!candidate) {
      const repeated = await dependencies.repository.getCandidate(
        identity.workspaceId,
        candidateId,
      );
      if (repeated?.adminStatus === status) return repeated;
      throw new SportsWatchError("conflict", "Le candidat a été modifié ou n’est pas accessible dans cet espace.");
    }
    return candidate;
  },

  async buildArticlePrefill(
    candidateIdValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SportsWatchArticlePrefill> {
    const candidateId = requireUuid(candidateIdValue);
    const candidate = await dependencies.repository.getValidatedCandidate(
      identity.workspaceId,
      candidateId,
    );
    if (!candidate) {
      throw new SportsWatchError("not_found", "Candidat validé introuvable dans cet espace.");
    }
    const sourceDate = candidate.eventDateFrom
      ?? candidate.publicationDate?.slice(0, 10)
      ?? candidate.collectedAt.slice(0, 10);
    return {
      candidateId: candidate.id,
      candidateIds: [candidate.id],
      athleteId: candidate.athleteId,
      athleteIds: [candidate.athleteId],
      verificationStatus: candidate.verificationStatus,
      materials: buildSportsWatchArticleMaterials(
        candidate,
        buildCandidateProvenance(candidate),
        sourceDate,
      ),
      potentialDuplicates: [],
    };
  },

  async buildInterviewContext(
    athleteIdValue: unknown,
    preferredCandidateIdValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SportsWatchInterviewContext> {
    const athleteId = normalize(athleteIdValue);
    if (!athleteId) {
      throw new SportsWatchError("validation", "Le profil CRM est obligatoire pour rechercher un match.");
    }
    const preferredCandidateId = normalize(preferredCandidateIdValue);
    if (preferredCandidateId) requireUuid(preferredCandidateId);

    const candidates = await dependencies.repository.getInterviewCandidates(
      identity.workspaceId,
      athleteId,
      preferredCandidateId || undefined,
    );
    if (
      preferredCandidateId
      && candidates[0]?.id !== preferredCandidateId
    ) {
      throw new SportsWatchError(
        "not_found",
        "Le match choisi n’est pas accessible pour ce profil CRM dans cet espace.",
      );
    }

    const tournaments = toInterviewTournamentViews(candidates);
    const selectedTournament = tournaments.find((tournament) =>
      preferredCandidateId && tournament.allCandidateIds.includes(preferredCandidateId))
      ?? tournaments[0]
      ?? null;
    return {
      athleteId,
      selectedCandidateId: candidates[0]?.id ?? null,
      selectedCandidateIds: candidates[0]?.id ? [candidates[0].id] : [],
      candidates: candidates.slice(0, 8).map(toInterviewCandidateView),
      selectedTournamentId: selectedTournament?.id ?? null,
      tournaments,
    };
  },

  async buildBriefContext(
    preferredCandidateIdValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SportsWatchBriefContext> {
    const preferredCandidateId = normalize(preferredCandidateIdValue);
    if (preferredCandidateId) requireUuid(preferredCandidateId);

    const candidates = await dependencies.repository.getBriefCandidates(
      identity.workspaceId,
      preferredCandidateId || undefined,
    );
    if (
      preferredCandidateId
      && candidates[0]?.id !== preferredCandidateId
    ) {
      throw new SportsWatchError(
        "not_found",
        "L’actualité choisie n’est plus éligible à une brève dans cet espace.",
      );
    }

    return {
      // Seul un candidat explicite est présélectionné : depuis le Studio, le choix reste à la rédaction.
      selectedCandidateId: preferredCandidateId || null,
      candidates: candidates.map((candidate) => ({
        ...toInterviewCandidateView(candidate),
        verifiedStatistics: extractVerifiedBriefStatistics(candidate),
      })),
    };
  },

  async buildArticlePrefillFromSelection(
    candidateIdsValue: unknown,
    identity: SportsWatchAdminIdentity,
  ): Promise<SportsWatchArticlePrefill> {
    if (!Array.isArray(candidateIdsValue) || candidateIdsValue.length === 0) {
      throw new SportsWatchError("validation", "Sélectionnez au moins un résultat validé.");
    }
    if (candidateIdsValue.length > MANUAL_EDITORIAL_MATERIAL_LIMIT) {
      throw new SportsWatchError(
        "validation",
        `La sélection dépasse la capacité maximale de ${MANUAL_EDITORIAL_MATERIAL_LIMIT} matières Article.`,
      );
    }
    const candidateIds = candidateIdsValue.map(requireUuid);
    if (new Set(candidateIds).size !== candidateIds.length) {
      throw new SportsWatchError("validation", "La sélection contient un résultat en double.");
    }
    const candidates = await dependencies.repository.getArticleCandidates(
      identity.workspaceId,
      candidateIds,
    );
    if (
      candidates.length !== candidateIds.length
      || candidates.some((candidate, index) => candidate.id !== candidateIds[index])
    ) {
      throw new SportsWatchError(
        "conflict",
        "Un résultat appartient à un autre espace, a été remplacé ou n’est plus éligible. Actualisez la veille et réduisez la sélection.",
      );
    }
    const multipleCandidates = candidates.length > 1;
    const materials = candidates.flatMap((candidate) => {
      const sourceDate = candidate.eventDateFrom
        ?? candidate.publicationDate?.slice(0, 10)
        ?? candidate.collectedAt.slice(0, 10);
      const text = multipleCandidates
        ? [
            `Athlète : ${candidate.athleteName}.`,
            `Statut factuel : ${articleResultKindLabel[candidate.resultKind]}.`,
            `Résultat : ${candidate.title}.`,
            candidate.excerpt,
          ].join(" ")
        : candidate.excerpt;
      return buildSportsWatchArticleMaterials(
        candidate,
        buildCandidateProvenance(candidate),
        sourceDate,
        text,
      );
    });
    if (materials.length > MANUAL_EDITORIAL_MATERIAL_LIMIT) {
      throw new SportsWatchError(
        "validation",
        `La sélection exige ${materials.length} matières, au-delà de la limite de ${MANUAL_EDITORIAL_MATERIAL_LIMIT}. Réduisez la sélection avant le transfert.`,
      );
    }
    const athleteIds = [...new Set(candidates.map((candidate) => candidate.athleteId))];
    const verificationStatus = candidates.some((candidate) =>
      candidate.verificationStatus === "disputed")
      ? "disputed"
      : candidates.every((candidate) => candidate.verificationStatus === "verified")
        ? "verified"
        : "unverified";
    return {
      candidateId: candidates[0].id,
      candidateIds,
      athleteId: athleteIds.length === 1 ? athleteIds[0] : null,
      athleteIds,
      verificationStatus,
      materials,
      potentialDuplicates: findPotentialDuplicates(candidates),
    };
  },
  };
};

export const SportsWatchService = createSportsWatchService();

export const sportsWatchErrorStatus = (error: unknown): number => {
  if (!(error instanceof SportsWatchError)) return 500;
  if (error.code === "forbidden") return 403;
  if (error.code === "not_found") return 404;
  if (error.code === "conflict") return 409;
  if (error.code === "source") return 502;
  return 400;
};
