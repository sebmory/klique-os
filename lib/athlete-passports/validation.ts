import type {
  AthletePassportDeclaredCareerEntry,
  AthletePassportDeclaredMetric,
  AthletePassportDeclaredSeason,
  AthletePassportData,
  AthletePassportGalleryItem,
  AthletePassportHonour,
  AthletePassportHonourKind,
  AthletePassportMediaLink,
  AthletePassportNationality,
  AthletePassportSelectionParticipation,
  AthletePassportSportingProject,
} from "@/types/athlete-passport";
import { stableMediaIdentifier } from "@/lib/athlete-passports/media-identifiers";

export class AthletePassportValidationError extends Error {}

const readText = (
  value: unknown,
  label: string,
  maxLength: number,
  required = false,
): string => {
  if (typeof value !== "string") {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  const text = value.trim();
  if (required && !text) {
    throw new AthletePassportValidationError(`${label} est obligatoire.`);
  }
  if (text.length > maxLength) {
    throw new AthletePassportValidationError(`${label} ne peut pas dépasser ${maxLength} caractères.`);
  }
  return text;
};

const readNullableText = (
  value: unknown,
  label: string,
  maxLength: number,
): string | null => {
  if (value === null || value === undefined || value === "") return null;
  return readText(value, label, maxLength);
};

const readDate = (value: unknown, label: string): string | null => {
  const date = readNullableText(value, label, 10);
  if (date === null) return null;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) !== date
  ) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return date;
};

const readUrl = (value: unknown, label: string): string => {
  const url = readText(value, label, 2048, true);
  try {
    if (new URL(url).protocol !== "https:") throw new Error("invalid protocol");
  } catch {
    throw new AthletePassportValidationError(`${label} doit être une URL HTTPS valide.`);
  }
  return url;
};

const readStringList = (
  value: unknown,
  label: string,
  maximumItems: number,
  maximumLength: number,
): string[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maximumItems) {
    throw new AthletePassportValidationError(`${label} est invalide.`);
  }
  return value.map((item, index) =>
    readText(item, `${label} ${index + 1}`, maximumLength, true));
};

const validateNationalities = (value: unknown): AthletePassportNationality[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 5) {
    throw new AthletePassportValidationError("Les nationalités sont invalides.");
  }
  return value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new AthletePassportValidationError(`La nationalité ${index + 1} est invalide.`);
    }
    const input = item as Record<string, unknown>;
    const countryCode = readNullableText(
      input.countryCode,
      `Le code de la nationalité ${index + 1}`,
      2,
    );
    return {
      countryCode: countryCode?.toUpperCase() ?? null,
      countryName: readText(
        input.countryName,
        `La nationalité ${index + 1}`,
        100,
        true,
      ),
    };
  });
};

const validateDeclaredCareer = (value: unknown): AthletePassportDeclaredCareerEntry[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 50) {
    throw new AthletePassportValidationError("Le parcours déclaré est invalide.");
  }
  return value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new AthletePassportValidationError(`L’étape de carrière ${index + 1} est invalide.`);
    }
    const input = item as Record<string, unknown>;
    return {
      id: readText(input.id, `L’identifiant de l’étape ${index + 1}`, 100, true),
      season: readText(input.season ?? "", `La saison de l’étape ${index + 1}`, 40),
      club: readText(input.club ?? "", `Le club de l’étape ${index + 1}`, 200),
      team: readText(input.team ?? "", `L’équipe de l’étape ${index + 1}`, 200),
      competition: readText(
        input.competition ?? "",
        `La compétition de l’étape ${index + 1}`,
        200,
      ),
      role: readText(input.role ?? "", `Le rôle de l’étape ${index + 1}`, 160),
      summary: readText(input.summary ?? "", `Le résumé de l’étape ${index + 1}`, 800),
      provenance: "agency_declared" as const,
    };
  });
};

const validateDeclaredMetric = (
  value: unknown,
  seasonIndex: number,
  metricIndex: number,
): AthletePassportDeclaredMetric => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AthletePassportValidationError(
      `La statistique ${metricIndex + 1} de la saison ${seasonIndex + 1} est invalide.`,
    );
  }
  const input = value as Record<string, unknown>;
  return {
    id: readText(input.id, "L’identifiant de la statistique", 100, true),
    label: readText(input.label, "Le libellé de la statistique", 100, true),
    value: readText(input.value, "La valeur de la statistique", 100, true),
  };
};

