import type {
  AthletePassportData,
  AthletePassportGalleryItem,
  AthletePassportHonour,
  AthletePassportHonourKind,
  AthletePassportSelectionParticipation,
  AthletePassportSportingProject,
} from "@/types/athlete-passport";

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
    const url = readText(input.url, `L’URL de la photo ${index + 1}`, 2048, true);
    try {
      if (new URL(url).protocol !== "https:") throw new Error("invalid protocol");
    } catch {
      throw new AthletePassportValidationError(
        `L’URL de la photo ${index + 1} doit être une URL HTTPS valide.`,
      );
    }
    return {
      visualId: readText(
        input.visualId,
        `L’identifiant de la photo ${index + 1}`,
        150,
        true,
      ),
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

export const validateAthletePassportData = (value: unknown): AthletePassportData => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AthletePassportValidationError("Les données du Player Passport sont invalides.");
  }
  const input = value as Record<string, unknown>;
  const portraitUrl = input.portraitUrl === null || input.portraitUrl === ""
    ? null
    : readText(input.portraitUrl, "La référence du portrait", 2048);

  return {
    athleteName: readText(input.athleteName, "L’identité sportive", 160, true),
    sport: readText(input.sport, "Le sport", 160),
    clubTeam: readText(input.clubTeam, "Le club ou l’équipe", 200),
    positionDiscipline: readText(input.positionDiscipline, "Le poste ou la discipline", 200),
    shortPresentation: readText(input.shortPresentation, "La présentation courte", 1200),
    portraitUrl,
    honours: validateAthletePassportHonours(input.honours),
    gallery: validateAthletePassportGallery(input.gallery),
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
