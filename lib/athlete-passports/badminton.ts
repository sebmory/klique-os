import { buildSportsWatchTournamentGroups } from "@/lib/sports-watch/presentation";
import { PostgresSportsWatchRepository } from "@/lib/sports-watch/repository";
import type {
  AthletePassportBadmintonTournament,
} from "@/types/athlete-passport";
import type { SportsWatchCandidate } from "@/types/sports-watch";

const coverageNote = (unstructuredResultCount: number): string => {
  const base = "Matchs collectés uniquement ; le parcours complet du tournoi n’est pas attesté.";
  if (unstructuredResultCount === 0) return base;
  return `${base} ${unstructuredResultCount} résultat${
    unstructuredResultCount > 1 ? "s" : ""
  } collecté${unstructuredResultCount > 1 ? "s" : ""} n’${
    unstructuredResultCount > 1 ? "ont" : "a"
  } pas pu être structuré${unstructuredResultCount > 1 ? "s" : ""}.`;
};

export const buildAthletePassportBadmintonTournaments = (
  candidates: SportsWatchCandidate[],
): AthletePassportBadmintonTournament[] =>
  buildSportsWatchTournamentGroups(candidates, candidates)
    .filter((group) =>
      group.sourceName === "Swiss Badminton / Tournamentsoftware"
      && group.disciplines.length > 0)
    .map((group) => ({
      id: group.key,
      title: group.competitionName,
      eventDateFrom: group.eventDateFrom,
      eventDateTo: group.eventDateTo,
      sourceName: group.sourceName,
      sourceUrl: group.sourceUrl,
      coverage: "collected_matches" as const,
      coverageNote: coverageNote(group.unstructuredCount),
      unstructuredResultCount: group.unstructuredCount,
      disciplines: group.disciplines.map((discipline) => ({
        discipline: discipline.discipline,
        matches: discipline.matches
          .filter((match) => match.countedInSummary)
          .map((match) => ({
            id: match.candidate.id,
            discipline: match.discipline,
            eventDate: match.candidate.eventDateFrom,
            tableau: match.eventCode,
            round: match.round,
            partner: match.partner,
            opponents: match.opponents,
            outcome: match.outcome,
            outcomeLabel: match.outcomeLabel,
            athleteScore: match.athleteScore,
            explicitRanking: match.explicitRanking,
            verificationStatus: match.candidate.verificationStatus,
            sourceUrl: match.candidate.articleUrl,
          })),
      })),
    }));

export const loadAthletePassportBadmintonTournaments = async (
  workspaceId: string,
  athleteId: string,
): Promise<AthletePassportBadmintonTournament[]> => {
  const candidates = await PostgresSportsWatchRepository.getInterviewCandidates(
    workspaceId,
    athleteId,
  );
  return buildAthletePassportBadmintonTournaments(candidates);
};
