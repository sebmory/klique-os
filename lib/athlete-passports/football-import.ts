import { createHash } from "node:crypto";
import { AthletePassportValidationError } from "@/lib/athlete-passports/validation";
import type {
  AthletePassportFootballAvailability,
  AthletePassportFootballCareerPeriod,
  AthletePassportFootballDocumentedHonour,
  AthletePassportFootballHighlight,
  AthletePassportFootballImportPayload,
  AthletePassportFootballImportPreview,
  AthletePassportFootballMatch,
  AthletePassportFootballPosition,
  AthletePassportFootballProfile,
  AthletePassportFootballProvenance,
  AthletePassportFootballSeason,
  AthletePassportFootballSeasonTotals,
} from "@/types/athlete-passport";

const object = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return value as Record<string, unknown>;
};

const array = (value: unknown, label: string, maximum: number): unknown[] => {
  if (!Array.isArray(value)) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  if (value.length > maximum) {
    throw new AthletePassportValidationError(`${label} dépasse la limite de ${maximum}.`);
  }
  return value;
};

const text = (
  value: unknown,
  label: string,
  maximum: number,
  required = false,
): string => {
  if (typeof value !== "string") {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  const normalized = value.trim();
  if (required && !normalized) {
    throw new AthletePassportValidationError(`${label} est obligatoire.`);
  }
  if (normalized.length > maximum) {
    throw new AthletePassportValidationError(`${label} dépasse ${maximum} caractères.`);
  }
  return normalized;
};

const nullableText = (value: unknown, label: string, maximum: number): string | null =>
  value === null || value === undefined || value === ""
    ? null
    : text(value, label, maximum);

const enumValue = <Value extends string>(
  value: unknown,
  label: string,
  values: readonly Value[],
): Value => {
  if (typeof value !== "string" || !values.includes(value as Value)) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return value as Value;
};

const nullableEnum = <Value extends string>(
  value: unknown,
  label: string,
  values: readonly Value[],
): Value | null =>
  value === null || value === undefined || value === ""
    ? null
    : enumValue(value, label, values);

const nullableBoolean = (value: unknown, label: string): boolean | null => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "boolean") {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return value;
};

const nullableNumber = (
  value: unknown,
  label: string,
  options: { integer?: boolean; minimum?: number; maximum?: number } = {},
): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  if (
    !Number.isFinite(parsed)
    || options.integer && !Number.isInteger(parsed)
    || options.minimum !== undefined && parsed < options.minimum
    || options.maximum !== undefined && parsed > options.maximum
  ) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return parsed;
};

const httpsUrl = (value: unknown, label: string): string => {
  const url = text(value, label, 2048, true);
  try {
    if (new URL(url).protocol !== "https:") throw new Error("invalid protocol");
  } catch {
    throw new AthletePassportValidationError(`${label} doit être une URL HTTPS valide.`);
  }
  return url;
};

const nullableDate = (value: unknown, label: string): string | null => {
  const date = nullableText(value, label, 10);
  if (date === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new AthletePassportValidationError(`${label} doit utiliser le format AAAA-MM-JJ.`);
  }
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return date;
};

const nullablePeriod = (value: unknown, label: string): string | null => {
  const period = nullableText(value, label, 10);
  if (period !== null && !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(period)) {
    throw new AthletePassportValidationError(
      `${label} doit utiliser AAAA, AAAA-MM ou AAAA-MM-JJ.`,
    );
  }
  return period;
};

const stringList = (
  value: unknown,
  label: string,
  maximum: number,
  itemMaximum = 120,
): string[] => {
  const values = array(value, label, maximum)
    .map((item, index) => text(item, `${label} ${index + 1}`, itemMaximum, true));
  if (new Set(values.map((item) => item.toLocaleLowerCase("fr"))).size !== values.length) {
    throw new AthletePassportValidationError(`${label} contient un doublon.`);
  }
  return values;
};

