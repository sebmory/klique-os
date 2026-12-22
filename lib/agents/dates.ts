const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/;

const pad = (value: number): string => String(value).padStart(2, "0");

const isCalendarDate = (value: string): boolean => {
  const match = isoDatePattern.exec(value);
  if (!match || match[0].length !== 10) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day, 12));
  return probe.getUTCFullYear() === year
    && probe.getUTCMonth() === month - 1
    && probe.getUTCDate() === day;
};

export const normalizeAgentDate = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "Invalid Date";
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  const candidate = raw.match(isoDatePattern)?.[0].slice(0, 10);
  return candidate && isCalendarDate(candidate) ? candidate : raw;
};

export const isValidAgentDate = (value: string | null): value is string =>
  Boolean(value && isCalendarDate(value));

export const formatAgentSwissDate = (value: string | null): string => {
  if (!value) return "À définir";
  const normalized = normalizeAgentDate(value);
  if (!isValidAgentDate(normalized)) return "Date invalide";
  return new Intl.DateTimeFormat("fr-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Zurich",
  }).format(new Date(`${normalized}T12:00:00.000Z`));
};

export const agentDateTimestamp = (
  value: string | null,
  endOfDay = false,
): number | null => {
  const normalized = normalizeAgentDate(value);
  if (!isValidAgentDate(normalized)) return null;
  return new Date(`${normalized}T${endOfDay ? "23:59:59.999" : "12:00:00.000"}Z`).getTime();
};

export const compareAgentDates = (left: string, right: string): number => {
  const leftTime = agentDateTimestamp(left);
  const rightTime = agentDateTimestamp(right);
  if (leftTime === null) return rightTime === null ? 0 : 1;
  if (rightTime === null) return -1;
  return leftTime - rightTime;
};

export const compareAgentDatesDescending = (left: string, right: string): number => {
  const leftTime = agentDateTimestamp(left);
  const rightTime = agentDateTimestamp(right);
  if (leftTime === null) return rightTime === null ? 0 : 1;
  if (rightTime === null) return -1;
  return rightTime - leftTime;
};
