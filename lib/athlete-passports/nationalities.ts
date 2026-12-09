import {
  AL,
  AT,
  AU,
  BA,
  BE,
  BG,
  BR,
  CA,
  CD,
  CH,
  CI,
  CM,
  CZ,
  DE,
  DK,
  DZ,
  ES,
  FI,
  FR,
  GB,
  GR,
  HR,
  IE,
  IT,
  MA,
  MK,
  MU,
  NL,
  NO,
  PL,
  PT,
  RO,
  RS,
  SE,
  SI,
  SK,
  SN,
  TN,
  TR,
  UA,
  US,
  XK,
} from "country-flag-icons/string/3x2";
import type { AthletePassportNationality } from "@/types/athlete-passport";

const countryDefinitions = {
  AL: { name: "Albanie", flagSvg: AL, aliases: ["albanie", "albanais", "albanaise"] },
  AT: { name: "Autriche", flagSvg: AT, aliases: ["autriche", "autrichien", "autrichienne"] },
  AU: { name: "Australie", flagSvg: AU, aliases: ["australie", "australien", "australienne"] },
  BA: { name: "Bosnie-Herzégovine", flagSvg: BA, aliases: ["bosnie", "bosnie-herzegovine", "bosnien", "bosnienne"] },
  BE: { name: "Belgique", flagSvg: BE, aliases: ["belgique", "belge"] },
  BG: { name: "Bulgarie", flagSvg: BG, aliases: ["bulgarie", "bulgare"] },
  BR: { name: "Brésil", flagSvg: BR, aliases: ["bresil", "bresilien", "bresilienne"] },
  CA: { name: "Canada", flagSvg: CA, aliases: ["canada", "canadien", "canadienne"] },
  CD: { name: "République démocratique du Congo", flagSvg: CD, aliases: ["rd congo", "rdc", "congo kinshasa", "congolais rdc", "congolaise rdc"] },
  CH: { name: "Suisse", flagSvg: CH, aliases: ["suisse", "suissesse", "helvetique"] },
  CI: { name: "Côte d’Ivoire", flagSvg: CI, aliases: ["cote d ivoire", "ivoirien", "ivoirienne"] },
  CM: { name: "Cameroun", flagSvg: CM, aliases: ["cameroun", "camerounais", "camerounaise"] },
  CZ: { name: "Tchéquie", flagSvg: CZ, aliases: ["tchequie", "republique tcheque", "tcheque"] },
  DE: { name: "Allemagne", flagSvg: DE, aliases: ["allemagne", "allemand", "allemande"] },
  DK: { name: "Danemark", flagSvg: DK, aliases: ["danemark", "danois", "danoise"] },
  DZ: { name: "Algérie", flagSvg: DZ, aliases: ["algerie", "algerien", "algerienne"] },
  ES: { name: "Espagne", flagSvg: ES, aliases: ["espagne", "espagnol", "espagnole"] },
  FI: { name: "Finlande", flagSvg: FI, aliases: ["finlande", "finlandais", "finlandaise"] },
  FR: { name: "France", flagSvg: FR, aliases: ["france", "francais", "francaise", "franco"] },
  GB: { name: "Royaume-Uni", flagSvg: GB, aliases: ["royaume uni", "britannique", "anglais", "anglaise"] },
  GR: { name: "Grèce", flagSvg: GR, aliases: ["grece", "grec", "grecque"] },
  HR: { name: "Croatie", flagSvg: HR, aliases: ["croatie", "croate"] },
  IE: { name: "Irlande", flagSvg: IE, aliases: ["irlande", "irlandais", "irlandaise"] },
  IT: { name: "Italie", flagSvg: IT, aliases: ["italie", "italien", "italienne"] },
  MA: { name: "Maroc", flagSvg: MA, aliases: ["maroc", "marocain", "marocaine"] },
  MK: { name: "Macédoine du Nord", flagSvg: MK, aliases: ["macedoine", "macedoine du nord", "macedonien", "macedonienne"] },
  MU: { name: "Maurice", flagSvg: MU, aliases: ["maurice", "mauricien", "mauricienne"] },
  NL: { name: "Pays-Bas", flagSvg: NL, aliases: ["pays bas", "neerlandais", "neerlandaise", "hollandais", "hollandaise"] },
  NO: { name: "Norvège", flagSvg: NO, aliases: ["norvege", "norvegien", "norvegienne"] },
  PL: { name: "Pologne", flagSvg: PL, aliases: ["pologne", "polonais", "polonaise"] },
  PT: { name: "Portugal", flagSvg: PT, aliases: ["portugal", "portugais", "portugaise"] },
  RO: { name: "Roumanie", flagSvg: RO, aliases: ["roumanie", "roumain", "roumaine"] },
  RS: { name: "Serbie", flagSvg: RS, aliases: ["serbie", "serbe"] },
  SE: { name: "Suède", flagSvg: SE, aliases: ["suede", "suedois", "suedoise"] },
  SI: { name: "Slovénie", flagSvg: SI, aliases: ["slovenie", "slovene"] },
  SK: { name: "Slovaquie", flagSvg: SK, aliases: ["slovaquie", "slovaque"] },
  SN: { name: "Sénégal", flagSvg: SN, aliases: ["senegal", "senegalais", "senegalaise"] },
  TN: { name: "Tunisie", flagSvg: TN, aliases: ["tunisie", "tunisien", "tunisienne"] },
  TR: { name: "Turquie", flagSvg: TR, aliases: ["turquie", "turc", "turque"] },
  UA: { name: "Ukraine", flagSvg: UA, aliases: ["ukraine", "ukrainien", "ukrainienne"] },
  US: { name: "États-Unis", flagSvg: US, aliases: ["etats unis", "usa", "americain", "americaine"] },
  XK: { name: "Kosovo", flagSvg: XK, aliases: ["kosovo", "kosovar"] },
} as const;

