export type AthletePassportHonourKind =
  | "selection"
  | "team_title"
  | "individual_distinction";

export type AthletePassportSelectionParticipation =
  | "callup"
  | "participated";

export type AthletePassportHonour = {
  id: string;
  kind: AthletePassportHonourKind;
  period: string;
  teamSelection: string;
  category: string;
  competition: string;
  fact: string;
  source: string;
  status: "draft" | "validated";
  selectionParticipation: AthletePassportSelectionParticipation | null;
  confirmedSelectionCount: number | null;
  sourceDistinctionId: string | null;
};

export type AthletePassportExistingDistinction = {
  id: string;
  type: string;
  awardMonth: number;
  awardYear: number;
  description: string | null;
};

export type AthletePassportData = {
  athleteName: string;
  sport: string;
  clubTeam: string;
  positionDiscipline: string;
  shortPresentation: string;
  portraitUrl: string | null;
  honours: AthletePassportHonour[];
};

export type AthletePassportRecord = {
  id: string;
  workspaceId: string;
  athleteId: string;
  status: "draft";
  visibility: "private";
  data: AthletePassportData;
  version: number;
  createdByClerkUserId: string;
  updatedByClerkUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type AthletePassportPrivateDto = Pick<
  AthletePassportRecord,
  "id" | "status" | "visibility" | "data" | "version" | "createdAt" | "updatedAt"
>;

export type AthletePassportBasketballStatKey =
  | "gamesPlayed"
  | "minutesPerGame"
  | "pointsPerGame"
  | "reboundsPerGame"
  | "assistsPerGame";

export type AthletePassportBasketballStat = {
  key: AthletePassportBasketballStatKey;
  label: string;
  value: string;
};

export type AthletePassportBasketballCareerValue = {
  total: string;
  average: string | null;
};

export type AthletePassportBasketballCareerStats = {
  games: number;
  minutes: AthletePassportBasketballCareerValue | null;
  points: AthletePassportBasketballCareerValue | null;
  rebounds: AthletePassportBasketballCareerValue | null;
  assists: AthletePassportBasketballCareerValue | null;
  steals: AthletePassportBasketballCareerValue | null;
  blocks: AthletePassportBasketballCareerValue | null;
  fieldGoals: AthletePassportBasketballCareerValue | null;
};

export type AthletePassportBasketballStats = {
  season: string;
  club: string;
  competition: string;
  coverage: "official_season" | "documented_matches";
  coverageLabel: string;
  summary: string;
  stats: AthletePassportBasketballStat[];
  career: AthletePassportBasketballCareerStats;
};
