import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { putMock } = vi.hoisted(() => ({
  putMock: vi.fn(),
}));

vi.mock("@vercel/blob", () => ({
  put: putMock,
}));

import {
  AthleteVisualValidationError,
  uploadValidatedVisual,
} from "@/lib/athlete-visuals/service";

describe("Agent visual uploads", () => {
  beforeEach(() => {
    putMock.mockReset();
    putMock.mockResolvedValue({
      url: "https://assets.public.blob.vercel-storage.com/agencies/test/cover.png",
      pathname: "agencies/test/cover.png",
    });
  });

  it("validates and uploads an agency image through the Vercel Blob server API", async () => {
    const bytes = await sharp({
      create: {
        width: 640,
        height: 480,
        channels: 4,
        background: "#ffd500",
      },
    }).png().toBuffer();
    const file = new File([bytes], "cover.png", { type: "image/png" });

    const result = await uploadValidatedVisual({
      file,
      pathnamePrefix: "agencies/workspace/agency/recruitment-covers",
    });

    expect(result).toMatchObject({
      contentType: "image/png",
      width: 640,
      height: 480,
      sizeBytes: bytes.length,
    });
    expect(putMock).toHaveBeenCalledWith(
      expect.stringMatching(/^agencies\/workspace\/agency\/recruitment-covers\/.+\.png$/),
      file,
      { access: "public", contentType: "image/png" },
    );
  });

  it("rejects mismatched or unsupported files before Blob is called", async () => {
    const file = new File(["not an image"], "cover.png", { type: "image/png" });
    await expect(uploadValidatedVisual({
      file,
      pathnamePrefix: "agencies/workspace/agency/recruitment-covers",
    })).rejects.toBeInstanceOf(AthleteVisualValidationError);
    expect(putMock).not.toHaveBeenCalled();
  });
});
