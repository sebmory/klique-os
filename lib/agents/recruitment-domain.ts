import type { AgentAgency, AgentPortfolioAthlete } from "./domain";
import type { AgentPassportProjection } from "./passports";
import type { DeclaredMetricMeasure } from "@/lib/athlete-passports/declared-performance";
import { formatStatisticValue } from "@/lib/athlete-passports/statistic-format";

export const recruitmentDossierStatuses = [
  "draft",
  "active",
  "interrupted",
  "expired",
  "revoked",
  "archived",
] as const;

export type RecruitmentDossierStatus = (typeof recruitmentDossierStatuses)[number];

export type RecruitmentDossierItem = {
  id: string;
  athleteIdentityId: string;
  position: number;
  argument: string;
};

export type RecruitmentDossierEvent = {
  id: string;
  eventType:
    | "created"
    | "updated"
    | "duplicated"
    | "shared"
    | "viewed"
    | "downloaded"
    | "expired"
    | "revoked"
    | "archived";
  actorType: "agent" | "recipient" | "system";
  reason: string | null;
  createdAt: string;
};

export type RecruitmentDossierShare = {
  id: string;
  status: "active" | "expired" | "revoked";
  expiresAt: string;
  lastViewedAt: string | null;
  viewCount: number;
  downloadCount: number;
  revokedAt: string | null;
  createdAt: string;
};

export type RecruitmentDossier = {
  id: string;
  title: string;
  recipientClub: string;
  recipientContact: string;
  targetSeason: string;
  introduction: string;
  coverImageUrl: string | null;
  status: RecruitmentDossierStatus;
  items: RecruitmentDossierItem[];
  version: number | null;
  share: RecruitmentDossierShare | null;
  shares: RecruitmentDossierShare[];
  tracking: {
    viewCount: number;
    downloadCount: number;
    lastViewedAt: string | null;
  };
  history: RecruitmentDossierEvent[];
  createdAt: string;
  updatedAt: string;
};

export const summarizeRecruitmentShares = (
  shares: RecruitmentDossierShare[],
): RecruitmentDossier["tracking"] => ({
  viewCount: shares.reduce((sum, share) => sum + share.viewCount, 0),
  downloadCount: shares.reduce((sum, share) => sum + share.downloadCount, 0),
  lastViewedAt: shares
    .map((share) => share.lastViewedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) ?? null,
});

export type RecruitmentDossierDraftInput = {
  title: string;
  recipientClub: string;
  recipientContact: string;
  targetSeason: string;
  introduction: string;
  coverImageUrl: string | null;
  items: Array<{
    athleteIdentityId: string;
    argument: string;
  }>;
};

export type RecruitmentDossierPublicAthlete = {
  argument: string;
  portfolio: AgentPortfolioAthlete;
  passport: AgentPassportProjection;
  summary: RecruitmentAthleteSummary;
};

export type RecruitmentAthleteStatistic = {
  key: string;
  label: string;
  value: string;
  measure: DeclaredMetricMeasure;
  provenance: "official" | "verified" | "declared" | "unknown";
  season?: string;
  competition?: string;
};

export const recruitmentProvenanceLabel = (
  provenance: RecruitmentAthleteStatistic["provenance"],
): string => provenance === "official" ? "officiel"
  : provenance === "verified" ? "vérifié"
    : provenance === "declared" ? "déclaré" : "source non précisée";

export type RecruitmentAthleteMedia = {
  label: string;
  url: string;
  thumbnailUrl: string | null;
  eventDate: string | null;
  opponent: string;
  competition: string;
  isYoutube: boolean;
  youtubeId: string | null;
};

export type RecruitmentAthleteSummary = {
  portraitUrl: string | null;
  age: number | null;
  nationalities: string[];
  heightCm: number | null;
  weightKg: number | null;
  wingspanCm: number | null;
  position: string;
  club: string;
  team: string;
  competition: string;
  season: string;
  availability: string;
  strengths: string[];
  statistics: RecruitmentAthleteStatistic[];
  primaryMedia: RecruitmentAthleteMedia | null;
  secondaryMedia: RecruitmentAthleteMedia[];
};

export type RecruitmentComparisonRow = {
  label: string;
  values: Array<{
    athleteIdentityId: string;
    athleteName: string;
    value: string;
  }>;
};

