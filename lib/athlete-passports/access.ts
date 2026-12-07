import {
  getCurrentAthleteMembership,
  type CurrentAthleteMembership,
} from "@/lib/athlete-memberships";
import {
  resolvePermanentAthleteFromGoogleSheets,
  type PermanentAthleteResolution,
} from "@/lib/google-sheets";

export type EligiblePassportAthlete = Extract<PermanentAthleteResolution, { status: "found" }> & {
  membership: CurrentAthleteMembership;
};

export type AthletePassportAccessErrorCode =
  | "athlete_not_found"
  | "permanent_id_missing"
  | "permanent_id_duplicate"
  | "membership_required";

export class AthletePassportAccessError extends Error {
  constructor(
    public readonly code: AthletePassportAccessErrorCode,
    message: string,
  ) {
    super(message);
  }
}

type AccessDependencies = {
  resolveAthlete: (athleteId: string) => Promise<PermanentAthleteResolution>;
  getMembership: typeof getCurrentAthleteMembership;
};

const defaultDependencies: AccessDependencies = {
  resolveAthlete: resolvePermanentAthleteFromGoogleSheets,
  getMembership: getCurrentAthleteMembership,
};

export const requireEligiblePassportAthlete = async (
  workspaceId: string,
  athleteId: string,
  dependencies: AccessDependencies = defaultDependencies,
): Promise<EligiblePassportAthlete> => {
  const resolution = await dependencies.resolveAthlete(athleteId);
  if (resolution.status === "not_found") {
    throw new AthletePassportAccessError(
      "athlete_not_found",
      "Fiche Athlète introuvable ou athleteId permanent absent dans Sheets.",
    );
  }
  if (resolution.status === "missing_permanent_id") {
    throw new AthletePassportAccessError(
      "permanent_id_missing",
      "Le Player Passport est bloqué : la fiche Sheets ne possède pas d’athleteId permanent.",
    );
  }
  if (resolution.status === "duplicate_permanent_id") {
    throw new AthletePassportAccessError(
      "permanent_id_duplicate",
      "Le Player Passport est bloqué : plusieurs fiches Sheets utilisent cet athleteId permanent.",
    );
  }

  const membership = await dependencies.getMembership({
    workspaceId,
    athleteId: resolution.athleteId,
    historical: {
      startDate: resolution.athlete.adhesionDate,
      athleteIndex: resolution.athleteIndex,
    },
  });
  if (!membership.isActive) {
    throw new AthletePassportAccessError(
      "membership_required",
      "Le Player Passport est réservé aux membres KLIQUE avec une adhésion active.",
    );
  }

  return { ...resolution, membership };
};
