import type { AthletePassportData } from "@/types/athlete-passport";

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
  };
};

export const validateExpectedPassportVersion = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || Number(value) < 1) {
    throw new AthletePassportValidationError("La version du Player Passport est invalide.");
  }
  return Number(value);
};