const sourceKinds = ["manual", "asf_api", "aff_api", "footstats_api"] as const;
const evidenceLevels = ["declared", "verified", "official"] as const;
const coverages = ["complete", "partial", "unknown"] as const;
const competitionKinds = ["league", "cup", "friendly", "other"] as const;
const positions = [
  "goalkeeper",
  "right_back",
  "centre_back",
  "left_back",
  "defensive_midfielder",
  "central_midfielder",
  "attacking_midfielder",
  "right_winger",
  "left_winger",
  "second_striker",
  "striker",
] as const;
const presenceStatuses = [
  "roster_only",
  "match_sheet",
  "unused_substitute",
  "starter",
  "substitute_entered",
  "participation_unknown",
] as const;

const provenance = (value: unknown): AthletePassportFootballProvenance => {
  const input = object(value, "La provenance");
  const observedAt = text(input.observedAt, "La date d’observation", 40, true);
  if (
    !/T/.test(observedAt)
    || !/(?:Z|[+-]\d{2}:\d{2})$/.test(observedAt)
    || Number.isNaN(Date.parse(observedAt))
  ) {
    throw new AthletePassportValidationError(
      "La date d’observation doit être une date ISO avec fuseau horaire.",
    );
  }
  return {
    sourceKind: enumValue(input.sourceKind, "Le type de source", sourceKinds),
    sourceName: text(input.sourceName, "Le nom de la source", 200, true),
    sourceUrl: httpsUrl(input.sourceUrl, "L’URL source"),
    observedAt: new Date(observedAt).toISOString(),
    evidenceLevel: enumValue(input.evidenceLevel, "Le niveau de preuve", evidenceLevels),
    coverage: enumValue(input.coverage, "La couverture", coverages),
    coverageNote: text(input.coverageNote ?? "", "La note de couverture", 800),
  };
};

const profile = (value: unknown): AthletePassportFootballProfile | null => {
  if (value === null || value === undefined) return null;
  const input = object(value, "Le profil football");
  const nationalities = array(input.nationalities ?? [], "Les nationalités", 4)
    .map((item, index) => {
      const nationality = object(item, `La nationalité ${index + 1}`);
      const countryCode = nullableText(
        nationality.countryCode,
        `Le code pays ${index + 1}`,
        2,
      );
      if (countryCode !== null && !/^[A-Za-z]{2}$/.test(countryCode)) {
        throw new AthletePassportValidationError(`Le code pays ${index + 1} est invalide.`);
      }
      return {
        countryCode: countryCode?.toUpperCase() ?? null,
        countryName: text(
          nationality.countryName,
          `Le pays ${index + 1}`,
          100,
          true,
        ),
      };
    });
  const primaryPosition = nullableEnum(
    input.primaryPosition,
    "Le poste principal",
    positions,
  );
  const secondaryPositions = array(
    input.secondaryPositions ?? [],
    "Les postes secondaires",
    positions.length,
  ).map((item, index) =>
    enumValue(item, `Le poste secondaire ${index + 1}`, positions));
  if (new Set(secondaryPositions).size !== secondaryPositions.length) {
    throw new AthletePassportValidationError("Les postes secondaires contiennent un doublon.");
  }
  if (primaryPosition && secondaryPositions.includes(primaryPosition)) {
    throw new AthletePassportValidationError(
      "Le poste principal ne peut pas être répété comme poste secondaire.",
    );
  }
  return {
    birthDate: nullableDate(input.birthDate, "La date de naissance"),
    nationalities,
    heightCm: nullableNumber(input.heightCm, "La taille", {
      integer: true, minimum: 120, maximum: 230,
    }),
    weightKg: nullableNumber(input.weightKg, "Le poids", {
      minimum: 35, maximum: 180,
    }),
    shirtNumber: nullableNumber(input.shirtNumber, "Le numéro", {
      integer: true, minimum: 0, maximum: 99,
    }),
    club: text(input.club ?? "", "Le club", 200),
    team: text(input.team ?? "", "L’équipe", 200),
    division: text(input.division ?? "", "La division", 160),
    strongFoot: nullableEnum(
      input.strongFoot,
      "Le pied fort",
      ["left", "right", "both"] as const,
    ),
    primaryPosition,
    secondaryPositions: secondaryPositions as AthletePassportFootballPosition[],
    sportingPresentation: text(
      input.sportingPresentation ?? "",
      "La présentation sportive",
      1600,
    ),
    qualities: stringList(input.qualities ?? [], "Les qualités", 12),
    project: text(input.project ?? "", "Le projet", 1200),
    languages: stringList(input.languages ?? [], "Les langues", 12),
    education: text(input.education ?? "", "La formation", 800),
    videoLinks: array(input.videoLinks ?? [], "Les liens vidéo", 12).map((item, index) => {
      const link = object(item, `Le lien vidéo ${index + 1}`);
      return {
        label: text(link.label, `Le libellé vidéo ${index + 1}`, 120, true),
        url: httpsUrl(link.url, `L’URL vidéo ${index + 1}`),
      };
    }),
  };
};

