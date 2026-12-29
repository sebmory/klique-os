import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { PDFDocument, PDFPage } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fixtureRecruitmentDossierToken, loadPublicRecruitmentDossier } from "@/lib/agents/recruitment-dossiers";
import { buildRecruitmentDossierPdf } from "@/lib/agents/recruitment-pdf";
import { buildRecruitmentAthleteSummary } from "@/lib/agents/recruitment-presentation";

describe("Dossier premium V3.5.1", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("renders every word of long availability and video labels without clipping", async () => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const athlete = projection.athletes[0];
    projection.athletes = [athlete];
    projection.comparison = [];
    athlete.passport.basketballStats = [];
    athlete.passport.passport!.data.declaredSeasons = [];
    athlete.summary.statistics = [];
    const availability = Array.from({ length: 900 }, (_, index) =>
      `Dispo${index.toString().padStart(3, "0")}`);
    const videoLabel = Array.from({ length: 900 }, (_, index) =>
      `Video${index.toString().padStart(3, "0")}`);
    athlete.summary.availability = availability.join(" ");
    athlete.summary.primaryMedia!.label = videoLabel.join(" ");
    athlete.summary.primaryMedia!.url = "http://localhost:3000/video-test";
    athlete.summary.primaryMedia!.thumbnailUrl = null;
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const pdf = await PDFDocument.load(await buildRecruitmentDossierPdf(
        projection, "http://localhost:3000/dossier/test",
      ));
      expect(pdf.getPageCount()).toBeGreaterThan(3);
      const output = drawText.mock.calls.map(([text]) => text).join(" ");
      expect(output.match(/\bDispo\d{3}\b/g)).toEqual(availability);
      expect(output.match(/\bVideo\d{3}\b/g)).toEqual(videoLabel);
      expect(output).not.toContain("…");
      for (const [text, options] of drawText.mock.calls.filter(([value]) => /Dispo\d{3}|Video\d{3}/.test(value))) {
        expect(options!.y!).toBeGreaterThanOrEqual(76);
        expect(options!.x! + options!.font!.widthOfTextAtSize(text, options!.size!))
          .toBeLessThanOrEqual(557.28);
      }
    } finally {
      drawText.mockRestore();
    }
  }, 30_000);

  it("preserves long comparison cell values in a readable continuation", async () => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const longValue = Array.from({ length: 60 }, (_, index) => `valeur${index}`).join(" ");
    projection.comparison = [{
      label: "Points / match · déclaré",
      values: projection.athletes.map((athlete, index) => ({
        athleteIdentityId: athlete.portfolio.athleteIdentityId,
        athleteName: athlete.portfolio.displayName,
        value: index === 0 ? longValue : "10",
      })),
    }];
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      await buildRecruitmentDossierPdf(projection, "");
      const calls = drawText.mock.calls.map(([text]) => text);
      expect(calls).toContain("Voir détail");
      for (const word of longValue.split(" ")) expect(calls.join(" ")).toContain(word);
      const longValueLines = drawText.mock.calls.filter(([text]) => /valeur\d/.test(text));
      for (const [text, options] of longValueLines) {
        expect(options!.x! + options!.font!.widthOfTextAtSize(text, options!.size!)).toBeLessThanOrEqual(557.28);
      }
    } finally {
      drawText.mockRestore();
    }
  }, 30_000);

  it("preserves long arguments, strengths and career entries across continuation pages", async () => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const athlete = projection.athletes[0];
    projection.athletes = [athlete];
    projection.comparison = [];
    projection.introduction = "";
    athlete.argument = Array.from({ length: 60 }, (_, index) =>
      `Argument${index.toString().padStart(3, "0")}`).join(" ");
    athlete.passport.basketballStats = [];
    athlete.passport.passport!.data.declaredSeasons = [];
    athlete.summary.statistics = [];
    athlete.summary.strengths = Array.from({ length: 12 }, (_, index) => `Atout${index.toString().padStart(2, "0")}`);
    const career = athlete.passport.passport!.data.declaredCareer![0];
    athlete.passport.passport!.data.declaredCareer = Array.from({ length: 8 }, (_, index) => ({
      ...career, id: `career-${index}`, club: `ClubUnique${index}`,
    }));
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const pdf = await PDFDocument.load(await buildRecruitmentDossierPdf(projection, ""));
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(3);
      const text = drawText.mock.calls.map(([value]) => value).join(" ");
      for (const word of athlete.argument.split(" ")) expect(text).toContain(word);
      for (const strength of athlete.summary.strengths) expect(text).toContain(strength);
      for (let index = 0; index < 8; index += 1) expect(text).toContain(`ClubUnique${index}`);
      for (const [value, options] of drawText.mock.calls) {
        if (!options?.font || options.size === undefined || options.x === undefined || options.y === undefined) continue;
        expect(options.y).toBeGreaterThanOrEqual(0);
        expect(options.x + options.font.widthOfTextAtSize(value, options.size)).toBeLessThanOrEqual(595.28);
      }
    } finally {
      drawText.mockRestore();
    }
  }, 30_000);

  it("fits the representative individual history on three pages and exports local previews", async () => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    const collective = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const athlete = structuredClone(collective.athletes[0]);
    athlete.portfolio.displayName = "Lucas Mercier";
    athlete.portfolio.clubTeam = "BC Horizon Fribourg";
    athlete.portfolio.positionDiscipline = "Meneur / Arrière";
    athlete.passport.basketballStats = [];
    const data = athlete.passport.passport!.data;
    data.athleteName = "Lucas Mercier";
    data.clubTeam = athlete.portfolio.clubTeam;
    data.positionDiscipline = athlete.portfolio.positionDiscipline;
    data.birthDate = "2003-05-01";
    data.heightCm = 188;
    data.weightKg = 82;
    data.wingspanCm = 196;
    data.portraitUrl = "/agent-demo/maya-favre.svg";
    data.sportingProject.availability = "Libre dès juillet 2027";
    data.strengths = [
      "Lecture du jeu", "Création pour les partenaires", "Intensité défensive",
      "Adresse extérieure", "Gestion du rythme", "Leadership collectif", "Transition rapide",
    ];
    data.declaredCareer = (data.declaredCareer ?? []).map((entry) => ({ ...entry, club: data.clubTeam }));
    data.mediaLinks = [{
      id: "local-video", kind: "highlight", label: "Vidéo de démonstration",
      url: "http://localhost:3000/video-test", thumbnailUrl: "/agent-demo/maya-favre.svg",
      isPrimary: true, provenance: "agency_declared",
    }];
    data.declaredSeasons = data.declaredSeasons!.map((season, index) => ({
      ...season, club: data.clubTeam,
      metrics: season.metrics.map((metric, metricIndex) => metricIndex === 0
        ? { ...metric, value: ["7,8", "11,6", "14,3", "16,8"][index] } : metric),
    }));
    athlete.argument = "Lucas organise le jeu avec calme, crée des solutions pour ses partenaires et sait accélérer le rythme au bon moment.\n\nSon intensité défensive et sa lecture des espaces complètent une progression offensive régulière sur quatre saisons.";
    athlete.summary = buildRecruitmentAthleteSummary(athlete, "2026-12-28T08:00:00.000Z");
    const single = {
      ...collective, title: "Lucas Mercier · Renfort à la mène",
      recipientClub: "Fribourg Olympic", targetSeason: "2027–2028",
      introduction: "Une proposition ciblée pour renforcer la création et le jeu extérieur de Fribourg Olympic sur la prochaine saison.\n\nCe profil combine sens du collectif, polyvalence et disponibilité pour répondre au projet sportif du club.",
      coverImageUrl: null, athletes: [athlete], comparison: [],
    };
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const singleBytes = await buildRecruitmentDossierPdf(single, "http://localhost:3000/dossier/test");
      const pdf = await PDFDocument.load(singleBytes);
      expect(pdf.getPageCount()).toBe(3);
      const text = drawText.mock.calls.map(([value]) => value).join(" ");
      expect(text).toContain("+9");
      expect(text).toContain("+115,38 %");
      expect(text).toContain("Transition rapide");
      expect(text).toContain("Réussite aux lancers francs");
      expect(text).toContain("Réussite aux tirs");
      const historyIndex = drawText.mock.calls.findIndex(([value]) => value.includes("Historique des saisons"));
      expect(historyIndex).toBeGreaterThanOrEqual(0);
      const historyPage = drawText.mock.contexts[historyIndex];
      const historyText = drawText.mock.calls
        .filter((_, index) => drawText.mock.contexts[index] === historyPage)
        .map(([value]) => value).join(" ");
      expect(historyText).toContain("Réussite aux lancers francs");
      expect(historyText).toContain("Réussite aux tirs");
      expect(historyText).toContain("+115,38 %");
      const strengthIndex = drawText.mock.calls.findIndex(([value]) => value === "POINTS FORTS");
      const strengthPage = drawText.mock.contexts[strengthIndex];
      for (const strength of data.strengths) {
        expect(drawText.mock.calls.some(([value], index) =>
          drawText.mock.contexts[index] === strengthPage && value.includes(strength))).toBe(true);
      }
      if (process.env.KLIQUE_V351_PREVIEW === "true") {
        for (const item of collective.athletes) {
          if (item.summary.primaryMedia) {
            item.summary.primaryMedia.url = "http://localhost:3000/video-test";
            item.summary.primaryMedia.thumbnailUrl = null;
          }
        }
        const destination = join(homedir(), "Desktop", "KLIQUE-V3.5.1-PREVIEW");
        await mkdir(destination, { recursive: true });
        await writeFile(join(destination, "Lucas-Mercier-V3.5.1.pdf"), singleBytes);
        await writeFile(join(destination, "Dossier-Collectif-V3.5.1.pdf"),
          await buildRecruitmentDossierPdf(collective, "http://localhost:3000/dossier/test"));
      }
    } finally {
      drawText.mockRestore();
    }
  }, 30_000);
});
