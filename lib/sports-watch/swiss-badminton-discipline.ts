export type SwissBadmintonDiscipline = "simple" | "double" | "mixte";

const normalizeLabel = (value: string): string => value
  .trim()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleUpperCase("fr")
  .replace(/[–—/.:]+/g, " ")
  .replace(/-+/g, " ")
  .replace(/\s+/g, " ");

const ageCategory = "U(?:9|10|11|12|13|14|15|16|17|18|19)";
const series = "(?:SERIE|SERIES|CATEGORIE|CATEGORY|KLASSE|CLASS)\\s*[A-Z0-9]+";
const level = "(?:ELITE|ACTIF|AKTIV)";
const division = "(?:[1-9]\\d*|[A-Z])";
const suffixPattern = new RegExp(
  `^(?:${ageCategory}(?:\\s+${division})?|${series}(?:\\s+${division})?|${level}(?:\\s+${division})?|${division})$`,
  "i",
);

const shortCodes: Array<[SwissBadmintonDiscipline, string[]]> = [
  ["simple", ["SM", "SD", "HE", "DE", "MS", "WS", "SH", "SF"]],
  ["mixte", ["DX", "MX", "XD"]],
  ["double", ["DM", "DD", "HD", "MD", "WD", "DH", "DF"]],
];

const longLabels: Array<[SwissBadmintonDiscipline, string[]]> = [
  ["simple", [
    "SIMPLE HOMMES",
    "SIMPLE DAMES",
    "MEN S SINGLES",
    "WOMEN S SINGLES",
  ]],
  ["mixte", ["DOUBLE MIXTE", "MIXTE", "MIXED DOUBLES"]],
  ["double", [
    "DOUBLE HOMMES",
    "DOUBLE DAMES",
    "MEN S DOUBLES",
    "WOMEN S DOUBLES",
  ]],
];

const disciplineFromShortCode = (
  label: string,
): SwissBadmintonDiscipline | null => {
  for (const [discipline, codes] of shortCodes) {
    for (const code of codes) {
      if (label === code) return discipline;
      if (label.startsWith(`${code} `) && suffixPattern.test(label.slice(code.length + 1))) {
        return discipline;
      }
      const compactSuffix = label.slice(code.length);
      if (
        label.startsWith(code)
        && compactSuffix
        && new RegExp(`^(?:${ageCategory}|[1-9]\\d*)$`, "i").test(compactSuffix)
      ) {
        return discipline;
      }
    }
  }
  return null;
};

export const readSwissBadmintonDiscipline = (
  eventCode: string,
): SwissBadmintonDiscipline | null => {
  const label = normalizeLabel(eventCode)
    .replace(/\bMEN['’]S\b/g, "MEN S")
    .replace(/\bWOMEN['’]S\b/g, "WOMEN S");
  const shortCodeDiscipline = disciplineFromShortCode(label);
  if (shortCodeDiscipline) return shortCodeDiscipline;

  for (const [discipline, labels] of longLabels) {
    for (const base of labels) {
      if (label === base) return discipline;
      if (label.startsWith(`${base} `) && suffixPattern.test(label.slice(base.length + 1))) {
        return discipline;
      }
    }
  }
  return null;
};