const availability = (value: unknown): AthletePassportFootballAvailability | null => {
  if (value === null || value === undefined) return null;
  const input = object(value, "La disponibilité sportive");
  return {
    contractStatus: nullableEnum(
      input.contractStatus,
      "Le statut contractuel",
      ["under_contract", "free_agent", "amateur", "unknown"] as const,
    ),
    availableFrom: nullableDate(input.availableFrom, "La date de disponibilité"),
    soughtLevel: text(input.soughtLevel ?? "", "Le niveau recherché", 200),
    mobility: text(input.mobility ?? "", "La mobilité", 300),
    soughtRegions: stringList(input.soughtRegions ?? [], "Les régions recherchées", 20),
    soughtCountries: stringList(input.soughtCountries ?? [], "Les pays recherchés", 20),
    openToTrials: nullableBoolean(input.openToTrials, "L’ouverture aux essais"),
    representation: text(input.representation ?? "", "La représentation", 300),
    contactAuthorized: nullableBoolean(
      input.contactAuthorized,
      "L’autorisation de contact",
    ),
  };
};

const careerPeriod = (
  value: unknown,
  index: number,
): AthletePassportFootballCareerPeriod => {
  const input = object(value, `Le parcours ${index + 1}`);
  const from = nullablePeriod(input.from, `Le début du parcours ${index + 1}`);
  const to = nullablePeriod(input.to, `La fin du parcours ${index + 1}`);
  if (from && to && from > to) {
    throw new AthletePassportValidationError(
      `Le parcours ${index + 1} se termine avant son début.`,
    );
  }
  return {
    id: text(input.id, `L’identifiant du parcours ${index + 1}`, 120, true),
    club: text(input.club, `Le club du parcours ${index + 1}`, 200, true),
    team: text(input.team ?? "", `L’équipe du parcours ${index + 1}`, 200),
    division: text(input.division ?? "", `La division du parcours ${index + 1}`, 160),
    from,
    to,
  };
};

const totals = (
  value: unknown,
  label: string,
): AthletePassportFootballSeasonTotals => {
  const input = object(value, label);
  const count = (key: keyof AthletePassportFootballSeasonTotals, maximum = 5000) =>
    nullableNumber(input[key], `${label} · ${key}`, {
      integer: true, minimum: 0, maximum,
    });
  return {
    appearances: count("appearances"),
    starts: count("starts"),
    minutes: count("minutes", 100_000),
    goals: count("goals"),
    assists: count("assists"),
    yellowCards: count("yellowCards"),
    redCards: count("redCards"),
    goalsConceded: count("goalsConceded"),
    cleanSheets: count("cleanSheets"),
    saves: count("saves", 100_000),
    penaltiesSaved: count("penaltiesSaved"),
  };
};

const season = (value: unknown, index: number): AthletePassportFootballSeason => {
  const input = object(value, `La saison ${index + 1}`);
  const result = {
    id: text(input.id, `L’identifiant de la saison ${index + 1}`, 120, true),
    season: text(input.season, `La saison ${index + 1}`, 40, true),
    club: text(input.club, `Le club de la saison ${index + 1}`, 200, true),
    team: text(input.team ?? "", `L’équipe de la saison ${index + 1}`, 200),
    division: text(input.division ?? "", `La division de la saison ${index + 1}`, 160),
    competition: text(
      input.competition,
      `La compétition de la saison ${index + 1}`,
      200,
      true,
    ),
    competitionKind: enumValue(
      input.competitionKind,
      `Le type de compétition ${index + 1}`,
      competitionKinds,
    ),
    totals: totals(input.totals, `Les totaux de la saison ${index + 1}`),
    totalsCoverage: enumValue(
      input.totalsCoverage,
      `La couverture des totaux ${index + 1}`,
      coverages,
    ),
    minutesCoverage: enumValue(
      input.minutesCoverage,
      `La couverture des minutes ${index + 1}`,
      coverages,
    ),
  };
  if (
    result.totals.starts !== null
    && result.totals.appearances !== null
    && result.totals.starts > result.totals.appearances
  ) {
    throw new AthletePassportValidationError(
      `Les titularisations dépassent les apparitions pour la saison ${index + 1}.`,
    );
  }
  return result;
};

