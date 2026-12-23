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

export type AthletePassportGalleryItem = {
  visualId: string;
  url: string;
  caption: string;
  credit: string;
};

export type AthletePassportVisualOption = {
  id: string;
  url: string;
  label: string;
  source: "crm" | "story_studio";
  width: number | null;
  height: number | null;
};

export type AthletePassportSportingProject = {
  availability: string;
  soughtProjects: string;
  education: string;
  diploma: string;
  languages: string;
  source: string;
  confirmedAt: string | null;
};

export type AthletePassportNationality = {
  countryCode: string | null;
  countryName: string;
};

export type AthletePassportDeclaredCareerEntry = {
  id: string;
  season: string;
  club: string;
  team: string;
  competition: string;
  role: string;
  summary: string;
  provenance: "agency_declared";
};

export type AthletePassportDeclaredMetric = {
  id: string;
  label: string;
  value: string;
};

export type AthletePassportDeclaredSeason = {
  id: string;
  season: string;
  club: string;
  team: string;
  competition: string;
  metrics: AthletePassportDeclaredMetric[];
  source: string;
  confirmedAt: string | null;
  provenance: "agency_declared";
};

export type AthletePassportMediaLink = {
  id: string;
  kind: "highlight" | "full_match" | "other_video" | "video";
  label: string;
  url: string;
  description?: string;
  eventDate?: string | null;
  opponent?: string;
  competition?: string;
  thumbnailUrl?: string | null;
  isPrimary?: boolean;
  provenance: "agency_declared";
};

export type AthletePassportCrmProjectReference = {
  objective: string;
  longTerm: string;
  desiredAreas: string;
  heightWeight: string;
  birthDate: string;
  nationalities?: AthletePassportNationality[];
};

