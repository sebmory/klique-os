// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentExternalPassportEditor } from "@/components/agent/AgentExternalPassportEditor";
import { serializeLocalPassportDraft } from "@/lib/athlete-passports/declared-seasons";
import { validateAthletePassportData } from "@/lib/athlete-passports/validation";

const data = validateAthletePassportData({
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  team: "Première",
  competition: "Ligue nationale",
  positionDiscipline: "Arrière",
  shortPresentation: "",
  portraitUrl: null,
  honours: [],
  gallery: [],
  declaredCareer: [{
    id: "career-1",
    season: "2026–2027",
    club: "KLIQUE BC",
    team: "Première",
    competition: "Ligue nationale",
    role: "Arrière",
    summary: "",
  }],
  declaredSeasons: [{
    id: "season-1",
    season: "2026–2027",
    club: "KLIQUE BC",
    team: "Première",
    competition: "Ligue nationale",
    metrics: [{ id: "metric-1", label: "Points", value: "14,2" }],
    source: "Agence",
    confirmedAt: null,
  }],
  sportingProject: {
    availability: "",
    soughtProjects: "",
    education: "",
    diploma: "",
    languages: "",
    source: "",
    confirmedAt: null,
  },
  wingspanCm: null,
  standingReachCm: null,
});

describe("Agent Passport season editor", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    localStorage.clear();
  });

  const renderEditor = async (onChange = vi.fn()) => {
    await act(async () => {
      root.render(
        <AgentExternalPassportEditor
          athleteIdentityId="athlete-1"
          data={data}
          canManageMedia={false}
          saving={false}
          onChange={onChange}
          onPreview={() => undefined}
          onSave={async () => true}
        />,
      );
    });
    return onChange;
  };

  it("opens season statistics without creating data", async () => {
    const onChange = await renderEditor();
    const summary = Array.from(container.querySelectorAll("summary"))
      .find((element) => element.textContent?.includes("Statistiques par saison"));

    await act(async () => {
      summary?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(container.textContent).toContain("1 indicateur renseigné");
  });

  it("offers a local draft without applying it until Restore is clicked", async () => {
    const restored = {
      ...data,
      declaredSeasons: [
        ...(data.declaredSeasons ?? []),
        {
          id: "empty-season",
          season: "",
          club: "",
          team: "",
          competition: "",
          metrics: [],
          source: "",
          confirmedAt: null,
          provenance: "agency_declared" as const,
        },
      ],
    };
    localStorage.setItem(
      "klique:agent-passport-draft:athlete-1",
      serializeLocalPassportDraft(restored),
    );
    const onChange = await renderEditor();

    expect(container.textContent).toContain("Brouillon privé disponible");
    expect(container.textContent).toContain("dont 1 vide(s)");
    expect(onChange).not.toHaveBeenCalled();

    const restore = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Restaurer");
    await act(async () => {
      restore?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(onChange).toHaveBeenCalledWith(restored);
  });
});