const matchMetric = (
  input: Record<string, unknown>,
  key: keyof AthletePassportFootballSeasonTotals,
  label: string,
): number | null => nullableNumber(input[key], `${label} · ${key}`, {
  integer: true, minimum: 0, maximum: key === "minutes" ? 300 : 100,
});

const footballMatch = (
  value: unknown,
  index: number,
  seasonIds: Set<string>,
): AthletePassportFootballMatch => {
  const label = `La rencontre ${index + 1}`;
  const input = object(value, label);
  const seasonId = text(input.seasonId, `${label} · saison`, 120, true);
  if (!seasonIds.has(seasonId)) {
    throw new AthletePassportValidationError(`${label} référence une saison inconnue.`);
  }
  const presenceStatus = enumValue(
    input.presenceStatus,
    `${label} · statut de présence`,
    presenceStatuses,
  );
  const starter = nullableBoolean(input.starter, `${label} · titularisation`);
  const result: AthletePassportFootballMatch = {
    id: text(input.id, `${label} · identifiant`, 120, true),
    seasonId,
    officialMatchId: nullableText(input.officialMatchId, `${label} · identifiant officiel`, 160),
    eventDate: nullableDate(input.eventDate, `${label} · date`),
    competition: text(input.competition, `${label} · compétition`, 200, true),
    competitionKind: enumValue(
      input.competitionKind,
      `${label} · type de compétition`,
      competitionKinds,
    ),
    team: text(input.team, `${label} · équipe`, 200, true),
    opponent: text(input.opponent, `${label} · adversaire`, 200, true),
    score: text(input.score ?? "", `${label} · score`, 40),
    presenceStatus,
    starter,
    entryMinute: nullableNumber(input.entryMinute, `${label} · minute d’entrée`, {
      integer: true, minimum: 0, maximum: 180,
    }),
    exitMinute: nullableNumber(input.exitMinute, `${label} · minute de sortie`, {
      integer: true, minimum: 0, maximum: 180,
    }),
    minutes: matchMetric(input, "minutes", label),
    goals: matchMetric(input, "goals", label),
    assists: matchMetric(input, "assists", label),
    yellowCards: matchMetric(input, "yellowCards", label),
    redCards: matchMetric(input, "redCards", label),
    goalsConceded: matchMetric(input, "goalsConceded", label),
    cleanSheet: nullableBoolean(input.cleanSheet, `${label} · clean sheet`),
    saves: matchMetric(input, "saves", label),
    penaltiesSaved: matchMetric(input, "penaltiesSaved", label),
  };
  const hasPerformance = [
    result.minutes,
    result.goals,
    result.assists,
    result.yellowCards,
    result.redCards,
    result.goalsConceded,
    result.cleanSheet,
    result.saves,
    result.penaltiesSaved,
  ].some((metric) => metric !== null);
  if (
    ["roster_only", "match_sheet", "unused_substitute", "participation_unknown"]
      .includes(presenceStatus)
    && hasPerformance
  ) {
    throw new AthletePassportValidationError(
      `${label} ne peut pas porter de statistique sans participation effective.`,
    );
  }
  if (presenceStatus === "starter" && starter !== true) {
    throw new AthletePassportValidationError(`${label} doit confirmer la titularisation.`);
  }
  if (presenceStatus === "substitute_entered" && starter !== false) {
    throw new AthletePassportValidationError(
      `${label} doit confirmer une entrée comme remplaçant.`,
    );
  }
  if (
    result.entryMinute !== null
    && result.exitMinute !== null
    && result.entryMinute > result.exitMinute
  ) {
    throw new AthletePassportValidationError(`${label} sort avant son entrée.`);
  }
  return result;
};

