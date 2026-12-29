import {
  findDeclaredMetric,
  normalizeDeclaredSeasonMetric,
  sortDeclaredSeasons,
} from "@/lib/athlete-passports/declared-performance";
import type { AthletePassportMediaLink } from "@/types/athlete-passport";
import type {
  RecruitmentAthleteMedia,
  RecruitmentAthleteStatistic,
  RecruitmentAthleteSummary,
  RecruitmentDossierPublicAthlete,
} from "./recruitment-domain";

const seasonYear = (value: string): number =>
  Number(value.match(/\b(?:19|20)\d{2}\b/)?.[0] ?? 0);

const calculateAge = (
  birthDate: string | null | undefined,
  generatedAt: string,
): number | null => {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate.slice(0, 10)}T00:00:00.000Z`);
  const at = new Date(generatedAt);
  if (Number.isNaN(birth.getTime()) || Number.isNaN(at.getTime())) return null;
  let age = at.getUTCFullYear() - birth.getUTCFullYear();
  if (
    at.getUTCMonth() < birth.getUTCMonth()
    || (at.getUTCMonth() === birth.getUTCMonth() && at.getUTCDate() < birth.getUTCDate())
  ) age -= 1;
  return age >= 0 ? age : null;
};

const youtubeId = (value: string): string | null => {
  try {
    const url = new URL(value);
    if (url.hostname === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] ?? null;
    if (url.hostname.endsWith("youtube.com")) {
      if (url.pathname === "/watch") return url.searchParams.get("v");
      const match = url.pathname.match(/^\/(?:embed|shorts)\/([^/?]+)/);
      return match?.[1] ?? null;
    }
    return null;
  } catch {
    return null;
  }
};

const toMedia = (media: AthletePassportMediaLink): RecruitmentAthleteMedia | null => {
  if (!/^https?:\/\/\S+$/i.test(media.url)) return null;
  const videoId = youtubeId(media.url);
  return {
    label: media.label || "Vidéo",
    url: media.url,
    thumbnailUrl: media.thumbnailUrl || (videoId
      ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`
      : null),
    eventDate: media.eventDate || null,
    opponent: media.opponent || "",
    competition: media.competition || "",
    isYoutube: Boolean(videoId),
    youtubeId: videoId,
  };
};

const officialBasketballStatistics = (
  athlete: RecruitmentDossierPublicAthlete,
): {
  season: string;
  competition: string;
  club: string;
  team: string;
  stats: RecruitmentAthleteStatistic[];
} | null => {
  const basketball = [...athlete.passport.basketballStats]
    .sort((left, right) => seasonYear(right.season) - seasonYear(left.season))[0];
  if (!basketball) return null;
  return {
    season: basketball.season,
    competition: basketball.competition,
    club: basketball.club,
    team: "",
    stats: basketball.stats
      .filter((statistic) => statistic.value.trim())
      .map((statistic) => ({
        key: statistic.key,
        label: statistic.label,
        value: statistic.value,
        measure: /%/.test(statistic.value) ? "percentage"
          : /perGame|Average/i.test(statistic.key) ? "average"
            : /games/i.test(statistic.key) ? "total" : "value",
        provenance: "official",
        season: basketball.season,
        competition: basketball.competition,
      })),
  };
};

const officialFootballStatistics = (
  athlete: RecruitmentDossierPublicAthlete,
): { season: string; competition: string; club: string; team: string; stats: RecruitmentAthleteStatistic[] } | null => {
  const football = [...(athlete.passport.footballData?.seasons ?? [])]
    .sort((left, right) => seasonYear(right.season) - seasonYear(left.season))[0];
  if (!football) return null;
  const candidates: Array<[string, string, number | null]> = [
    ["appearances:total", "Matchs", football.totals.appearances],
    ["minutes:total", "Minutes", football.totals.minutes],
    ["goals:total", "Buts", football.totals.goals],
    ["assists:total", "Passes décisives", football.totals.assists],
  ];
  return {
    season: football.season,
    competition: football.competition || football.division,
    club: football.club,
    team: football.team,
    stats: candidates
      .filter((candidate): candidate is [string, string, number] => candidate[2] !== null)
      .map(([key, label, value]) => ({
        key,
        label,
        value: String(value),
        measure: "total",
        provenance: athlete.passport.footballData?.source?.evidenceLevel ?? "unknown",
        season: football.season,
        competition: football.competition || football.division,
      })),
  };
};

