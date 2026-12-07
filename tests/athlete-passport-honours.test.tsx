// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportHonoursEditor } from "@/components/crm/AthletePassportHonoursEditor";
import {
  AthletePassportValidationError,
  validateAthletePassportData,
} from "@/lib/athlete-passports/validation";
import type {
  AthletePassportData,
  AthletePassportHonour,
} from "@/types/athlete-passport";

const selection = (
  overrides: Partial<AthletePassportHonour> = {},
): AthletePassportHonour => ({
  id: "selection-1",
  kind: "selection",
  period: "2026-2027",
  teamSelection: "Suisse",
  category: "U18",
  competition: "Championnat d’Europe",
  fact: "Participation au tournoi final.",
  source: "Convocation officielle et feuille de match",
  status: "validated",
  selectionParticipation: "participated",
  confirmedSelectionCount: 3,
  sourceDistinctionId: null,
  ...overrides,
});

const passportData = (
  honours: AthletePassportHonour[],
): AthletePassportData => ({
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "3",
  shortPresentation: "Présentation privée.",
  portraitUrl: null,
  honours,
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
});

let container: HTMLDivElement;
let root: Root;

const EditorHarness = () => {
  const [honours, setHonours] = useState<AthletePassportHonour[]>([]);
  return (
    <AthletePassportHonoursEditor
      honours={honours}
      existingDistinctions={[]}
      existingPalmares=""
      onChange={setHonours}
    />
  );
};

beforeEach(() => {
  vi.stubGlobal("crypto", { randomUUID: () => "new-honour" });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

describe("Athlete Passport selections and honours", () => {
  it("validates complete sourced entries and preserves absent selection counts", () => {
    const validated = validateAthletePassportData(passportData([
      selection(),
      selection({
        id: "callup-1",
        selectionParticipation: "callup",
        confirmedSelectionCount: null,
        fact: "Convocation au stage de préparation.",
      }),
    ]));

    expect(validated.honours[0]).toMatchObject({
      selectionParticipation: "participated",
      confirmedSelectionCount: 3,
    });
    expect(validated.honours[1]).toMatchObject({
      selectionParticipation: "callup",
      confirmedSelectionCount: null,
    });
  });

  it("rejects incomplete validated facts and counts attached to a callup", () => {
    expect(() => validateAthletePassportData(passportData([
      selection({ source: "" }),
    ]))).toThrowError(new AthletePassportValidationError(
      "Tous les champs de l’entrée validée 1 sont obligatoires.",
    ));

    expect(() => validateAthletePassportData(passportData([
      selection({
        selectionParticipation: "callup",
        confirmedSelectionCount: 2,
      }),
    ]))).toThrowError(/participation effective/);
  });

  it("shows only validated entries newest-first and hides fiche 3 when empty", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={passportData([
          selection({
            id: "older-title",
            kind: "team_title",
            period: "2024-2025",
            teamSelection: "Club A",
            category: "Senior",
            competition: "Coupe",
            fact: "2e place.",
            source: "https://example.test/classement",
            selectionParticipation: null,
            confirmedSelectionCount: null,
          }),
          selection({
            id: "draft-latest",
            period: "2027",
            fact: "FAIT BROUILLON MASQUÉ",
            status: "draft",
          }),
          selection({
            id: "recent-selection",
            period: "2026-2027",
            fact: "Participation confirmée 2026.",
          }),
        ])}
        initialSection="honours"
        statistics={[]}
      />,
    );

    expect(markup).toContain("Palmarès");
    expect(markup).not.toContain("FAIT BROUILLON MASQUÉ");
    expect(markup).toContain("Participation confirmée 2026.");
    expect(markup).toContain("2e place.");
    expect(markup.indexOf("Participation confirmée 2026."))
      .toBeLessThan(markup.indexOf("2e place."));
    expect(markup.indexOf("Coupe"))
      .toBeLessThan(markup.indexOf("2e place."));
    expect(markup).toContain("Club A · Senior");
    expect(markup).not.toContain("Titre collectif");
    expect(markup).not.toContain("https://example.test/classement");
    expect(markup).not.toContain("Source ·");
    expect(markup).toContain("3 sélections confirmées");

    const sixResults = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={passportData(Array.from({ length: 6 }, (_, index) =>
          selection({
            id: `result-${index}`,
            period: `${2026 - index}-${2027 - index}`,
            competition: `Compétition ${index + 1}`,
            fact: `Résultat ${index + 1}`,
          })))}
        initialSection="honours"
        statistics={[]}
      />,
    );
    expect(sixResults).toContain('aria-label="Palmarès · page 1 sur 1"');
    expect(sixResults).toContain("Résultat 6");

    const emptyMarkup = renderToStaticMarkup(
      <AthletePassportBasketballPreview data={passportData([])} statistics={[]} />,
    );
    expect(emptyMarkup).not.toContain(">Palmarès</button>");
  });

  it("offers existing distinctions without duplicating them automatically", () => {
    const markup = renderToStaticMarkup(
      <AthletePassportHonoursEditor
        honours={[]}
        existingDistinctions={[{
          id: "distinction-1",
          type: "Athlète KLIQUE du mois",
          awardMonth: 10,
          awardYear: 2026,
          description: "Distinction validée.",
        }]}
        existingPalmares="Championne régionale."
        onChange={() => undefined}
      />,
    );

    expect(markup).toContain("Distinctions existantes réutilisables");
    expect(markup).toContain("Athlète KLIQUE du mois");
    expect(markup).toContain("Championne régionale.");
    expect(markup).toContain("Réutiliser");
    expect(markup).toContain("Aucune sélection ou distinction renseignée");
  });

  it("lets the Admin add, edit and remove an entry", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<EditorHarness />);
    });

    const addButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent?.includes("Ajouter · Sélection"));
    await act(async () => {
      addButton?.click();
    });
    expect(container.textContent).toContain("Entrée 1");

    const periodLabel = Array.from(container.querySelectorAll("label"))
      .find((label) => label.textContent?.includes("Année ou saison"));
    const periodInput = periodLabel?.querySelector("input") as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
      ?.set?.call(periodInput, "2026-2027");
    await act(async () => {
      periodInput.dispatchEvent(new Event("input", { bubbles: true }));
      periodInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(periodInput.value).toBe("2026-2027");

    const removeButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Retirer");
    await act(async () => {
      removeButton?.click();
    });
    expect(container.textContent).toContain("Aucune sélection ou distinction renseignée");
  });
});