const validateDeclaredSeasons = (value: unknown): AthletePassportDeclaredSeason[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 30) {
    throw new AthletePassportValidationError("Les statistiques déclaratives sont invalides.");
  }
  return value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new AthletePassportValidationError(`La saison déclarée ${index + 1} est invalide.`);
    }
    const input = item as Record<string, unknown>;
    const metrics = Array.isArray(input.metrics)
      ? input.metrics.map((metric, metricIndex) => validateDeclaredMetric(metric, index, metricIndex))
      : [];
    if (metrics.length > 30) {
      throw new AthletePassportValidationError(
        `La saison déclarée ${index + 1} contient trop de statistiques.`,
      );
    }
    return {
      id: readText(input.id, `L’identifiant de la saison ${index + 1}`, 100, true),
      season: readText(input.season, `La saison déclarée ${index + 1}`, 40, true),
      club: readText(input.club ?? "", `Le club de la saison ${index + 1}`, 200),
      team: readText(input.team ?? "", `L’équipe de la saison ${index + 1}`, 200),
      competition: readText(
        input.competition ?? "",
        `La compétition de la saison ${index + 1}`,
        200,
      ),
      metrics,
      source: readText(input.source ?? "", `La source de la saison ${index + 1}`, 500),
      confirmedAt: readDate(
        input.confirmedAt,
        `La date de confirmation de la saison ${index + 1}`,
      ),
      provenance: "agency_declared" as const,
    };
  });
};

const validateMediaLinks = (value: unknown): AthletePassportMediaLink[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) {
    throw new AthletePassportValidationError("Les vidéos et highlights sont invalides.");
  }
  const media = value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new AthletePassportValidationError(`Le média ${index + 1} est invalide.`);
    }
    const input = item as Record<string, unknown>;
    if (
      input.kind !== "video"
      && input.kind !== "highlight"
      && input.kind !== "full_match"
      && input.kind !== "other_video"
    ) {
      throw new AthletePassportValidationError(`Le type du média ${index + 1} est invalide.`);
    }
    return {
      id: readText(input.id, `L’identifiant du média ${index + 1}`, 100, true),
      kind: input.kind as AthletePassportMediaLink["kind"],
      label: readText(input.label, `Le libellé du média ${index + 1}`, 160, true),
      url: readUrl(input.url, `L’URL du média ${index + 1}`),
      description: readText(
        input.description ?? "",
        `La description du média ${index + 1}`,
        800,
      ),
      eventDate: readDate(input.eventDate, `La date du média ${index + 1}`),
      opponent: readText(input.opponent ?? "", `L’adversaire du média ${index + 1}`, 160),
      competition: readText(
        input.competition ?? "",
        `La compétition du média ${index + 1}`,
        200,
      ),
      thumbnailUrl: input.thumbnailUrl === null
        || input.thumbnailUrl === undefined
        || input.thumbnailUrl === ""
        ? null
        : readUrl(input.thumbnailUrl, `La miniature du média ${index + 1}`),
      isPrimary: input.isPrimary === true,
      provenance: "agency_declared" as const,
    };
  });
  if (media.filter((item) => item.isPrimary).length > 1) {
    throw new AthletePassportValidationError("Une seule vidéo peut être définie comme principale.");
  }
  return media;
};

const honourKinds = new Set<AthletePassportHonourKind>([
  "selection",
  "team_title",
  "individual_distinction",
]);

const selectionParticipations = new Set<AthletePassportSelectionParticipation>([
  "callup",
  "participated",
]);

