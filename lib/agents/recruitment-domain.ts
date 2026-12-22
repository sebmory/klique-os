import type { AgentAgency, AgentPortfolioAthlete } from "./domain";
import type { AgentPassportProjection } from "./passports";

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
  share: {
    status: "active" | "expired" | "revoked";
    expiresAt: string;
    lastViewedAt: string | null;
    viewCount: number;
    downloadCount: number;
  } | null;
  history: RecruitmentDossierEvent[];
  createdAt: string;
  updatedAt: string;
};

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

  const statisticMaps = athletes.map((athlete) =>
    new Map((athlete.portfolio.keyStatistics ?? []).map((statistic) => [
      statistic.label,
      statistic.value,
    ])));
  const compatibleLabels = [...(statisticMaps[0]?.keys() ?? [])]
    .filter((label) => statisticMaps.every((statistics) => statistics.has(label)));

  return compatibleLabels.map((label) => ({
    label,
    values: athletes.map((athlete, index) => ({
      athleteIdentityId: athlete.portfolio.athleteIdentityId,
      athleteName: athlete.portfolio.displayName,
      value: statisticMaps[index]?.get(label) ?? "",
    })),
  }));
};

export const isRecruitmentShareAccessible = (
  status: "active" | "expired" | "revoked",
  expiresAt: string,
  now = new Date(),
): boolean => status === "active"
  && new Date(expiresAt).getTime() >= now.getTime();