const honour = (
  value: unknown,
  index: number,
): AthletePassportFootballDocumentedHonour => {
  const input = object(value, `Le palmarès ${index + 1}`);
  return {
    id: text(input.id, `L’identifiant du palmarès ${index + 1}`, 120, true),
    period: text(input.period, `La période du palmarès ${index + 1}`, 40, true),
    kind: enumValue(
      input.kind,
      `Le type de palmarès ${index + 1}`,
      ["title", "final", "promotion", "selection", "distinction"] as const,
    ),
    competition: text(
      input.competition,
      `La compétition du palmarès ${index + 1}`,
      200,
      true,
    ),
    team: text(input.team ?? "", `L’équipe du palmarès ${index + 1}`, 200),
    fact: text(input.fact, `Le fait du palmarès ${index + 1}`, 600, true),
  };
};

const highlight = (value: unknown, index: number): AthletePassportFootballHighlight => {
  const input = object(value, `Le highlight ${index + 1}`);
  return {
    id: text(input.id, `L’identifiant du highlight ${index + 1}`, 120, true),
    label: text(input.label, `Le libellé du highlight ${index + 1}`, 160, true),
    url: httpsUrl(input.url, `L’URL du highlight ${index + 1}`),
  };
};

const uniqueIds = (values: Array<{ id: string }>, label: string) => {
  if (new Set(values.map((value) => value.id)).size !== values.length) {
    throw new AthletePassportValidationError(`${label} contient un identifiant dupliqué.`);
  }
};

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) =>
      `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

export const hashFootballImportValue = (value: unknown): string =>
  createHash("sha256").update(stableStringify(value)).digest("hex");

export const buildFootballImportPreview = (
  value: unknown,
): AthletePassportFootballImportPreview => {
  const input = object(value, "Le lot football");
  const seasons = array(input.seasons ?? [], "Les saisons", 200)
    .map((item, index) => season(item, index));
  const seasonIds = new Set(seasons.map((item) => item.id));
  const payload: AthletePassportFootballImportPayload = {
    source: provenance(input.source),
    profile: profile(input.profile),
    availability: availability(input.availability),
    career: array(input.career ?? [], "Le parcours", 200)
      .map((item, index) => careerPeriod(item, index)),
    seasons,
    matches: array(input.matches ?? [], "Les rencontres", 3000)
      .map((item, index) => footballMatch(item, index, seasonIds)),
    documentedHonours: array(input.documentedHonours ?? [], "Le palmarès", 300)
      .map((item, index) => honour(item, index)),
    highlights: array(input.highlights ?? [], "Les highlights", 30)
      .map((item, index) => highlight(item, index)),
  };
  uniqueIds(payload.career, "Le parcours");
  uniqueIds(payload.seasons, "Les saisons");
  uniqueIds(payload.matches, "Les rencontres");
  uniqueIds(payload.documentedHonours, "Le palmarès");
  uniqueIds(payload.highlights, "Les highlights");

  const warnings: string[] = [];
  if (payload.source.coverage !== "complete") {
    warnings.push("La source déclare une couverture partielle ou inconnue.");
  }
  if (payload.seasons.some((item) => item.totalsCoverage !== "complete")) {
    warnings.push("Certains bilans saisonniers sont partiels ou inconnus.");
  }
  if (payload.seasons.length > 0 && payload.matches.length === 0) {
    warnings.push(
      "Des bilans saisonniers sont présents sans détail de matchs ; aucune rencontre ne sera reconstruite.",
    );
  }
  if (payload.matches.some((item) =>
    ["roster_only", "match_sheet", "unused_substitute", "participation_unknown"]
      .includes(item.presenceStatus))) {
    warnings.push(
      "Certaines présences ne prouvent pas une participation et resteront exclues des performances.",
    );
  }
  return {
    fingerprint: hashFootballImportValue(payload),
    payload,
    counts: {
      careerPeriods: payload.career.length,
      seasons: payload.seasons.length,
      matches: payload.matches.length,
      documentedHonours: payload.documentedHonours.length,
      highlights: payload.highlights.length,
    },
    warnings,
  };
};