const declaredStatistics = (
  athlete: RecruitmentDossierPublicAthlete,
): {
  season: string;
  competition: string;
  club: string;
  team: string;
  stats: RecruitmentAthleteStatistic[];
} | null => {
  const data = athlete.passport.passport?.data;
  const season = sortDeclaredSeasons(data?.declaredSeasons ?? []).at(-1);
  if (!data || !season) return null;
  const definitions = new Map<string, ReturnType<typeof normalizeDeclaredSeasonMetric>>();
  for (const metric of season.metrics) {
    if (!metric.value.trim()) continue;
    const definition = normalizeDeclaredSeasonMetric(metric, season.metrics, data.sport);
    if (!definitions.has(definition.key)) definitions.set(definition.key, definition);
  }
  return {
    season: season.season,
    competition: season.competition,
    club: season.club,
    team: season.team,
    stats: [...definitions.values()]
      .sort((left, right) => left.priority - right.priority)
      .flatMap((definition) => {
        const metric = findDeclaredMetric(season.metrics, definition.key, data.sport);
        return metric ? [{
          key: definition.key,
          label: definition.label,
          value: metric.value,
          measure: definition.measure,
          provenance: "declared" as const,
          season: season.season,
          competition: season.competition,
        }] : [];
      }),
  };
};

export const buildRecruitmentAthleteSummary = (
  athlete: Omit<RecruitmentDossierPublicAthlete, "summary">,
  generatedAt: string,
): RecruitmentAthleteSummary => {
  const data = athlete.passport.passport?.data;
  const official = officialBasketballStatistics(athlete as RecruitmentDossierPublicAthlete)
    ?? officialFootballStatistics(athlete as RecruitmentDossierPublicAthlete);
  const declared = declaredStatistics(athlete as RecruitmentDossierPublicAthlete);
  const fallbackStatistics = (athlete.portfolio.keyStatistics ?? [])
    .filter((statistic) => statistic.value.trim())
    .map((statistic, index): RecruitmentAthleteStatistic => ({
      key: `portfolio-${index}`,
      label: statistic.label,
      value: statistic.value,
      measure: "value",
      provenance: athlete.portfolio.evidenceLevel,
    }));
  const statistics = [...(official?.stats ?? []), ...(declared?.stats ?? [])];
  const mediaEntries = (data?.mediaLinks ?? [])
    .map((item) => ({ media: toMedia(item), isPrimary: Boolean(item.isPrimary) }))
    .filter((item): item is { media: RecruitmentAthleteMedia; isPrimary: boolean } =>
      item.media !== null);
  const media = mediaEntries.map((item) => item.media);
  const primaryMedia = mediaEntries.find((item) => item.isPrimary)?.media ?? media[0] ?? null;
  return {
    portraitUrl: data?.portraitUrl || athlete.portfolio.portraitUrl,
    age: calculateAge(data?.birthDate ?? athlete.portfolio.birthDate, generatedAt),
    nationalities: data?.nationalities?.map((item) => item.countryName).filter(Boolean)
      ?? [athlete.portfolio.country].filter(Boolean),
    heightCm: data?.heightCm ?? athlete.portfolio.heightCm ?? null,
    weightKg: data?.weightKg ?? null,
    wingspanCm: data?.wingspanCm ?? null,
    position: data?.positionDiscipline || athlete.portfolio.positionDiscipline,
    club: official?.club || declared?.club || data?.clubTeam || athlete.portfolio.clubTeam,
    team: official?.team || declared?.team || data?.team || "",
    competition: official?.competition || declared?.competition || data?.competition || "",
    season: official?.season || declared?.season || "",
    availability: data?.sportingProject.availability || athlete.portfolio.availability,
    strengths: (data?.strengths ?? []).map((strength) => strength.trim()).filter(Boolean),
    statistics: statistics.length ? statistics : fallbackStatistics,
    primaryMedia,
    secondaryMedia: media.filter((item) => item !== primaryMedia),
  };
};
