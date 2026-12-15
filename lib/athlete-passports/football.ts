import {
  AthletePassportFootballHistoryRepository,
  emptyAthletePassportFootballData,
  isFootballHistorySchemaMissingError,
} from "@/lib/athlete-passports/football-history-repository";
import { loadConfiguredFootballFixture } from "@/lib/athlete-passports/football-local-fixture";
import type { AthletePassportFootballData } from "@/types/athlete-passport";

const normalizeSport = (value: string): string =>
  value.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("fr").trim();

export const isAssociationFootballSport = (value: string): boolean => {
  const sport = normalizeSport(value);
  if (!/\bfootball\b/.test(sport)) return false;
  if (/\b(?:americain|us|futsal)\b/.test(sport)) return false;
  return true;
};

export const loadAthletePassportFootballData = async (
  workspaceId: string,
  athleteId: string,
): Promise<AthletePassportFootballData> => {
  const fixture = loadConfiguredFootballFixture();
  if (fixture) return fixture;
  try {
    return await AthletePassportFootballHistoryRepository.list(workspaceId, athleteId);
  } catch (error) {
    if (isFootballHistorySchemaMissingError(error)) {
      return emptyAthletePassportFootballData();
    }
    throw error;
  }
};
