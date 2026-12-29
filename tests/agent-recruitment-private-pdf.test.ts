import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAgentRequest: vi.fn(),
  getRecruitmentDossier: vi.fn(),
  previewRecruitmentDossier: vi.fn(),
  buildRecruitmentDossierPdf: vi.fn(),
}));

vi.mock("@/lib/agents/access", () => ({
  requireAgentRequest: mocks.requireAgentRequest,
  agentErrorStatus: (error: unknown) =>
    error instanceof Error && error.message === "Unauthorized" ? 401 : 500,
}));
vi.mock("@/lib/agents/recruitment-dossiers", () => ({
  getRecruitmentDossier: mocks.getRecruitmentDossier,
  previewRecruitmentDossier: mocks.previewRecruitmentDossier,
}));
vi.mock("@/lib/agents/recruitment-pdf", () => ({
  buildRecruitmentDossierPdf: mocks.buildRecruitmentDossierPdf,
}));

import { GET } from "@/app/api/agent/dossiers/[dossierId]/pdf/route";

describe("Agent direct recruitment PDF", () => {
  const request = () => new Request("http://localhost/api/agent/dossiers/test/pdf");
  const params = { params: Promise.resolve({ dossierId: "test" }) };

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireAgentRequest.mockResolvedValue({ context: { agency: { id: "agency" } } });
    mocks.getRecruitmentDossier.mockResolvedValue({ items: [{}, {}] });
    mocks.previewRecruitmentDossier.mockResolvedValue({
      athletes: [{ passport: { canExport: true } }, { passport: { canExport: true } }],
    });
    mocks.buildRecruitmentDossierPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
  });

  it("generates an authenticated PDF without creating a share", async () => {
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.buildRecruitmentDossierPdf).toHaveBeenCalledWith(
      expect.any(Object),
      "",
    );
    expect(mocks.requireAgentRequest).toHaveBeenCalledWith(expect.any(Request), "portfolio_read");
  });

  it("refuses export if an athlete is absent or has no export permission", async () => {
    mocks.previewRecruitmentDossier.mockResolvedValueOnce({
      athletes: [{ passport: { canExport: true } }],
    });
    expect((await GET(request(), params)).status).toBe(403);
    mocks.previewRecruitmentDossier.mockResolvedValueOnce({
      athletes: [{ passport: { canExport: true } }, { passport: { canExport: false } }],
    });
    expect((await GET(request(), params)).status).toBe(403);
    expect(mocks.buildRecruitmentDossierPdf).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests before reading the dossier", async () => {
    mocks.requireAgentRequest.mockRejectedValueOnce(new Error("Unauthorized"));
    expect((await GET(request(), params)).status).toBe(401);
    expect(mocks.getRecruitmentDossier).not.toHaveBeenCalled();
  });
});
