// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportGalleryEditor } from "@/components/crm/AthletePassportGalleryEditor";
import {
  AthletePassportValidationError,
  validateAthletePassportData,
} from "@/lib/athlete-passports/validation";
import type {
  AthletePassportData,
  AthletePassportGalleryItem,
  AthletePassportVisualOption,
} from "@/types/athlete-passport";

const visuals: AthletePassportVisualOption[] = [
  {
    id: "story-studio:photo-1",
    url: "https://assets.blob.vercel-storage.com/photo-1.jpg",
    label: "Photo Story Studio",
    source: "story_studio",
    width: 1200,
    height: 1600,
  },
  {
    id: "crm:profile-portrait",
    url: "https://example.test/portrait.jpg",
    label: "Portrait CRM",
    source: "crm",
    width: null,
    height: null,
  },
];

const galleryItem = (
  visualId: string,
  url: string,
  overrides: Partial<AthletePassportGalleryItem> = {},
): AthletePassportGalleryItem => ({
  visualId,
  url,
  caption: "",
  credit: "",
  ...overrides,
});

const passportData = (gallery: AthletePassportGalleryItem[]): AthletePassportData => ({
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "3",
  shortPresentation: "Présentation privée.",
  portraitUrl: null,
  honours: [],
  gallery,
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
  const [gallery, setGallery] = useState<AthletePassportGalleryItem[]>([]);
  return (
    <AthletePassportGalleryEditor
      gallery={gallery}
      availableVisuals={visuals}
      onChange={setGallery}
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

describe("Athlete Passport image gallery", () => {
  it("accepts at most six unique trusted references", () => {
    const seven = Array.from({ length: 7 }, (_, index) =>
      galleryItem(`story-studio:${index}`, `https://example.test/${index}.jpg`),
    );
    expect(() => validateAthletePassportData(passportData(seven))).toThrowError(
      new AthletePassportValidationError(
        "Le Player Passport ne peut pas contenir plus de 6 photos.",
      ),
    );
    expect(() => validateAthletePassportData(passportData([
      galleryItem("story-studio:same", "https://example.test/one.jpg"),
      galleryItem("story-studio:same", "https://example.test/two.jpg"),
    ]))).toThrowError(/même photo/);
  });

  it("lets the Admin add, reorder, caption, credit and remove references", async () => {
    await act(async () => root.render(<EditorHarness />));
    const addButtons = Array.from(container.querySelectorAll("button"))
      .filter((button) => button.textContent === "Ajouter au Passport");
    await act(async () => addButtons[0]?.click());
    await act(async () => addButtons[1]?.click());
    expect(container.textContent).toContain("Photo principale");
    expect(container.querySelectorAll('button[type="button"]')).not.toHaveLength(0);

    const selectedArticles = Array.from(container.querySelectorAll("article"))
      .filter((article) => article.textContent?.includes("Retirer du Passport"));
    const firstDescend = Array.from(selectedArticles[0].querySelectorAll("button"))
      .find((button) => button.textContent === "Descendre");
    await act(async () => firstDescend?.click());
    const reorderedArticles = Array.from(container.querySelectorAll("article"))
      .filter((article) => article.textContent?.includes("Retirer du Passport"));
    expect(reorderedArticles[0].querySelector("img")?.getAttribute("src"))
      .toBe(visuals[1].url);

    const creditInput = Array.from(reorderedArticles[0].querySelectorAll("input"))[1];
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
      ?.set?.call(creditInput, "KLIQUE");
    await act(async () => {
      creditInput.dispatchEvent(new Event("input", { bubbles: true }));
      creditInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(creditInput.value).toBe("KLIQUE");

    const removeButton = Array.from(reorderedArticles[0].querySelectorAll("button"))
      .find((button) => button.textContent === "Retirer du Passport");
    await act(async () => removeButton?.click());
    expect(container.textContent?.match(/Retirer du Passport/g)).toHaveLength(1);
  });

  it("hides an empty fiche and renders the first image as principal with credits", () => {
    const emptyMarkup = renderToStaticMarkup(
      <AthletePassportBasketballPreview data={passportData([])} statistics={[]} />,
    );
    expect(emptyMarkup).not.toContain(">En images</button>");

    const markup = renderToStaticMarkup(
      <AthletePassportBasketballPreview
        data={passportData([
          galleryItem(visuals[0].id, visuals[0].url, {
            caption: "Échauffement",
            credit: "KLIQUE",
          }),
          galleryItem(visuals[1].id, visuals[1].url, {
            caption: "Jour de match",
            credit: "Club",
          }),
        ])}
        initialSection="gallery"
        statistics={[]}
      />,
    );
    expect(markup).toContain("En images");
    expect(markup.indexOf(visuals[0].url)).toBeLessThan(markup.indexOf(visuals[1].url));
    expect(markup).toContain("Crédit · KLIQUE");
    expect(markup).toContain("Crédit · Club");
  });
});
