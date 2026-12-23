import type {
  AthletePassportData,
  AthletePassportDeclaredCareerEntry,
  AthletePassportDeclaredSeason,
} from "@/types/athlete-passport";

type IdFactory = () => string;

const normalized = (value: string): string =>
  value.trim().toLocaleLowerCase("fr");

export const declaredSeasonKey = (
  value: Pick<AthletePassportDeclaredSeason, "season" | "club" | "team" | "competition">,
): string => [
  value.season,
  value.club,
  value.team,
  value.competition,
].map(normalized).join("\u0000");

export const findMatchingDeclaredSeason = (
  seasons: AthletePassportDeclaredSeason[],
  value: Pick<AthletePassportDeclaredSeason, "season" | "club" | "team" | "competition">,
): AthletePassportDeclaredSeason | undefined => {
  const key = declaredSeasonKey(value);
  return seasons.find((season) => declaredSeasonKey(season) === key);
};

export const buildDeclaredSeasonFromCareer = (
  career: AthletePassportDeclaredCareerEntry,
  metricLabels: string[],
  createId: IdFactory = () => crypto.randomUUID(),
): AthletePassportDeclaredSeason => ({
  id: createId(),
  season: career.season,
  club: career.club,
  team: career.team,
  competition: career.competition,
  metrics: Array.from(new Set(metricLabels.filter(Boolean))).map((label) => ({
    id: createId(),
    label,
    value: "",
  })),
  source: "Données déclarées par l’agence",
  confirmedAt: null,
  provenance: "agency_declared",
});

export const duplicateDeclaredSeason = (
  source: AthletePassportDeclaredSeason,
  targetSeason: string,
  createId: IdFactory = () => crypto.randomUUID(),
): AthletePassportDeclaredSeason => ({
  ...source,
  id: createId(),
  season: targetSeason.trim(),
  metrics: source.metrics.map((metric) => ({
    ...metric,
    id: createId(),
    value: "",
  })),
  confirmedAt: null,
  provenance: "agency_declared",
});

export const serializeLocalPassportDraft = (data: AthletePassportData): string =>
  JSON.stringify({ schemaVersion: 1, data });

export const parseLocalPassportDraft = (stored: string): AthletePassportData => {
  const parsed: unknown = JSON.parse(stored);
  const candidate = parsed
    && typeof parsed === "object"
    && "schemaVersion" in parsed
    && "data" in parsed
    ? (parsed as { data: unknown }).data
    : parsed;
  if (
    !candidate
    || typeof candidate !== "object"
    || !("athleteName" in candidate)
    || !("sportingProject" in candidate)
  ) {
    throw new Error("Brouillon local invalide.");
  }
  return candidate as AthletePassportData;
};