export type RecruitmentDossierPublicProjection = {
  dossierId: string;
  version: number;
  title: string;
  recipientClub: string;
  recipientContact: string;
  targetSeason: string;
  introduction: string;
  coverImageUrl: string | null;
  agency: Pick<
    AgentAgency,
    | "displayName"
    | "legalName"
    | "logoUrl"
    | "contactEmail"
    | "phone"
    | "website"
    | "presentation"
    | "sports"
    | "countries"
  >;
  athletes: RecruitmentDossierPublicAthlete[];
  comparison: RecruitmentComparisonRow[];
  generatedAt: string;
  expiresAt: string | null;
  canDownload: boolean;
};

export const isTrustedRecruitmentVisualUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && (
        url.hostname.endsWith(".public.blob.vercel-storage.com")
        || url.hostname.endsWith(".blob.vercel-storage.com")
      );
  } catch {
    return false;
  }
};

export const parseRecruitmentDossierDraftInput = (
  body: Record<string, unknown>,
): RecruitmentDossierDraftInput => ({
  title: String(body.title ?? ""),
  recipientClub: String(body.recipientClub ?? ""),
  recipientContact: String(body.recipientContact ?? ""),
  targetSeason: String(body.targetSeason ?? ""),
  introduction: String(body.introduction ?? ""),
  coverImageUrl: body.coverImageUrl ? String(body.coverImageUrl) : null,
  items: Array.isArray(body.items)
    ? body.items.map((item) => {
        const value = item && typeof item === "object" ? item as Record<string, unknown> : {};
        return {
          athleteIdentityId: String(value.athleteIdentityId ?? ""),
          argument: String(value.argument ?? ""),
        };
      })
    : [],
});

export const validateRecruitmentDossierInput = (
  input: RecruitmentDossierDraftInput,
): RecruitmentDossierDraftInput => {
  const athleteIds = input.items.map((item) => item.athleteIdentityId.trim()).filter(Boolean);
  if (
    !input.title.trim()
    || !input.recipientClub.trim()
    || athleteIds.length === 0
    || athleteIds.length > 30
    || new Set(athleteIds).size !== athleteIds.length
  ) {
    throw new Error("Invalid recruitment dossier");
  }
  if (input.coverImageUrl && !isTrustedRecruitmentVisualUrl(input.coverImageUrl)) {
    throw new Error("Invalid recruitment dossier");
  }
  return {
    title: input.title.trim(),
    recipientClub: input.recipientClub.trim(),
    recipientContact: input.recipientContact.trim(),
    targetSeason: input.targetSeason.trim(),
    introduction: input.introduction.trim(),
    coverImageUrl: input.coverImageUrl?.trim() || null,
    items: input.items.map((item) => ({
      athleteIdentityId: item.athleteIdentityId.trim(),
      argument: item.argument.trim(),
    })),
  };
};

export const buildCompatibleComparison = (
  athletes: RecruitmentDossierPublicAthlete[],
): RecruitmentComparisonRow[] => {
  if (athletes.length < 2) return [];
  const sport = athletes[0]?.portfolio.sport.trim().toLocaleLowerCase("fr");
  if (!sport || athletes.some((athlete) =>
    athlete.portfolio.sport.trim().toLocaleLowerCase("fr") !== sport)) return [];

  const normalizeContext = (value: string | undefined) =>
    value?.trim().toLocaleLowerCase("fr") ?? "";
  const statisticMaps = athletes.map((athlete) =>
    new Map(athlete.summary.statistics
      .filter((statistic) => normalizeContext(statistic.season) && normalizeContext(statistic.competition))
      .map((statistic) => [
        JSON.stringify([
          statistic.provenance,
          statistic.key,
          statistic.measure,
          normalizeContext(statistic.season),
          normalizeContext(statistic.competition),
        ]),
        statistic,
      ])));
  const compatibleKeys = [...(statisticMaps[0]?.keys() ?? [])]
    .filter((key) => statisticMaps.every((statistics) => statistics.has(key)));

  return compatibleKeys.map((key) => ({
    label: `${statisticMaps[0]?.get(key)?.label ?? key} · ${
      recruitmentProvenanceLabel(statisticMaps[0]?.get(key)?.provenance ?? "unknown")
    }`,
    values: athletes.map((athlete, index) => ({
      athleteIdentityId: athlete.portfolio.athleteIdentityId,
      athleteName: athlete.portfolio.displayName,
      value: (() => {
        const statistic = statisticMaps[index]?.get(key);
        return statistic ? formatStatisticValue(statistic.value, statistic.measure) : "";
      })(),
    })),
  }));
};

export const isRecruitmentShareAccessible = (
  status: "active" | "expired" | "revoked",
  expiresAt: string,
  now = new Date(),
): boolean => status === "active"
  && new Date(expiresAt).getTime() >= now.getTime();
