// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportSportingProjectEditor } from "@/components/crm/AthletePassportSportingProjectEditor";
import {
  AthletePassportValidationError,
  validateAthletePassportData,
} from "@/lib/athlete-passports/validation";
import type {
  AthletePassportData,
  AthletePassportSportingProject,
} from "@/types/athlete-passport";

const emptyProject = (): AthletePassportSportingProject => ({
  availability: "",
  soughtProjects: "",
  education: "",
  diploma: "",
  languages: "",
  source: "",
  confirmedAt: null,
});

const passportData = (
  overrides: Partial<AthletePassportData> = {},
): AthletePassportData => ({
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "3",
  shortPresentation: "Présentation privée.",
  portraitUrl: null,
  honours: [],
  gallery: [],
  sportingProject: emptyProject(),
  wingspanCm: null,
  standingReachCm: null,
  ...overrides,
});

let container: HTMLDivElement;
let root: Root;

const EditorHarness = () => {
  const [project, setProject] = useState(emptyProject);
  const [measurements, setMeasurements] = useState({
    wingspanCm: null as number | null,
    standingReachCm: null as number | null,
  });
  return (
    <AthletePassportSportingProjectEditor
      project={project}
      {...measurements}
      crmReference={{
        objective: "Jouer dans un championnat compétitif",
        longTerm: "",
        desiredAreas: "Projet universitaire",
        heightWeight: "178 cm / 68 kg",
      }}
      onProjectChange={setProject}
      onMeasurementsChange={setMeasurements}
    />
  );
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("Athlete Passport sporting project", () => {
  it("validates optional project fields, distinct measures and real dates", () => {
    const validated = validateAthletePassportData(passportData({
      sportingProject: {
        availability: "Automne 2027",
        soughtProjects: "Projet universitaire",
        education: "Bachelor en cours",
        diploma: "Bachelor prévu en 2028",
        languages: "Français, anglais",
        source: "Entretien athlète",
        confirmedAt: "2026-12-07",
      },
      wingspanCm: 184,
      standingReachCm: 232,
    }));

    expect(validated).toMatchObject({
      sportingProject: {
        availability: "Automne 2027",
        confirmedAt: "2026-12-07",
      },
      wingspanCm: 184,
      standingReachCm: 232,
    });
    expect(() => validateAthletePassportData(passportData({ wingspanCm: 401 })))
      .toThrowError(new AthletePassportValidationError(
        "L’envergure doit être un nombre entier compris entre 50 et 400 cm.",
      ));
    expect(() => validateAthletePassportData(passportData({
      sportingProject: { ...emptyProject(), confirmedAt: "2026-02-31" },
    }))).toThrowError(/date de confirmation/);
  });

  it("reuses CRM references only after an explicit Admin action", async () => {
    await act(async () => root.render(<EditorHarness />));
    const projectsTextarea = Array.from(container.querySelectorAll("textarea"))
      .find((textarea) => textarea.parentElement?.textContent?.includes("Projets recherchés"));
    expect(projectsTextarea?.value).toBe("");
    expect(container.textContent).toContain("Jouer dans un championnat compétitif");
    expect(container.textContent).toContain("178 cm / 68 kg");

    const reuseButton = Array.from(container.querySelectorAll("button"))
      .find((button) =>
        button.parentElement?.textContent?.includes("Jouer dans un championnat compétitif"));
    await act(async () => reuseButton?.click());

    expect(projectsTextarea?.value).toBe("Jouer dans un championnat compétitif");
    const sourceInput = Array.from(container.querySelectorAll("label"))
      .find((label) => label.textContent?.includes("Source"))
      ?.querySelector("input");
    expect(sourceInput?.value).toBe("Fiche CRM KLIQUE");
  });

  it("renders only populated project and measurement fields", () => {
    const emptyMarkup = renderToStaticMarkup(
      <AthletePassportBasketballPreview data={passportData()} statistics={[]} />,
    );
    expect(emptyMarkup).not.toContain("Projet sportif");
    expect(emptyMarkup).not.toContain(">Mesures<");

    const profileMarkup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={passportData({
          sportingProject: {
            ...emptyProject(),
            availability: "Automne 2027",
            education: "Bachelor en cours",
            source: "Entretien athlète",
            confirmedAt: "2026-12-07",
          },
          wingspanCm: 184,
        })}
        statistics={[]}
      />,
    );
    expect(profileMarkup).toContain("Envergure");
    expect(profileMarkup).toContain("184 cm");
    expect(profileMarkup).not.toContain("Portée debout");
    expect(profileMarkup).toContain("Disponibilité");
    expect(profileMarkup).toContain("Automne 2027");

    const projectPage = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={passportData({
          sportingProject: {
            ...emptyProject(),
            availability: "Automne 2027",
            education: "Bachelor en cours",
            source: "Entretien athlète",
            confirmedAt: "2026-12-07",
          },
        })}
        initialPage={1}
        statistics={[]}
      />,
    );
    expect(projectPage).toContain("Projet sportif");
    expect(projectPage).toContain("Bachelor en cours");
    expect(projectPage).toContain("Entretien athlète");
    expect(projectPage).not.toContain("Automne 2027");
    expect(projectPage).not.toContain("Diplôme obtenu ou prévu");
    expect(projectPage).not.toContain(">Langues<");

    const provenancePage = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={passportData({
          sportingProject: {
            ...emptyProject(),
            availability: "Automne 2027",
            education: "Bachelor en cours",
            source: "Entretien athlète",
            confirmedAt: "2026-12-07",
          },
        })}
        initialPage={2}
        statistics={[]}
      />,
    );
    expect(provenancePage).toContain("07.12.2026");
  });
});