export type AthletePassportData = {
  athleteName: string;
  sport: string;
  clubTeam: string;
  team?: string;
  competition?: string;
  positionDiscipline: string;
  shortPresentation: string;
  biography?: string;
  strengths?: string[];
  birthDate?: string | null;
  nationalities?: AthletePassportNationality[];
  heightCm?: number | null;
  weightKg?: number | null;
  portraitUrl: string | null;
  honours: AthletePassportHonour[];
  gallery: AthletePassportGalleryItem[];
  mediaLinks?: AthletePassportMediaLink[];
  declaredCareer?: AthletePassportDeclaredCareerEntry[];
  declaredSeasons?: AthletePassportDeclaredSeason[];
  sportingProject: AthletePassportSportingProject;
  wingspanCm: number | null;
  standingReachCm: number | null;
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

export type AthletePassportBadmintonDiscipline = "simple" | "double" | "mixte";

export type AthletePassportBadmintonMatch = {
  id: string;
  discipline: AthletePassportBadmintonDiscipline;
  eventDate: string | null;
  tableau: string;
  round: string | null;
  partner: string | null;
  opponents: string;
  outcome: "victory" | "defeat" | "forfeit" | "retirement" | "unknown";
  outcomeLabel: string;
  athleteScore: string;
  explicitRanking: number | null;
  verificationStatus: "verified" | "unverified" | "disputed";
  sourceUrl: string;
};

export type AthletePassportBadmintonDisciplineGroup = {
  discipline: AthletePassportBadmintonDiscipline;
  matches: AthletePassportBadmintonMatch[];
};

export type AthletePassportBadmintonTournament = {
  id: string;
  title: string;
  eventDateFrom: string | null;
  eventDateTo: string | null;
  sourceName: string;
  sourceUrl: string;
  coverage: "collected_matches";
  coverageNote: string;
  unstructuredResultCount: number;
  disciplines: AthletePassportBadmintonDisciplineGroup[];
};

export type AthletePassportBadmintonRankingFamily = "national" | "junior";
export type AthletePassportBadmintonCoverage = "complete" | "partial" | "unknown";
export type AthletePassportBadmintonSourceKind = "manual" | "official_api";

export type AthletePassportBadmintonProvenance = {
  sourceKind: AthletePassportBadmintonSourceKind;
  sourceName: string;
  sourceUrl: string;
  observedAt: string;
  coverage: AthletePassportBadmintonCoverage;
  coverageNote: string;
};

export type AthletePassportBadmintonRankingSnapshot = {
  id: string;
  family: AthletePassportBadmintonRankingFamily;
  discipline: AthletePassportBadmintonDiscipline;
  publicationId: string;
  week: number;
  year: number;
  rank: number | null;
  points: number | null;
  level: string | null;
  resultCount: number | null;
  provenance: AthletePassportBadmintonProvenance;
  version: number;
};

export type AthletePassportBadmintonInterclubMatch = {
  id: string;
  officialMatchId: string;
  eventDate: string | null;
  discipline: AthletePassportBadmintonDiscipline;
  partner: string | null;
  opponents: string;
  outcome: AthletePassportBadmintonMatch["outcome"];
  athleteScore: string;
  setsWon: number | null;
  setsLost: number | null;
  provenance: AthletePassportBadmintonProvenance;
  version: number;
};

export type AthletePassportBadmintonInterclubSeason = {
  id: string;
  season: string;
  club: string;
  team: string;
  division: string;
  matches: AthletePassportBadmintonInterclubMatch[];
  provenance: AthletePassportBadmintonProvenance;
  version: number;
};

export type AthletePassportBadmintonDocumentedHonour = {
  id: string;
  year: number;
  kind: "winner" | "finalist";
  tournament: string;
  event: string;
  provenance: AthletePassportBadmintonProvenance;
  version: number;
};

export type AthletePassportBadmintonData = {
  rankings: AthletePassportBadmintonRankingSnapshot[];
  interclubs: AthletePassportBadmintonInterclubSeason[];
  documentedHonours: AthletePassportBadmintonDocumentedHonour[];
};

export type AthletePassportBadmintonImportPayload = {
  source: AthletePassportBadmintonProvenance;
  rankings: Array<Omit<AthletePassportBadmintonRankingSnapshot, "id" | "provenance" | "version">>;
  interclubs: Array<
    Omit<AthletePassportBadmintonInterclubSeason, "id" | "matches" | "provenance" | "version"> & {
      matches: Array<
        Omit<AthletePassportBadmintonInterclubMatch, "id" | "provenance" | "version">
      >;
    }
  >;
  documentedHonours: Array<
    Omit<AthletePassportBadmintonDocumentedHonour, "id" | "provenance" | "version">
  >;
};

export type AthletePassportBadmintonImportPreview = {
  fingerprint: string;
  payload: AthletePassportBadmintonImportPayload;
  counts: {
    rankings: number;
    interclubSeasons: number;
    interclubMatches: number;
    documentedHonours: number;
  };
  warnings: string[];
};

export type AthletePassportFootballEvidenceLevel =
  | "declared"
  | "verified"
  | "official";
export type AthletePassportFootballSourceKind =
  | "manual"
  | "asf_api"
  | "aff_api"
  | "footstats_api";
export type AthletePassportFootballCoverage =
  | "complete"
  | "partial"
  | "unknown";
export type AthletePassportFootballCompetitionKind =
  | "league"
  | "cup"
  | "friendly"
  | "other";
export type AthletePassportFootballPosition =
  | "goalkeeper"
  | "right_back"
  | "centre_back"
  | "left_back"
  | "defensive_midfielder"
  | "central_midfielder"
  | "attacking_midfielder"
  | "right_winger"
  | "left_winger"
  | "second_striker"
  | "striker";
export type AthletePassportFootballPresenceStatus =
  | "roster_only"
  | "match_sheet"
  | "unused_substitute"
  | "starter"
  | "substitute_entered"
  | "participation_unknown";

export type AthletePassportFootballProvenance = {
  sourceKind: AthletePassportFootballSourceKind;
  sourceName: string;
  sourceUrl: string;
  observedAt: string;
  evidenceLevel: AthletePassportFootballEvidenceLevel;
  coverage: AthletePassportFootballCoverage;
  coverageNote: string;
};

export type AthletePassportFootballProfile = {
  birthDate: string | null;
  nationalities: AthletePassportNationality[];
  heightCm: number | null;
  weightKg: number | null;
  shirtNumber: number | null;
  club: string;
  team: string;
  division: string;
  strongFoot: "left" | "right" | "both" | null;
  primaryPosition: AthletePassportFootballPosition | null;
  secondaryPositions: AthletePassportFootballPosition[];
  sportingPresentation: string;
  qualities: string[];
  project: string;
  languages: string[];
  education: string;
  videoLinks: Array<{ label: string; url: string }>;
};

export type AthletePassportFootballAvailability = {
  contractStatus: "under_contract" | "free_agent" | "amateur" | "unknown" | null;
  availableFrom: string | null;
  soughtLevel: string;
  mobility: string;
  soughtRegions: string[];
  soughtCountries: string[];
  openToTrials: boolean | null;
  representation: string;
  contactAuthorized: boolean | null;
};

export type AthletePassportFootballCareerPeriod = {
  id: string;
  club: string;
  team: string;
  division: string;
  from: string | null;
  to: string | null;
};

export type AthletePassportFootballSeasonTotals = {
  appearances: number | null;
  starts: number | null;
  minutes: number | null;
  goals: number | null;
  assists: number | null;
  yellowCards: number | null;
  redCards: number | null;
  goalsConceded: number | null;
  cleanSheets: number | null;
  saves: number | null;
  penaltiesSaved: number | null;
};

export type AthletePassportFootballSeason = {
  id: string;
  season: string;
  club: string;
  team: string;
  division: string;
  competition: string;
  competitionKind: AthletePassportFootballCompetitionKind;
  totals: AthletePassportFootballSeasonTotals;
  totalsCoverage: AthletePassportFootballCoverage;
  minutesCoverage: AthletePassportFootballCoverage;
};

export type AthletePassportFootballMatch = {
  id: string;
  seasonId: string;
  officialMatchId: string | null;
  eventDate: string | null;
  competition: string;
  competitionKind: AthletePassportFootballCompetitionKind;
  team: string;
  opponent: string;
  score: string;
  presenceStatus: AthletePassportFootballPresenceStatus;
  starter: boolean | null;
  entryMinute: number | null;
  exitMinute: number | null;
  minutes: number | null;
  goals: number | null;
  assists: number | null;
  yellowCards: number | null;
  redCards: number | null;
  goalsConceded: number | null;
  cleanSheet: boolean | null;
  saves: number | null;
  penaltiesSaved: number | null;
};

export type AthletePassportFootballDocumentedHonour = {
  id: string;
  period: string;
  kind: "title" | "final" | "promotion" | "selection" | "distinction";
  competition: string;
  team: string;
  fact: string;
};

export type AthletePassportFootballHighlight = {
  id: string;
  label: string;
  url: string;
};

export type AthletePassportFootballData = {
  source: AthletePassportFootballProvenance | null;
  profile: AthletePassportFootballProfile | null;
  availability: AthletePassportFootballAvailability | null;
  career: AthletePassportFootballCareerPeriod[];
  seasons: AthletePassportFootballSeason[];
  matches: AthletePassportFootballMatch[];
  documentedHonours: AthletePassportFootballDocumentedHonour[];
  highlights: AthletePassportFootballHighlight[];
  version: number | null;
};

export type AthletePassportFootballImportPayload = {
  source: AthletePassportFootballProvenance;
  profile: AthletePassportFootballProfile | null;
  availability: AthletePassportFootballAvailability | null;
  career: AthletePassportFootballCareerPeriod[];
  seasons: AthletePassportFootballSeason[];
  matches: AthletePassportFootballMatch[];
  documentedHonours: AthletePassportFootballDocumentedHonour[];
  highlights: AthletePassportFootballHighlight[];
};

export type AthletePassportFootballImportPreview = {
  fingerprint: string;
  payload: AthletePassportFootballImportPayload;
  counts: {
    careerPeriods: number;
    seasons: number;
    matches: number;
    documentedHonours: number;
    highlights: number;
  };
  warnings: string[];
};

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
  twoPoints?: AthletePassportBasketballCareerValue | null;
  threePoints?: AthletePassportBasketballCareerValue | null;
  freeThrows?: AthletePassportBasketballCareerValue | null;
};

