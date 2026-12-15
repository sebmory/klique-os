import { createHash } from "node:crypto";
import { AthletePassportValidationError } from "@/lib/athlete-passports/validation";
import type {
  AthletePassportBadmintonCoverage,
  AthletePassportBadmintonDiscipline,
  AthletePassportBadmintonDocumentedHonour,
  AthletePassportBadmintonImportPayload,
  AthletePassportBadmintonImportPreview,
  AthletePassportBadmintonInterclubMatch,
  AthletePassportBadmintonRankingFamily,
  AthletePassportBadmintonSourceKind,
} from "@/types/athlete-passport";

const MAX_RANKINGS = 1_000;
const MAX_INTERCLUB_SEASONS = 100;
const MAX_INTERCLUB_MATCHES = 2_000;
const MAX_HONOURS = 500;

const objectValue = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AthletePassportValidationError(`${label} doit être un objet.`);
  }
  return value as Record<string, unknown>;
};

const arrayValue = (
  value: unknown,
  label: string,
  maximum: number,
): unknown[] => {
  if (!Array.isArray(value)) {
    throw new AthletePassportValidationError(`${label} doit être une liste.`);
  }
  if (value.length > maximum) {
    throw new AthletePassportValidationError(`${label} dépasse la limite de ${maximum} entrées.`);
  }
  return value;
};

const textValue = (
  value: unknown,
  label: string,
  maximum = 500,
  allowEmpty = false,
): string => {
  if (typeof value !== "string") {
    throw new AthletePassportValidationError(`${label} doit être un texte.`);
  }
  const text = value.trim();
  if (!allowEmpty && !text) {
    throw new AthletePassportValidationError(`${label} est obligatoire.`);
  }
  if (text.length > maximum) {
    throw new AthletePassportValidationError(`${label} dépasse ${maximum} caractères.`);
  }
  return text;
};

const nullableTextValue = (
  value: unknown,
  label: string,
  maximum = 500,
): string | null => value === null || value === undefined || value === ""
  ? null
  : textValue(value, label, maximum);

const integerValue = (
  value: unknown,
  label: string,
  minimum: number,
  maximum: number,
): number => {
  if (!Number.isInteger(value) || Number(value) < minimum || Number(value) > maximum) {
    throw new AthletePassportValidationError(
      `${label} doit être un entier entre ${minimum} et ${maximum}.`,
    );
  }
  return Number(value);
};

const nullableIntegerValue = (
  value: unknown,
  label: string,
  minimum: number,
  maximum: number,
): number | null => value === null || value === undefined
  ? null
  : integerValue(value, label, minimum, maximum);

const nullableNumberValue = (
  value: unknown,
  label: string,
  minimum: number,
): number | null => {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) {
    throw new AthletePassportValidationError(`${label} doit être un nombre supérieur ou égal à ${minimum}.`);
  }
  return Math.round(value * 100) / 100;
};

const enumValue = <T extends string>(
  value: unknown,
  label: string,
  allowed: readonly T[],
): T => {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return value as T;
};

const urlValue = (value: unknown, label: string): string => {
  const text = textValue(value, label, 2_000);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new AthletePassportValidationError(`${label} doit être une URL absolue.`);
  }
  if (url.protocol !== "https:") {
    throw new AthletePassportValidationError(`${label} doit utiliser HTTPS.`);
  }
  return url.toString();
};

const isoTimestampValue = (value: unknown, label: string): string => {
  const text = textValue(value, label, 80);
  const date = new Date(text);
  if (Number.isNaN(date.getTime()) || !/[zZ]|[+-]\d{2}:\d{2}$/.test(text)) {
    throw new AthletePassportValidationError(`${label} doit être une date ISO avec fuseau horaire.`);
  }
  return date.toISOString();
};

const dateValue = (value: unknown, label: string): string | null => {
  if (value === null || value === undefined || value === "") return null;
  const text = textValue(value, label, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new AthletePassportValidationError(`${label} doit utiliser le format AAAA-MM-JJ.`);
  }
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return text;
};

const disciplineValue = (
  value: unknown,
  label: string,
): AthletePassportBadmintonDiscipline =>
  enumValue(value, label, ["simple", "double", "mixte"] as const);

const stableHash = (value: unknown): string =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export const badmintonRankingLogicalKey = (ranking: {
  family: AthletePassportBadmintonRankingFamily;
  discipline: AthletePassportBadmintonDiscipline;
  publicationId: string;
  week: number;
  year: number;
}): string => [
  ranking.family,
  ranking.discipline,
  ranking.publicationId,
  ranking.year,
  ranking.week,
].join("|");

