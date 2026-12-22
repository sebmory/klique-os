const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export const normalizeAgentUrl = (value: string): string => {
  const raw = value.trim();
  if (!raw) return "";
  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("Invalid agency URL");
  }
  if (
    !["http:", "https:"].includes(parsed.protocol)
    || !domainPattern.test(parsed.hostname)
    || parsed.username
    || parsed.password
  ) {
    throw new Error("Invalid agency URL");
  }
  return parsed.toString();
};
