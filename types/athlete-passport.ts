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