export const badmintonInterclubSeasonLogicalKey = (season: {
  season: string;
  club: string;
  team: string;
  division: string;
}): string => [
  season.season,
  season.club.toLocaleLowerCase("fr"),
  season.team.toLocaleLowerCase("fr"),
  season.division.toLocaleLowerCase("fr"),
].join("|");

export const badmintonInterclubMatchLogicalKey = (
  seasonLogicalKey: string,
  match: Pick<AthletePassportBadmintonInterclubMatch, "officialMatchId" | "discipline">,
): string => [seasonLogicalKey, match.officialMatchId, match.discipline].join("|");

export const badmintonHonourLogicalKey = (
  honour: Pick<AthletePassportBadmintonDocumentedHonour, "year" | "kind" | "tournament" | "event">,
): string => [
  honour.year,
  honour.kind,
  honour.tournament.toLocaleLowerCase("fr"),
  honour.event.toLocaleLowerCase("fr"),
].join("|");

const deduplicate = <T>(
  items: T[],
  logicalKey: (item: T) => string,
  label: string,
  warnings: string[],
): T[] => {
  const values = new Map<string, { item: T; hash: string }>();
  for (const item of items) {
    const key = logicalKey(item);
    const hash = stableHash(item);
    const existing = values.get(key);
    if (existing && existing.hash !== hash) {
      throw new AthletePassportValidationError(
        `${label} contient deux versions contradictoires pour ${key}.`,
      );
    }
    if (existing) {
      warnings.push(`${label} : doublon identique ignoré pour ${key}.`);
    } else {
      values.set(key, { item, hash });
    }
  }
  return [...values.values()].map(({ item }) => item);
};

export const validateBadmintonImportPayload = (
  input: unknown,
): AthletePassportBadmintonImportPayload => {
  const body = objectValue(input, "Le lot badminton");
  const sourceInput = objectValue(body.source, "La provenance");
  const source = {
    sourceKind: enumValue<AthletePassportBadmintonSourceKind>(
      sourceInput.sourceKind,
      "Le type de source",
      ["manual", "official_api"],
    ),
    sourceName: textValue(sourceInput.sourceName, "Le nom de la source", 240),
    sourceUrl: urlValue(sourceInput.sourceUrl, "L’URL source"),
    observedAt: isoTimestampValue(sourceInput.observedAt, "La date d’observation"),
    coverage: enumValue<AthletePassportBadmintonCoverage>(
      sourceInput.coverage,
      "La couverture",
      ["complete", "partial", "unknown"],
    ),
    coverageNote: textValue(
      sourceInput.coverageNote ?? "",
      "La note de couverture",
      1_000,
      true,
    ),
  };

  const rankings = arrayValue(body.rankings, "Les classements", MAX_RANKINGS)
    .map((value, index) => {
      const ranking = objectValue(value, `Le classement ${index + 1}`);
      const normalized = {
        family: enumValue<AthletePassportBadmintonRankingFamily>(
          ranking.family,
          `La famille du classement ${index + 1}`,
          ["national", "junior"],
        ),
        discipline: disciplineValue(
          ranking.discipline,
          `La discipline du classement ${index + 1}`,
        ),
        publicationId: textValue(
          ranking.publicationId,
          `La publication du classement ${index + 1}`,
          160,
        ),
        week: integerValue(ranking.week, `La semaine du classement ${index + 1}`, 1, 53),
        year: integerValue(ranking.year, `L’année du classement ${index + 1}`, 1900, 2200),
        rank: nullableIntegerValue(ranking.rank, `Le rang du classement ${index + 1}`, 1, 10_000_000),
        points: nullableNumberValue(ranking.points, `Les points du classement ${index + 1}`, 0),
        level: nullableTextValue(ranking.level, `Le niveau du classement ${index + 1}`, 80),
        resultCount: nullableIntegerValue(
          ranking.resultCount,
          `Le nombre de résultats du classement ${index + 1}`,
          0,
          1_000_000,
        ),
      };
      if (
        normalized.rank === null
        && normalized.points === null
        && normalized.level === null
        && normalized.resultCount === null
      ) {
        throw new AthletePassportValidationError(
          `Le classement ${index + 1} ne contient aucune donnée documentée.`,
        );
      }
      return normalized;
    });

  const interclubs = arrayValue(
    body.interclubs,
    "Les saisons interclubs",
    MAX_INTERCLUB_SEASONS,
  ).map((value, seasonIndex) => {
    const season = objectValue(value, `La saison interclubs ${seasonIndex + 1}`);
    const matches = arrayValue(
      season.matches,
      `Les matchs de la saison interclubs ${seasonIndex + 1}`,
      MAX_INTERCLUB_MATCHES,
    ).map((matchValue, matchIndex) => {
      const match = objectValue(
        matchValue,
        `Le match interclubs ${seasonIndex + 1}.${matchIndex + 1}`,
      );
      return {
        officialMatchId: textValue(
          match.officialMatchId,
          `L’identifiant du match ${seasonIndex + 1}.${matchIndex + 1}`,
          200,
        ),
        eventDate: dateValue(
          match.eventDate,
          `La date du match ${seasonIndex + 1}.${matchIndex + 1}`,
        ),
        discipline: disciplineValue(
          match.discipline,
          `La discipline du match ${seasonIndex + 1}.${matchIndex + 1}`,
        ),
        partner: nullableTextValue(
          match.partner,
          `Le partenaire du match ${seasonIndex + 1}.${matchIndex + 1}`,
          240,
        ),
        opponents: textValue(
          match.opponents,
          `Les adversaires du match ${seasonIndex + 1}.${matchIndex + 1}`,
          500,
        ),
        outcome: enumValue(
          match.outcome,
          `Le résultat du match ${seasonIndex + 1}.${matchIndex + 1}`,
          ["victory", "defeat", "forfeit", "retirement", "unknown"] as const,
        ),
        athleteScore: textValue(
          match.athleteScore ?? "",
          `Le score du match ${seasonIndex + 1}.${matchIndex + 1}`,
          300,
          true,
        ),
        setsWon: nullableIntegerValue(
          match.setsWon,
          `Les sets gagnés du match ${seasonIndex + 1}.${matchIndex + 1}`,
          0,
          20,
        ),
        setsLost: nullableIntegerValue(
          match.setsLost,
          `Les sets perdus du match ${seasonIndex + 1}.${matchIndex + 1}`,
          0,
          20,
        ),
      };
    });
    return {
      season: textValue(season.season, `La saison interclubs ${seasonIndex + 1}`, 40),
      club: textValue(season.club, `Le club de la saison ${seasonIndex + 1}`, 240),
      team: textValue(season.team, `L’équipe de la saison ${seasonIndex + 1}`, 240),
      division: textValue(season.division, `La division de la saison ${seasonIndex + 1}`, 240),
      matches,
    };
  });

  const documentedHonours = arrayValue(
    body.documentedHonours,
    "Le palmarès documenté",
    MAX_HONOURS,
  ).map((value, index) => {
    const honour = objectValue(value, `Le palmarès ${index + 1}`);
    return {
      year: integerValue(honour.year, `L’année du palmarès ${index + 1}`, 1900, 2200),
      kind: enumValue(
        honour.kind,
        `Le type du palmarès ${index + 1}`,
        ["winner", "finalist"] as const,
      ),
      tournament: textValue(
        honour.tournament,
        `Le tournoi du palmarès ${index + 1}`,
        500,
      ),
      event: textValue(honour.event, `L’épreuve du palmarès ${index + 1}`, 300),
    };
  });

  return { source, rankings, interclubs, documentedHonours };
};

