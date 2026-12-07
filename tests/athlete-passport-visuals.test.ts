import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listByAthleteForAdmin: vi.fn(),
}));

vi.mock("@/lib/story-studio/photo-repository", () => ({
  StoryStudioPhotoRepository: {
    listByAthleteForAdmin: mocks.listByAthleteForAdmin,
  },
}));

import { AthletePassportVisualsRepository } from "@/lib/athlete-passports/visuals";

const storyPhoto = {
  id: "11111111-1111-4111-8111-111111111111",
  workspaceId: "workspace-1",
  userId: "admin-2",
  mediaId: null,
  athleteId: "athlete-1",
  blobUrl: "https://assets.blob.vercel-storage.com/story.jpg",
  blobPathname: "story-studio/photos/story.jpg",
  contentType: "image/jpeg" as const,
  width: 1200,
  height: 1600,
  sizeBytes: 2048,
  createdAt: "2026-12-07T12:00:00.000Z",
};

describe("Athlete Passport visual catalog", () => {
  beforeEach(() => {
    mocks.listByAthleteForAdmin.mockReset();
    mocks.listByAthleteForAdmin.mockResolvedValue([storyPhoto]);
  });

  it("prioritizes CRM visuals then athlete-linked Story Studio photos", async () => {
    const options = await AthletePassportVisualsRepository.list(
      "workspace-1",
      "athlete-1",
      {
        profilePortraitUrl: "https://example.test/portrait.jpg",
        kliqueArrivalVisualUrl: "https://example.test/arrival.jpg",
      },
    );

    expect(mocks.listByAthleteForAdmin).toHaveBeenCalledWith(
      "workspace-1",
      "athlete-1",
    );
    expect(options.map((option) => option.id)).toEqual([
      "crm:profile-portrait",
      "crm:klique-arrival",
      `story-studio:${storyPhoto.id}`,
    ]);
  });

  it("deduplicates a Story Studio URL already used by the CRM", async () => {
    const options = await AthletePassportVisualsRepository.list(
      "workspace-1",
      "athlete-1",
      { profilePortraitUrl: storyPhoto.blobUrl },
    );

    expect(options).toHaveLength(1);
    expect(options[0].id).toBe("crm:profile-portrait");
  });

  it("surfaces malformed CRM visual URLs instead of silently accepting them", async () => {
    await expect(AthletePassportVisualsRepository.list(
      "workspace-1",
      "athlete-1",
      { profilePortraitUrl: "javascript:alert(1)" },
    )).rejects.toThrow("Le portrait CRM doit être une URL HTTPS valide.");
  });
});
