import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sqlMock, collectMock } = vi.hoisted(() => ({
  sqlMock: vi.fn(),
  collectMock: vi.fn(),
}));

vi.mock("@neondatabase/serverless", () => ({
  neon: () => sqlMock,
}));

vi.mock("@/lib/athlete-passports/swiss-basketball-history", () => ({
  collectSwissBasketballHistoricalPreview: collectMock,
}));

import {
  previewExternalBasketballImport,
  saveExternalBasketballImport,
} from "@/lib/agents/external-basketball";

const preview = {
  sourceUrl: "https://fixtures.klique.test/swiss-basketball",
  officialPersonId: "71375",
  officialName: "Joueuse Exemple",
  birthYear: "2001",
  summaries: [],
  collectedAt: "2026-12-16T12:00:00.000Z",
};

describe("external Agent basketball imports", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "postgresql://fixture.invalid/neondb");
    sqlMock.mockReset();
    collectMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("collects only after verifying an eligible external Passport", async () => {
    sqlMock.mockResolvedValueOnce([{ id: "identity-a" }]);
    collectMock.mockResolvedValueOnce(preview);

    await expect(previewExternalBasketballImport(
      "klique-os",
      "11111111-1111-4111-8111-111111111111",
      "71375",
    )).resolves.toEqual(preview);
    expect(collectMock).toHaveBeenCalledWith("71375");
  });

  it("requires exact Admin confirmation before writing the immutable import", async () => {
    sqlMock.mockResolvedValueOnce([{ id: "identity-a" }]);
    collectMock.mockResolvedValueOnce(preview);

    await expect(saveExternalBasketballImport(
      "klique-os",
      "11111111-1111-4111-8111-111111111111",
      "admin-clerk-user",
      "71375",
      "Autre identité",
    )).rejects.toThrow("confirmation mismatch");
    expect(sqlMock).toHaveBeenCalledTimes(1);
  });

  it("persists a confirmed binding and append-only import version", async () => {
    sqlMock
      .mockResolvedValueOnce([{ id: "identity-a" }])
      .mockResolvedValueOnce([{ id: "import-a" }]);
    collectMock.mockResolvedValueOnce(preview);

    await expect(saveExternalBasketballImport(
      "klique-os",
      "11111111-1111-4111-8111-111111111111",
      "admin-clerk-user",
      "71375",
      "Joueuse Exemple",
    )).resolves.toEqual(preview);
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });
});
