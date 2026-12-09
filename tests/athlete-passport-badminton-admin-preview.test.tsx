// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AthletePassportAdminCard } from "@/components/crm/AthletePassportAdminCard";

const fetchMock = vi.fn();
let container: HTMLElement;
let root: Root;

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

const payload = {
  ok: true,
  passport: null,
  prefill: {
    athleteName: "Antoine Majeux",
    sport: "Badminton",
    clubTeam: "BC Bulle",
    positionDiscipline: "-",
    shortPresentation: "",
    portraitUrl: null,
    honours: [],
    gallery: [],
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
  },
  badmintonTournaments: [{
    id: "tournament-1",
    title: "Neuch'Cup 2026",
    eventDateFrom: "2026-10-24",
    eventDateTo: "2026-10-25",
    sourceName: "Swiss Badminton / Tournamentsoftware",
    sourceUrl: "https://sb.tournamentsoftware.com/player-profile/official",
    coverage: "collected_matches",
    coverageNote: "Matchs collectés uniquement ; le parcours complet du tournoi n’est pas attesté.",
    unstructuredResultCount: 0,
    disciplines: [],
  }],
  existingDistinctions: [],
  existingPalmares: "",
  availableVisuals: [],
  projectReference: {
    objective: "",
    longTerm: "",
    desiredAreas: "",
    heightWeight: "",
    birthDate: "2009-12-20",
    nationalities: [{ countryCode: "CH", countryName: "Suisse" }],
  },
};

describe("badminton Passport Admin preview", () => {
  it("opens a read-only preview from the CRM prefill before any Passport is saved", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => payload,
    });
    await act(async () => root.render(<AthletePassportAdminCard athleteId="antoine-majeux" />));
    await flush();

    const preview = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Prévisualiser le brouillon");
    expect(preview).toBeTruthy();

    await act(async () => preview?.click());

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute("aria-label")).toBe("Passport badminton de Antoine Majeux");
    expect(dialog?.textContent).toContain("Profil badminton");
    expect(dialog?.textContent).toContain("BC Bulle");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
