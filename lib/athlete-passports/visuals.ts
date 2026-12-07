import { StoryStudioPhotoRepository } from "@/lib/story-studio/photo-repository";
import type { AthletePassportVisualOption } from "@/types/athlete-passport";

type AthleteCrmVisuals = {
  profilePortraitUrl?: string | null;
  kliqueArrivalVisualUrl?: string | null;
};

const httpsUrl = (
  value: string | null | undefined,
  label: string,
): string | null => {
  const normalized = value?.trim() ?? "";
  if (!normalized) return null;
  try {
    if (new URL(normalized).protocol === "https:") return normalized;
  } catch {
    // The explicit error below also covers malformed URLs.
  }
  throw new Error(`${label} doit être une URL HTTPS valide.`);
};

export const AthletePassportVisualsRepository = {
  async list(
    workspaceId: string,
    athleteId: string,
    crmVisuals: AthleteCrmVisuals,
  ): Promise<AthletePassportVisualOption[]> {
    const storyPhotos = await StoryStudioPhotoRepository.listByAthleteForAdmin(
      workspaceId,
      athleteId,
    );
    const candidates: AthletePassportVisualOption[] = [];
    const portraitUrl = httpsUrl(crmVisuals.profilePortraitUrl, "Le portrait CRM");
    if (portraitUrl) {
      candidates.push({
        id: "crm:profile-portrait",
        url: portraitUrl,
        label: "Portrait CRM",
        source: "crm",
        width: null,
        height: null,
      });
    }
    const arrivalUrl = httpsUrl(
      crmVisuals.kliqueArrivalVisualUrl,
      "Le visuel d’arrivée KLIQUE",
    );
    if (arrivalUrl) {
      candidates.push({
        id: "crm:klique-arrival",
        url: arrivalUrl,
        label: "Visuel d’arrivée KLIQUE",
        source: "crm",
        width: null,
        height: null,
      });
    }
    for (const photo of storyPhotos) {
      candidates.push({
        id: `story-studio:${photo.id}`,
        url: photo.blobUrl,
        label: "Photo Story Studio",
        source: "story_studio",
        width: photo.width,
        height: photo.height,
      });
    }
    const seenUrls = new Set<string>();
    return candidates.filter((candidate) => {
      if (seenUrls.has(candidate.url)) return false;
      seenUrls.add(candidate.url);
      return true;
    });
  },
};
