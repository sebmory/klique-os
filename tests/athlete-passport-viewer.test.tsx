// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import {
  downloadBasketballPassportPdf,
  downloadBasketballPassportPng,
} from "@/lib/athlete-passports/basketball-passport-export";
import type {
  AthletePassportBasketballStats,
  AthletePassportData,
} from "@/types/athlete-passport";

vi.mock("@/lib/athlete-passports/basketball-passport-export", () => ({
  downloadBasketballPassportPdf: vi.fn().mockResolvedValue(undefined),
  downloadBasketballPassportPng: vi.fn().mockResolvedValue(undefined),
}));

const data: AthletePassportData = {
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "3",
  shortPresentation: "Profil privé de validation.",
  portraitUrl: null,
  honours: [{
    id: "title-1",
    kind: "team_title",
    period: "2026-2027",
    teamSelection: "KLIQUE BC",
    category: "Senior",
    competition: "Coupe Suisse",
    fact: "Victoire en finale.",
    source: "Communiqué officiel",
    status: "validated",
    selectionParticipation: null,
    confirmedSelectionCount: null,
    sourceDistinctionId: null,
  }],
  gallery: [{
    visualId: "story-studio:1",
    url: "https://example.test/photo.jpg",
    caption: "Jour de finale",
    credit: "KLIQUE",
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
};

const summary = (
  season: string,
  competition: string,
): AthletePassportBasketballStats => ({
  season,
  club: "KLIQUE BC",
  competition,
  coverage: "documented_matches",
  coverageLabel: "1 match documenté",
  summary: "1 match documenté · 12 points",
  stats: [],
  career: {
    games: 1,
    minutes: null,
    points: { total: "12", average: null },
    rebounds: null,
    assists: null,
    steals: null,
    blocks: null,
    fieldGoals: null,
  },
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.style.overflow = "";
  vi.clearAllMocks();
});

describe("Basketball Passport viewer", () => {
  it("shows one 4:5 sheet, navigates available sections and paginates continuations", async () => {
    const onClose = vi.fn();
    await act(async () => {
      root.render(
        <AthletePassportBasketballPreview
          data={data}
          statistics={[
            summary("2026-2027", "NLB Women"),
            summary("2025-2026", "Coupe Suisse"),
          ]}
          onClose={onClose}
        />,
      );
    });

    expect(container.querySelectorAll("[data-passport-sheet]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-passport-scroll]")).toHaveLength(1);
    expect(container.textContent).toContain("PDF complet");
    expect(container.textContent).toContain("PNG de cette fiche");
    expect(container.querySelector('[role="dialog"][aria-modal="true"]')).not.toBeNull();
    expect(document.body.style.overflow).toBe("hidden");
    expect(container.textContent).toContain("Alex Exemple");
    for (const label of ["Profil", "Carrière", "Palmarès", "En images"]) {
      expect(Array.from(container.querySelectorAll("nav button"))
        .some((button) => button.textContent === label)).toBe(true);
    }

    const clickNav = async (label: string) => {
      const button = Array.from(container.querySelectorAll("nav button"))
        .find((candidate) => candidate.textContent === label);
      await act(async () => (button as HTMLButtonElement | undefined)?.click());
    };

    await clickNav("Carrière");
    expect(container.textContent).toContain("NLB Women");
    expect(container.textContent).toContain("Coupe Suisse");
    expect(container.textContent).toContain("Carrière · 1/3");
    const next = container.querySelector(
      'button[aria-label="Page suivante : NLB Women · 2026–2027"]',
    );
    expect((next as HTMLButtonElement).disabled).toBe(false);
    await act(async () => (next as HTMLButtonElement)?.click());
    expect(container.textContent).toContain("NLB Women");
    expect(container.textContent).toContain("Carrière · 2/3");
    const nextSeason = container.querySelector(
      'button[aria-label="Page suivante : Coupe Suisse · 2025–2026"]',
    );
    await act(async () => (nextSeason as HTMLButtonElement)?.click());
    expect(container.textContent).toContain("Coupe Suisse");

    await clickNav("Palmarès");
    expect(container.textContent).toContain("Victoire en finale.");
    expect(container.textContent).not.toContain("Jour de finale");

    await clickNav("En images");
    expect(container.textContent).toContain("Jour de finale");
    expect(container.textContent).toContain("Crédit · KLIQUE");
    expect(container.textContent).not.toContain("Victoire en finale.");

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("exports the complete Passport or the open sheet from the shared viewer", async () => {
    await act(async () => {
      root.render(
        <AthletePassportBasketballPreview
          data={data}
          statistics={[summary("2026-2027", "NLB Women")]}
        />,
      );
    });
    const clickButton = async (label: string) => {
      const button = Array.from(container.querySelectorAll("button"))
        .find((candidate) => candidate.textContent?.includes(label));
      await act(async () => (button as HTMLButtonElement | undefined)?.click());
    };

    await clickButton("PDF complet");
    expect(downloadBasketballPassportPdf).toHaveBeenCalledOnce();

    const career = Array.from(container.querySelectorAll("nav button"))
      .find((candidate) => candidate.textContent === "Carrière");
    await act(async () => (career as HTMLButtonElement | undefined)?.click());
    const next = container.querySelector(
      'button[aria-label="Page suivante : NLB Women · 2026–2027"]',
    );
    await act(async () => (next as HTMLButtonElement | undefined)?.click());
    await clickButton("Explorer les performances");
    expect(container.textContent).toContain("PNG de la fiche Carrière");
    await clickButton("PNG de la fiche Carrière");
    expect(downloadBasketballPassportPng).toHaveBeenCalledWith(
      expect.any(Object),
      { section: "career", pageIndex: 1 },
    );
  });

  it("restores the previous body scroll state when the overlay closes", async () => {
    document.body.style.overflow = "clip";
    await act(async () => {
      root.render(
        <AthletePassportBasketballPreview
          data={data}
          statistics={[]}
          onClose={() => undefined}
        />,
      );
    });
    expect(document.body.style.overflow).toBe("hidden");

    await act(async () => root.unmount());
    expect(document.body.style.overflow).toBe("clip");
    root = createRoot(container);
  });
});
