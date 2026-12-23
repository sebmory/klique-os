// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AthletePassportBasketballPreview,
  basketballPassportAgeLabel,
  basketballPassportHeightLabel,
} from "@/components/crm/AthletePassportBasketballPreview";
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
        birthDate: "13.03.2008",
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

  it("formats full birth dates, birth years and CRM height without exposing weight", () => {
    const today = new Date("2026-12-07T12:00:00.000Z");
    expect(basketballPassportAgeLabel("13.03.2008", today)).toBe("18 ans");
    expect(basketballPassportAgeLabel("2008", today)).toBe("Génération 2008");
    expect(basketballPassportAgeLabel("date inconnue", today)).toBeNull();
    expect(basketballPassportHeightLabel("178 cm / 68 kg")).toBe("178 cm");
    expect(basketballPassportHeightLabel("1,78 m / 68 kg")).toBe("178 cm");
    expect(basketballPassportHeightLabel("68 kg")).toBeNull();
  });

  it("renders two populated Profile pages without project provenance", () => {
    const emptyMarkup = renderToStaticMarkup(
      <AthletePassportBasketballPreview data={passportData()} statistics={[]} />,
    );
    expect(emptyMarkup).not.toContain("Projet sportif");
    expect(emptyMarkup).not.toContain(">Mesures<");

    const data = passportData({
      positionDiscipline: "3,4,5",
      sportingProject: {
        availability: "Automne 2027",
        soughtProjects: "Basket universitaire aux États-Unis",
        education: "Maturité en cours",
        diploma: "Maturité prévue en 2027",
        languages: "Français, anglais",
        source: "Entretien athlète",
        confirmedAt: "2026-12-07",
      },
      wingspanCm: 184,
    });
    const crmReference = {
      objective: "",
      longTerm: "",
      desiredAreas: "",
      heightWeight: "178 cm / 68 kg",
      birthDate: "13.03.2008",
    };
    const statistics = [{
      season: "2026-2027",
      club: "KLIQUE BC Génération",
      competition: "NLB Women",
      coverage: "documented_matches" as const,
      coverageLabel: "1 match documenté",
      summary: "",
      stats: [],
      career: {
        games: 1,
        minutes: null,
        points: null,
        rebounds: null,
        assists: null,
        steals: null,
        blocks: null,
        fieldGoals: null,
      },
    }];
    const profileMarkup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={data}
        statistics={statistics}
        crmReference={crmReference}
      />,
    );
    expect(profileMarkup).toContain("Profil · 1/2");
    expect(profileMarkup).toContain("18 ans");
    expect(profileMarkup).toContain("178 cm");
    expect(profileMarkup).toContain("Postes 3 · 4 · 5");
    expect(profileMarkup).toContain("Équipe · KLIQUE BC Génération");
    expect(profileMarkup).toContain("Compétition · NLB Women");
    expect(profileMarkup).toContain("Envergure");
    expect(profileMarkup).toContain("184 cm");
    expect(profileMarkup).not.toContain("Portée debout");
    expect(profileMarkup).toContain("Disponibilité");
    expect(profileMarkup).toContain("Automne 2027");

    const projectPage = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={data}
        crmReference={crmReference}
        initialPage={1}
        statistics={statistics}
      />,
    );
    expect(projectPage).toContain("Profil · 2/2");
    expect(projectPage).toContain("<h3>Projet sportif</h3>");
    expect(projectPage).toContain(">Basket universitaire aux États-Unis</p>");
    expect(projectPage).toContain("Automne 2027");
    expect(projectPage).toContain("Maturité en cours");
    expect(projectPage).toContain("Maturité prévue en 2027");
    expect(projectPage).toContain("Formation et diplôme");
    expect(projectPage).toContain("Français, anglais");
    expect(projectPage).not.toContain("Entretien athlète");
    expect(projectPage).not.toContain("07.12.2026");
    expect(projectPage).not.toContain(">Source<");
    expect(projectPage).not.toContain(">Confirmation<");
  });
});
