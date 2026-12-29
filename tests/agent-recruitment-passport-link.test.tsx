// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecruitmentDossierView } from "@/components/agent/RecruitmentDossierView";
import { fixtureRecruitmentDossierToken, loadPublicRecruitmentDossier } from "@/lib/agents/recruitment-dossiers";

vi.mock("@/components/crm/AthletePassportBasketballPreview", () => ({
  AthletePassportBasketballPreview: () => <div>Passport ouvert</div>,
}));
vi.mock("@/components/crm/AthletePassportBadmintonPreview", () => ({
  AthletePassportBadmintonPreview: () => <div>Passport ouvert</div>,
}));
vi.mock("@/components/crm/AthletePassportFootballPreview", () => ({
  AthletePassportFootballPreview: () => <div>Passport ouvert</div>,
}));

describe("Lien direct vers le Passport", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    window.history.replaceState(null, "", "#");
    vi.unstubAllEnvs();
  });

  it("opens only a Passport present in the authorized projection", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const id = projection.athletes[0].portfolio.athleteIdentityId;
    window.history.replaceState(null, "", `#passport=${encodeURIComponent(id)}`);
    await act(async () => root.render(<RecruitmentDossierView projection={projection} />));
    await act(async () => new Promise((resolve) => window.setTimeout(resolve, 10)));
    expect(container.textContent).toContain("Passport ouvert");
  });

  it("ignores an unknown athlete identifier", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    window.history.replaceState(null, "", "#passport=unknown");
    await act(async () => root.render(<RecruitmentDossierView projection={projection} />));
    await act(async () => new Promise((resolve) => window.setTimeout(resolve, 10)));
    expect(container.textContent).not.toContain("Passport ouvert");
  });
});
