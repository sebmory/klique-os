import { readFile } from "node:fs/promises";
import path from "node:path";
import { imageSize } from "image-size";
import sharp from "sharp";
import {
  MAX_VISUAL_BYTES,
  MAX_VISUAL_DIMENSION,
  MIN_VISUAL_DIMENSION,
  allowedVisualContentTypes,
} from "@/lib/athlete-visuals/service";
import { isAgentFixturesEnabled } from "./fixtures";
import { isTrustedRecruitmentVisualUrl } from "./recruitment-domain";

const fixtureVisualPrefix = "/agent-demo/";
const allowedRemoteContentTypes = new Set<string>(allowedVisualContentTypes);

const isTrustedPdfVisualUrl = (value: string): boolean => {
  if (isTrustedRecruitmentVisualUrl(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && url.hostname === "i.ytimg.com"
      && !url.port
      && !url.username
      && !url.password
      && !url.search
      && !url.hash
      && /^\/vi\/[A-Za-z0-9_-]{11}\/hqdefault\.jpg$/.test(url.pathname);
  } catch {
    return false;
  }
};

export type RecruitmentPdfVisualResult =
  | { status: "loaded"; bytes: Uint8Array }
  | { status: "fallback"; reason: "missing" | "untrusted" | "unavailable" | "invalid" };

type RecruitmentPdfVisualOptions = {
  width: number;
  height: number;
  fit: "cover" | "contain";
};

const readFixtureVisual = async (source: string): Promise<Uint8Array | null> => {
  if (!isAgentFixturesEnabled() || !source.startsWith(fixtureVisualPrefix)) return null;
  const fixtureRoot = path.resolve(process.cwd(), "public", "agent-demo");
  const candidate = path.resolve(process.cwd(), "public", source.slice(1));
  const relative = path.relative(fixtureRoot, candidate);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return new Uint8Array(await readFile(candidate));
};

const readRemoteVisual = async (source: string): Promise<Uint8Array | null> => {
  if (!isTrustedPdfVisualUrl(source)) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(source, {
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
      headers: { accept: "image/jpeg,image/png,image/webp" },
    });
    if (!response.ok || !isTrustedPdfVisualUrl(response.url)) return null;
    const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    const declaredLength = Number(response.headers.get("content-length") ?? "0");
    if (
      !allowedRemoteContentTypes.has(contentType)
      || (Number.isFinite(declaredLength) && declaredLength > MAX_VISUAL_BYTES)
    ) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.byteLength > 0 && bytes.byteLength <= MAX_VISUAL_BYTES ? bytes : null;
  } finally {
    clearTimeout(timeout);
  }
};

const validateDimensions = (bytes: Uint8Array): boolean => {
  try {
    const dimensions = imageSize(bytes);
    return Boolean(
      dimensions.width
      && dimensions.height
      && dimensions.width >= MIN_VISUAL_DIMENSION
      && dimensions.height >= MIN_VISUAL_DIMENSION
      && dimensions.width <= MAX_VISUAL_DIMENSION
      && dimensions.height <= MAX_VISUAL_DIMENSION,
    );
  } catch {
    return false;
  }
};

export const loadRecruitmentPdfVisual = async (
  source: string | null | undefined,
  options: RecruitmentPdfVisualOptions,
): Promise<RecruitmentPdfVisualResult> => {
  if (!source) return { status: "fallback", reason: "missing" };
  const trustedFixture = isAgentFixturesEnabled() && source.startsWith(fixtureVisualPrefix);
  if (!trustedFixture && !isTrustedPdfVisualUrl(source)) {
    return { status: "fallback", reason: "untrusted" };
  }

  let bytes: Uint8Array | null;
  try {
    bytes = trustedFixture
      ? await readFixtureVisual(source)
      : await readRemoteVisual(source);
  } catch {
    return { status: "fallback", reason: "unavailable" };
  }
  if (!bytes || bytes.byteLength > MAX_VISUAL_BYTES || !validateDimensions(bytes)) {
    return { status: "fallback", reason: "invalid" };
  }

  try {
    const converted = await sharp(bytes, { limitInputPixels: MAX_VISUAL_DIMENSION ** 2 })
      .rotate()
      .resize(options.width, options.height, {
        fit: options.fit,
        position: "attention",
        withoutEnlargement: false,
        background: { r: 15, g: 15, b: 15, alpha: 1 },
      })
      .png({ compressionLevel: 9, palette: true })
      .toBuffer();
    return { status: "loaded", bytes: new Uint8Array(converted) };
  } catch {
    return { status: "fallback", reason: "invalid" };
  }
};
