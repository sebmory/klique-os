const hashPart = (value: string, seed: number): string => {
  let hash = seed;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

export const stableMediaIdentifier = (
  value: string,
  fallbackUrl: string,
): string => {
  const candidate = value.trim();
  if (
    candidate
    && candidate.length <= 64
    && !candidate.startsWith("http://")
    && !candidate.startsWith("https://")
    && !candidate.includes("/")
  ) {
    return candidate;
  }
  const source = candidate || fallbackUrl.trim();
  return `visual-${hashPart(source, 2166136261)}${hashPart(source, 3335557771)}`;
};