export const buildBadmintonImportPreview = (
  input: unknown,
): AthletePassportBadmintonImportPreview => {
  const payload = validateBadmintonImportPayload(input);
  const warnings: string[] = [];
  const rankings = deduplicate(
    payload.rankings,
    badmintonRankingLogicalKey,
    "Classements",
    warnings,
  );
  const interclubs = deduplicate(
    payload.interclubs,
    badmintonInterclubSeasonLogicalKey,
    "Saisons interclubs",
    warnings,
  ).map((season) => {
    const seasonKey = badmintonInterclubSeasonLogicalKey(season);
    return {
      ...season,
      matches: deduplicate(
        season.matches,
        (match) => badmintonInterclubMatchLogicalKey(seasonKey, match),
        `Matchs interclubs ${season.season}`,
        warnings,
      ),
    };
  });
  const documentedHonours = deduplicate(
    payload.documentedHonours,
    badmintonHonourLogicalKey,
    "Palmarès documenté",
    warnings,
  );
  const normalized = { ...payload, rankings, interclubs, documentedHonours };
  if (payload.source.coverage !== "complete") {
    warnings.push(
      payload.source.coverageNote
        || "La source annonce une couverture partielle ou inconnue.",
    );
  }
  if (
    rankings.length === 0
    && interclubs.length === 0
    && documentedHonours.length === 0
  ) {
    warnings.push("Le lot ne contient aucune donnée sportive.");
  }
  if (rankings.some((ranking) => ranking.rank === null || ranking.points === null)) {
    warnings.push("Certains classements conservent des valeurs manquantes.");
  }
  return {
    fingerprint: stableHash(normalized),
    payload: normalized,
    counts: {
      rankings: rankings.length,
      interclubSeasons: interclubs.length,
      interclubMatches: interclubs.reduce((sum, season) => sum + season.matches.length, 0),
      documentedHonours: documentedHonours.length,
    },
    warnings: [...new Set(warnings)],
  };
};

export const hashBadmintonImportValue = stableHash;
