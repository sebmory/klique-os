import { NextResponse } from "next/server";
import { AthletePassportAccessError } from "@/lib/athlete-passports/access";
import { isAthletePassportSchemaMissingError } from "@/lib/athlete-passports/repository";
import { AthletePassportValidationError } from "@/lib/athlete-passports/validation";

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
} as const;

export const athletePassportPrivateJson = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: privateHeaders });

export const athletePassportErrorResponse = (error: unknown): NextResponse => {
  if (error instanceof AthletePassportValidationError || error instanceof SyntaxError) {
    return athletePassportPrivateJson({
      ok: false,
      code: "INVALID_ATHLETE_PASSPORT",
      error: error.message,
    }, 400);
  }
  if (error instanceof AthletePassportAccessError) {
    const status = error.code === "athlete_not_found" ? 404 : 409;
    return athletePassportPrivateJson({
      ok: false,
      code: error.code,
      error: error.message,
    }, status);
  }
  if (isAthletePassportSchemaMissingError(error)) {
    return athletePassportPrivateJson({
      ok: false,
      code: "ATHLETE_PASSPORT_SCHEMA_MISSING",
      error: "La migration Player Passport doit être appliquée à Neon avant utilisation.",
    }, 503);
  }
  return athletePassportPrivateJson({
    ok: false,
    code: "ATHLETE_PASSPORT_STORAGE_ERROR",
    error: "Le Player Passport privé est indisponible pour le moment.",
  }, 500);
};