type SupportedCountryCode = keyof typeof countryDefinitions;

const normalize = (value: string): string => value
  .normalize("NFKD")
  .replace(/\p{Diacritic}/gu, "")
  .replace(/[’']/g, " ")
  .replace(/[-_]+/g, " ")
  .replace(/[^a-zA-Z0-9]+/g, " ")
  .trim()
  .toLowerCase();

const countryCodeByAlias = new Map<string, SupportedCountryCode>();
for (const [countryCode, definition] of Object.entries(countryDefinitions)) {
  countryCodeByAlias.set(normalize(countryCode), countryCode as SupportedCountryCode);
  countryCodeByAlias.set(normalize(definition.name), countryCode as SupportedCountryCode);
  definition.aliases.forEach((alias) => {
    countryCodeByAlias.set(normalize(alias), countryCode as SupportedCountryCode);
  });
}

const splitConfirmedNationalities = (value: string): string[] => value
  .replace(/\b(?:nationalit[eé]s?)\s*:\s*/gi, "")
  .split(/\s*(?:[,;/|]|\bet\b|&)\s*/i)
  .map((part) => part.trim())
  .filter(Boolean)
  .flatMap((part) => {
    if (countryCodeByAlias.has(normalize(part))) return [part];
    const hyphenated = part.split(/\s*-\s*/).filter(Boolean);
    return hyphenated.length > 1
      && hyphenated.every((candidate) => countryCodeByAlias.has(normalize(candidate)))
      ? hyphenated
      : [part];
  });

export const parseConfirmedNationalities = (value: unknown): AthletePassportNationality[] => {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return [];
  const nationalities: AthletePassportNationality[] = [];
  const seen = new Set<string>();
  for (const part of splitConfirmedNationalities(raw)) {
    const countryCode = countryCodeByAlias.get(normalize(part)) ?? null;
    const countryName = countryCode ? countryDefinitions[countryCode].name : part;
    const key = countryCode ?? normalize(countryName);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    nationalities.push({ countryCode, countryName });
  }
  return nationalities;
};

export const nationalityFlagSvg = (countryCode: string | null): string | null => {
  if (!countryCode || !(countryCode in countryDefinitions)) return null;
  return countryDefinitions[countryCode as SupportedCountryCode].flagSvg;
};