export type AthletePassportBasketballCareerGame = {
  gameId: string;
  date: string | null;
  opponent: string;
  side: "home" | "away" | "unknown";
  minutes?: number | null;
  points: number | null;
  rebounds?: number | null;
  assists?: number | null;
  steals?: number | null;
  blocks?: number | null;
  fieldGoalsMade?: number | null;
  fieldGoalsAttempted?: number | null;
  twoPointsMade?: number | null;
  twoPointsAttempted?: number | null;
  threePointsMade?: number | null;
  threePointsAttempted?: number | null;
  freeThrowsMade?: number | null;
  freeThrowsAttempted?: number | null;
};

export type AthletePassportBasketballCareerGameDetails = {
  establishedParticipationCount: number;
  namedWithoutEstablishedParticipationCount: number;
  games: AthletePassportBasketballCareerGame[];
};

export type AthletePassportBasketballStats = {
  season: string;
  club: string;
  competition: string;
  officialSeasonId?: string;
  officialLeagueId?: string;
  officialTeamId?: string;
  sourceCoverage?: AthletePassportBasketballHistoricalCoverage;
  coverage: "official_season" | "documented_matches";
  coverageLabel: string;
  summary: string;
  stats: AthletePassportBasketballStat[];
  career: AthletePassportBasketballCareerStats;
  gameDetails?: AthletePassportBasketballCareerGameDetails | null;
};

