import type { DeclaredMetricMeasure } from "./declared-performance";

export const formatStatisticNumber = (
  value: number,
  options: { signed?: boolean; maximumFractionDigits?: number } = {},
): string => new Intl.NumberFormat("fr-CH", {
  useGrouping: false,
  maximumFractionDigits: options.maximumFractionDigits ?? 2,
  signDisplay: options.signed ? "exceptZero" : "auto",
}).format(value);

export const formatStatisticValue = (
  value: string,
  measure: DeclaredMetricMeasure,
): string => {
  const trimmed = value.trim();
  const numeric = trimmed.replace(/[\s\u00a0']/g, "").replace(/%$/, "").replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(numeric)) return trimmed;
  const parsed = Number(numeric);
  if (!Number.isFinite(parsed)) return trimmed;
  const result = formatStatisticNumber(parsed, {
    maximumFractionDigits: measure === "total" && Number.isInteger(parsed) ? 0 : 2,
  });
  return /%\s*$/.test(trimmed) ? `${result} %` : result;
};
