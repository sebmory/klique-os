export type AthletePassportData = {
  athleteName: string;
  sport: string;
  clubTeam: string;
  positionDiscipline: string;
  shortPresentation: string;
  portraitUrl: string | null;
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

export type AthletePassportBasketballStats = {
  season: string;
  competition: string;
  coverage: "documented_matches";
  summary: string;
  stats: AthletePassportBasketballStat[];
};