const validateHonour = (value: unknown, index: number): AthletePassportHonour => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AthletePassportValidationError(`L’entrée de palmarès ${index + 1} est invalide.`);
  }
  const input = value as Record<string, unknown>;
  const kind = input.kind;
  if (typeof kind !== "string" || !honourKinds.has(kind as AthletePassportHonourKind)) {
    throw new AthletePassportValidationError(`Le type de l’entrée ${index + 1} est invalide.`);
  }
  const status = input.status;
  if (status !== "draft" && status !== "validated") {
    throw new AthletePassportValidationError(`Le statut de l’entrée ${index + 1} est invalide.`);
  }
  const selectionParticipation = input.selectionParticipation === null
    || input.selectionParticipation === undefined
    || input.selectionParticipation === ""
    ? null
    : input.selectionParticipation;
  if (
    selectionParticipation !== null
    && (
      typeof selectionParticipation !== "string"
      || !selectionParticipations.has(
        selectionParticipation as AthletePassportSelectionParticipation,
      )
    )
  ) {
    throw new AthletePassportValidationError(
      `La participation de l’entrée ${index + 1} est invalide.`,
    );
  }
  const confirmedSelectionCount = input.confirmedSelectionCount === null
    || input.confirmedSelectionCount === undefined
    || input.confirmedSelectionCount === ""
    ? null
    : Number(input.confirmedSelectionCount);
  if (
    confirmedSelectionCount !== null
    && (
      !Number.isInteger(confirmedSelectionCount)
      || confirmedSelectionCount < 1
      || confirmedSelectionCount > 1000
    )
  ) {
    throw new AthletePassportValidationError(
      `Le nombre de sélections confirmées de l’entrée ${index + 1} est invalide.`,
    );
  }

  const honour: AthletePassportHonour = {
    id: readText(input.id, `L’identifiant de l’entrée ${index + 1}`, 100, true),
    kind: kind as AthletePassportHonourKind,
    period: readText(input.period, `L’année ou saison de l’entrée ${index + 1}`, 40),
    teamSelection: readText(
      input.teamSelection,
      `L’équipe ou sélection de l’entrée ${index + 1}`,
      200,
    ),
    category: readText(input.category, `La catégorie de l’entrée ${index + 1}`, 80),
    competition: readText(
      input.competition,
      `La compétition de l’entrée ${index + 1}`,
      200,
    ),
    fact: readText(input.fact, `Le fait précis de l’entrée ${index + 1}`, 600),
    source: readText(input.source, `La source de l’entrée ${index + 1}`, 500),
    status,
    selectionParticipation:
      selectionParticipation as AthletePassportSelectionParticipation | null,
    confirmedSelectionCount,
    sourceDistinctionId: readNullableText(
      input.sourceDistinctionId,
      `La distinction source de l’entrée ${index + 1}`,
      100,
    ),
  };

  if (honour.kind !== "selection") {
    if (honour.selectionParticipation !== null || honour.confirmedSelectionCount !== null) {
      throw new AthletePassportValidationError(
        `La participation est réservée aux sélections pour l’entrée ${index + 1}.`,
      );
    }
  } else {
    if (honour.status === "validated" && honour.selectionParticipation === null) {
      throw new AthletePassportValidationError(
        `La convocation ou participation de l’entrée ${index + 1} doit être précisée.`,
      );
    }
    if (
      honour.selectionParticipation !== "participated"
      && honour.confirmedSelectionCount !== null
    ) {
      throw new AthletePassportValidationError(
        `Un nombre de sélections exige une participation effective pour l’entrée ${index + 1}.`,
      );
    }
  }

  if (honour.status === "validated") {
    const required = [
      honour.period,
      honour.teamSelection,
      honour.category,
      honour.competition,
      honour.fact,
      honour.source,
    ];
    if (required.some((field) => !field)) {
      throw new AthletePassportValidationError(
        `Tous les champs de l’entrée validée ${index + 1} sont obligatoires.`,
      );
    }
  }
  return honour;
};

export const validateAthletePassportHonours = (
  value: unknown,
): AthletePassportHonour[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new AthletePassportValidationError("Les sélections et le palmarès sont invalides.");
  }
  if (value.length > 100) {
    throw new AthletePassportValidationError(
      "Le Player Passport ne peut pas contenir plus de 100 entrées de palmarès.",
    );
  }
  const honours = value.map(validateHonour);
  if (new Set(honours.map((honour) => honour.id)).size !== honours.length) {
    throw new AthletePassportValidationError("Deux entrées de palmarès ont le même identifiant.");
  }
  const sourceIds = honours.flatMap((honour) =>
    honour.sourceDistinctionId ? [honour.sourceDistinctionId] : []);
  if (new Set(sourceIds).size !== sourceIds.length) {
    throw new AthletePassportValidationError(
      "Une distinction existante ne peut être réutilisée qu’une seule fois.",
    );
  }
  return honours;
};

export const validateAthletePassportGallery = (
  value: unknown,
): AthletePassportGalleryItem[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new AthletePassportValidationError("La sélection d’images est invalide.");
  }
  if (value.length > 6) {
    throw new AthletePassportValidationError(
      "Le Player Passport ne peut pas contenir plus de 6 photos.",
    );
  }
  const gallery = value.map((item, index): AthletePassportGalleryItem => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new AthletePassportValidationError(`La photo ${index + 1} est invalide.`);
    }
    const input = item as Record<string, unknown>;
    const url = readUrl(input.url, `L’URL de la photo ${index + 1}`);
    const legacyVisualId = input.visualId === undefined
      ? ""
      : readText(input.visualId, `L’identifiant de la photo ${index + 1}`, 2_048);
    return {
      visualId: stableMediaIdentifier(legacyVisualId, url),
      url,
      caption: readText(input.caption, `La légende de la photo ${index + 1}`, 300),
      credit: readText(input.credit, `Le crédit de la photo ${index + 1}`, 200),
    };
  });
  if (new Set(gallery.map((item) => item.visualId)).size !== gallery.length) {
    throw new AthletePassportValidationError(
      "Une même photo ne peut être sélectionnée qu’une seule fois.",
    );
  }
  return gallery;
};

