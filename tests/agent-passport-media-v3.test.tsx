// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentExternalPassportEditor } from "@/components/agent/AgentExternalPassportEditor";
import {
  AthletePassportDeclaredPage,
  buildDeclaredPassportPages,
} from "@/components/crm/AthletePassportDeclaredPage";
import { AthletePassportPhotoGallery } from "@/components/crm/AthletePassportPhotoGallery";
import {
  parseLocalPassportDraft,
  serializeLocalPassportDraft,
} from "@/lib/athlete-passports/declared-seasons";
import { validateAthletePassportData } from "@/lib/athlete-passports/validation";
import type { AthletePassportData } from "@/types/athlete-passport";

const legacyPath = (name: string) =>
  `agencies/workspace/agency/external-passports/athlete/${name}-${"segment-".repeat(30)}.webp`;

const passport = (): AthletePassportData => validateAthletePassportData({
  athleteName: "Alex Exemple",
  sport: "Basketball",
  clubTeam: "KLIQUE BC",
  positionDiscipline: "Arrière",
  shortPresentation: "",
  portraitUrl: null,
  honours: [],
  gallery: [
    {
      visualId: legacyPath("photo-one"),
      url: "https://assets.example.test/photo-one.webp",
      caption: "Photo une",
      credit: "KLIQUE",
    },
    {
      visualId: legacyPath("photo-two"),
      url: "https://assets.example.test/photo-two.webp",
      caption: "Photo deux",
      credit: "",
    },
  ],
  mediaLinks: [{
    id: "video-1",
    kind: "highlight",
    label: "Highlights",
    url: "https://www.youtube.com/watch?v=abcdefghijk",
    eventDate: "2027-02-01",
    opponent: "Rivales BC",
    competition: "Coupe",
    isPrimary: true,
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

describe("Agent Passport V3.2 media", () => {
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

  it("normalizes legacy storage paths to short stable IDs across draft save and reopen", () => {
    const first = passport();
    const restored = parseLocalPassportDraft(serializeLocalPassportDraft(first));
    const reopened = validateAthletePassportData(JSON.parse(JSON.stringify(restored)));

    expect(first.gallery).toHaveLength(2);
    expect(first.gallery.every((photo) => photo.visualId.length < 150)).toBe(true);
    expect(new Set(first.gallery.map((photo) => photo.visualId)).size).toBe(2);
    expect(reopened.gallery).toEqual(first.gallery);
    expect(reopened.mediaLinks?.[0].url).toBe("https://www.youtube.com/watch?v=abcdefghijk");
  });

  it("keeps an existing short visual ID unchanged", () => {
    const data = validateAthletePassportData({
      ...passport(),
      gallery: [{
        visualId: "existing-photo-1",
        url: "https://assets.example.test/existing.webp",
        caption: "",
        credit: "",
      }],
    });
    expect(data.gallery[0].visualId).toBe("existing-photo-1");
  });

  it("reorders photos by drag and drop while keeping the arrow controls", async () => {
    let current = passport();
    function Harness() {
      const [value, setValue] = useState(current);
      current = value;
      return (
        <AgentExternalPassportEditor
          athleteIdentityId="athlete-1"
          data={value}
          canManageMedia
          saving={false}
          onChange={setValue}
          onPreview={() => undefined}
          onSave={async () => true}
        />
      );
    }
    await act(async () => root.render(<Harness />));
    const figures = container.querySelectorAll("figure[draggable]");
    expect(figures).toHaveLength(2);
    expect(container.querySelector('[aria-label="Déplacer après"]')).not.toBeNull();

    await act(async () => {
      figures[0].dispatchEvent(new Event("dragstart", { bubbles: true }));
    });
    await act(async () => {
      figures[1].dispatchEvent(new Event("drop", { bubbles: true, cancelable: true }));
    });

    expect(current.gallery.map((photo) => photo.caption)).toEqual(["Photo deux", "Photo une"]);
  });

  it("opens photos full-screen and starts the primary YouTube video only on click", async () => {
    const data = passport();
    const mediaPage = buildDeclaredPassportPages(data)
      .find((page) => page.kind === "media");
    expect(mediaPage).toBeDefined();

    await act(async () => root.render(
      <>
        <AthletePassportPhotoGallery
          athleteName={data.athleteName}
          photos={data.gallery.map((photo) => ({ id: photo.visualId, ...photo }))}
        />
        {mediaPage ? <AthletePassportDeclaredPage data={data} page={mediaPage} /> : null}
      </>,
    ));

    expect(container.querySelector("iframe")).toBeNull();
    expect(container.textContent).toContain("01.02.2027");
    expect(container.textContent).toContain("Ouvrir sur le site source");

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Agrandir la photo 1"]')?.click();
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label^="Lire Highlights"]')?.click();
    });
    expect(container.querySelector("iframe")?.getAttribute("src"))
      .toContain("youtube-nocookie.com/embed/abcdefghijk");
  });

  it("adapts a mixed gallery to portrait and landscape source proportions", async () => {
    const data = passport();
    await act(async () => root.render(
      <AthletePassportPhotoGallery
        athleteName={data.athleteName}
        photos={data.gallery.map((photo) => ({ id: photo.visualId, ...photo }))}
      />,
    ));
    const images = container.querySelectorAll<HTMLImageElement>("figure button img:not([aria-hidden])");
    Object.defineProperties(images[0], {
      naturalWidth: { value: 800 },
      naturalHeight: { value: 1200 },
    });
    Object.defineProperties(images[1], {
      naturalWidth: { value: 1600 },
      naturalHeight: { value: 900 },
    });
    await act(async () => {
      images[0].dispatchEvent(new Event("load", { bubbles: true }));
      images[1].dispatchEvent(new Event("load", { bubbles: true }));
    });

    expect(container.querySelector('figure[data-orientation="portrait"]')).not.toBeNull();
    expect(container.querySelector('figure[data-orientation="landscape"]')).not.toBeNull();
    expect(container.querySelector('[data-mixed="true"]')).not.toBeNull();
  });
});