export type AthletePassportBasketballOfficialMetric = {
  total: number | null;
  average: number | null;
};

export type AthletePassportBasketballHistoricalPhase = {
  leagueHoldingId: string;
  name: string;
  officialGameCount: number;
  scheduledGameCount?: number;
  sourceScopeGameCount?: number | null;
};

export type AthletePassportBasketballHistoricalCoverage =
  | "verified"
  | "partial"
  | "unverified";

export type AthletePassportBasketballParticipationEvidence = {
  field:
    | "points"
    | "min"
    | "assists"
    | "blocks"
    | "reboundsTotal"
    | "recapturedBalles"
    | "twoPointsSuccess"
    | "threePointsSuccess"
    | "freeThrowPointsSuccess";
  value: number;
};

export type AthletePassportBasketballHistoricalGame = {
  gameId: string;
  seasonId: string;
  season: string;
  leagueId: string;
  competition: string;
  leagueHoldingId: string;
  teamId: string;
  team: string;
  date: string | null;
  opponentTeamId: string | null;
  opponent: string;
  side: "home" | "away" | "unknown";
  namedOnSheet: true;
  participationStatus: "established" | "not_established";
  participationEvidence: AthletePassportBasketballParticipationEvidence | null;
  minutes?: number | null;
  points: number | null;
  rebounds?: number | null;
  assists?: number | null;
  steals?: number | null;
  blocks?: number | null;
  fieldGoalsMade?: number | null;
  fieldGoalsAttempted?: number | null;
  twoPointsMade?: number | null;
  twoPointsAttempted?: number | null;
  threePointsMade?: number | null;
  threePointsAttempted?: number | null;
  freeThrowsMade?: number | null;
  freeThrowsAttempted?: number | null;
};

export type AthletePassportBasketballHistoricalSummary = {
  seasonId: string;
  season: string;
  leagueId: string;
  competition: string;
  teamId: string;
  team: string;
  officialGameCount: number;
  scheduledGameCount?: number;
  sourceScopeGameCount?: number | null;
  namedSheetCount: number;
  establishedParticipationCount: number;
  sourceCoverage?: AthletePassportBasketballHistoricalCoverage;
  phases: AthletePassportBasketballHistoricalPhase[];
  games?: AthletePassportBasketballHistoricalGame[] | null;
  metrics: {
    minutes: AthletePassportBasketballOfficialMetric;
    points: AthletePassportBasketballOfficialMetric;
    rebounds: AthletePassportBasketballOfficialMetric;
    assists: AthletePassportBasketballOfficialMetric;
    steals: AthletePassportBasketballOfficialMetric;
    blocks: AthletePassportBasketballOfficialMetric;
    fieldGoalsMade: AthletePassportBasketballOfficialMetric;
    fieldGoalsAttempted: AthletePassportBasketballOfficialMetric;
    twoPointsMade?: AthletePassportBasketballOfficialMetric;
    twoPointsAttempted?: AthletePassportBasketballOfficialMetric;
    threePointsMade?: AthletePassportBasketballOfficialMetric;
    threePointsAttempted?: AthletePassportBasketballOfficialMetric;
    freeThrowsMade?: AthletePassportBasketballOfficialMetric;
    freeThrowsAttempted?: AthletePassportBasketballOfficialMetric;
  };
};

export type AthletePassportBasketballHistoricalPreview = {
  sourceUrl: string;
  officialPersonId: string;
  officialName: string;
  birthYear: string | null;
  summaries: AthletePassportBasketballHistoricalSummary[];
  inspectedGameIds?: string[];
  collectedAt: string;
};

export type AthletePassportBasketballOfficialBinding = {
  officialPersonId: string;
  officialName: string;
  confirmedAt: string;
};

export type AthletePassportRefreshState = {
  sourceKey: "swiss-badminton" | "swiss-basketball";
  status: "idle" | "running" | "failed";
  lastAttemptAt: string | null;
  lastSuccessfulAt: string | null;
  coverage: "complete" | "partial" | "unverified" | null;
  createdCount: number;
  correctedCount: number;
  error: string | null;
};