export const validateAthletePassportSportingProject = (
  value: unknown,
): AthletePassportSportingProject => {
  if (value === undefined) {
    return {
      availability: "",
      soughtProjects: "",
      education: "",
      diploma: "",
      languages: "",
      source: "",
      confirmedAt: null,
    };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AthletePassportValidationError("Le projet sportif est invalide.");
  }
  const input = value as Record<string, unknown>;
  const confirmedAt = readNullableText(
    input.confirmedAt,
    "La date de confirmation du projet sportif",
    10,
  );
  const confirmedAtTime = confirmedAt === null
    ? Number.NaN
    : Date.parse(`${confirmedAt}T00:00:00.000Z`);
  if (
    confirmedAt !== null
    && (
      !/^\d{4}-\d{2}-\d{2}$/.test(confirmedAt)
      || Number.isNaN(confirmedAtTime)
      || new Date(confirmedAtTime).toISOString().slice(0, 10) !== confirmedAt
    )
  ) {
    throw new AthletePassportValidationError(
      "La date de confirmation du projet sportif est invalide.",
    );
  }
  return {
    availability: readText(input.availability ?? "", "La disponibilité", 200),
    soughtProjects: readText(input.soughtProjects ?? "", "Les projets recherchés", 1500),
    education: readText(input.education ?? "", "La formation", 500),
    diploma: readText(input.diploma ?? "", "Le diplôme", 500),
    languages: readText(input.languages ?? "", "Les langues", 500),
    source: readText(input.source ?? "", "La source du projet sportif", 500),
    confirmedAt,
  };
};

const readMeasurementCm = (value: unknown, label: string): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const measurement = Number(value);
  if (!Number.isInteger(measurement) || measurement < 50 || measurement > 400) {
    throw new AthletePassportValidationError(
      `${label} doit être un nombre entier compris entre 50 et 400 cm.`,
    );
  }
  return measurement;
};

const readWeightKg = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const weight = Number(value);
  if (!Number.isFinite(weight) || weight < 20 || weight > 300) {
    throw new AthletePassportValidationError(
      "Le poids doit être compris entre 20 et 300 kg.",
    );
  }
  return Math.round(weight * 10) / 10;
};

export const validateAthletePassportData = (value: unknown): AthletePassportData => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AthletePassportValidationError("Les données du Player Passport sont invalides.");
  }
  const input = value as Record<string, unknown>;
  const portraitUrl = input.portraitUrl === null
    || input.portraitUrl === undefined
    || input.portraitUrl === ""
    ? null
    : readUrl(input.portraitUrl, "La référence du portrait");

  return {
    athleteName: readText(input.athleteName, "L’identité sportive", 160, true),
    sport: readText(input.sport, "Le sport", 160),
    clubTeam: readText(input.clubTeam, "Le club ou l’équipe", 200),
    team: readText(input.team ?? "", "L’équipe", 200),
    competition: readText(input.competition ?? "", "La compétition", 200),
    positionDiscipline: readText(input.positionDiscipline, "Le poste ou la discipline", 200),
    shortPresentation: readText(input.shortPresentation, "La présentation courte", 1200),
    biography: readText(input.biography ?? "", "La biographie", 4000),
    strengths: readStringList(input.strengths, "Le point fort", 20, 160),
    birthDate: readDate(input.birthDate, "La date de naissance"),
    nationalities: validateNationalities(input.nationalities),
    heightCm: readMeasurementCm(input.heightCm, "La taille"),
    weightKg: readWeightKg(input.weightKg),
    portraitUrl,
    honours: validateAthletePassportHonours(input.honours),
    gallery: validateAthletePassportGallery(input.gallery),
    mediaLinks: validateMediaLinks(input.mediaLinks),
    declaredCareer: validateDeclaredCareer(input.declaredCareer),
    declaredSeasons: validateDeclaredSeasons(input.declaredSeasons),
    sportingProject: validateAthletePassportSportingProject(input.sportingProject),
    wingspanCm: readMeasurementCm(input.wingspanCm, "L’envergure"),
    standingReachCm: readMeasurementCm(input.standingReachCm, "La portée debout"),
  };
};

export const validateExpectedPassportVersion = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || Number(value) < 1) {
    throw new AthletePassportValidationError("La version du Player Passport est invalide.");
  }
  return Number(value);
};
