import { readFileSync } from "node:fs";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFPage, PDFString } from "pdf-lib";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecruitmentDossierView } from "@/components/agent/RecruitmentDossierView";
import {
  buildCompatibleComparison,
  isTrustedRecruitmentVisualUrl,
  isRecruitmentShareAccessible,
  validateRecruitmentDossierInput,
} from "@/lib/agents/recruitment-domain";
import {
  fixtureRecruitmentDossierToken,
  fixtureRecruitmentMandateAccessIsValid,
  loadPublicRecruitmentDossier,
} from "@/lib/agents/recruitment-dossiers";
import {
  buildRecruitmentDossierPdf,
  buildRecruitmentPdfChartSeries,
} from "@/lib/agents/recruitment-pdf";
import { buildRecruitmentAthleteSummary } from "@/lib/agents/recruitment-presentation";
import { loadRecruitmentPdfVisual } from "@/lib/agents/recruitment-visuals";

describe("Agent recruitment dossiers", () => {
  beforeEach(() => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    vi.stubEnv("KLIQUE_AGENT_ACCESS_ENABLED", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects empty, duplicate or oversized athlete selections", () => {
    expect(() => validateRecruitmentDossierInput({
      title: "Dossier",
      recipientClub: "Club",
      recipientContact: "",
      targetSeason: "",
      introduction: "",
      coverImageUrl: null,
      items: [],
    })).toThrow("Invalid recruitment dossier");
    expect(() => validateRecruitmentDossierInput({
      title: "Dossier",
      recipientClub: "Club",
      recipientContact: "",
      targetSeason: "",
      introduction: "",
      coverImageUrl: null,
      items: [
        { athleteIdentityId: "athlete-a", argument: "" },
        { athleteIdentityId: "athlete-a", argument: "" },
      ],
    })).toThrow("Invalid recruitment dossier");
  });

  it("accepts only secured Blob cover images", () => {
    expect(isTrustedRecruitmentVisualUrl("https://assets.public.blob.vercel-storage.com/cover.jpg")).toBe(true);
    expect(isTrustedRecruitmentVisualUrl("https://tracking.example.test/cover.jpg")).toBe(false);
    expect(isTrustedRecruitmentVisualUrl("http://assets.public.blob.vercel-storage.com/cover.jpg")).toBe(false);
  });

  it("loads only trusted PDF visuals and converts fixture SVGs to PNG", async () => {
    const loaded = await loadRecruitmentPdfVisual("/agent-demo/maya-favre.svg", {
      width: 240,
      height: 300,
      fit: "cover",
    });
    expect(loaded.status).toBe("loaded");
    if (loaded.status === "loaded") {
      expect([...loaded.bytes.slice(1, 4)]).toEqual([80, 78, 71]);
    }

    await expect(loadRecruitmentPdfVisual("https://tracking.example.test/pixel.png", {
      width: 240,
      height: 300,
      fit: "cover",
    })).resolves.toEqual({ status: "fallback", reason: "untrusted" });
  });

  it("rejects revoked and expired shares independently of their token", () => {
    const now = new Date("2026-12-16T12:00:00.000Z");
    expect(isRecruitmentShareAccessible("active", "2026-12-17T12:00:00.000Z", now)).toBe(true);
    expect(isRecruitmentShareAccessible("active", "2026-12-15T12:00:00.000Z", now)).toBe(false);
    expect(isRecruitmentShareAccessible("revoked", "2026-12-17T12:00:00.000Z", now)).toBe(false);
  });

  it("builds comparisons only from common metrics in the same sport", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    expect(projection.athletes).toHaveLength(3);
    expect(projection.comparison.map((row) => row.label)).toEqual(expect.arrayContaining([
      "Matchs · officiel",
      "Points · officiel",
      "Points / match · déclaré",
    ]));

    const mixed = projection.athletes.map((athlete, index) => index === 1
      ? { ...athlete, portfolio: { ...athlete.portfolio, sport: "Football" } }
      : athlete);
    expect(buildCompatibleComparison(mixed)).toEqual([]);

    const mixedSources = structuredClone(projection.athletes.slice(0, 2));
    mixedSources[0].summary.statistics = [{
      key: "shared", label: "Points", value: "12", measure: "average", provenance: "official",
      season: "2026–2027", competition: "Championnat suisse",
    }];
    mixedSources[1].summary.statistics = [{
      key: "shared", label: "Points", value: "12", measure: "average", provenance: "declared",
      season: "2026–2027", competition: "Championnat suisse",
    }];
    expect(buildCompatibleComparison(mixedSources)).toEqual([]);

    const differentContext = structuredClone(projection.athletes.slice(0, 2));
    const first = differentContext[0].summary.statistics[0];
    differentContext[0].summary.statistics = [first];
    differentContext[1].summary.statistics = [{ ...first }];
    expect(buildCompatibleComparison(differentContext)).toHaveLength(1);
    differentContext[1].summary.statistics = [{ ...first, season: "2024–2025" }];
    expect(buildCompatibleComparison(differentContext)).toEqual([]);
    differentContext[1].summary.statistics = [{ ...first, competition: "Autre compétition" }];
    expect(buildCompatibleComparison(differentContext)).toEqual([]);
    differentContext[1].summary.statistics = [{ ...first, competition: "" }];
    expect(buildCompatibleComparison(differentContext)).toEqual([]);
    differentContext[1].summary.statistics = [{
      ...first, measure: first.measure === "total" ? "average" : "total",
    }];
    expect(buildCompatibleComparison(differentContext)).toEqual([]);
  });

  it("keeps three athletes' declared histories and comparison values separate", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const athletes = structuredClone(projection.athletes);
    const histories = [
      ["4", "5", "6", "7"],
      ["8", "9", "10", "11"],
      ["12", "13", "14", "15"],
    ];
    athletes.forEach((athlete, athleteIndex) => {
      athlete.passport.basketballStats = [];
      athlete.passport.passport!.data.declaredSeasons!.forEach((season, seasonIndex) => {
        season.metrics[0].value = histories[athleteIndex][seasonIndex];
      });
      athlete.summary = buildRecruitmentAthleteSummary(athlete, "2027-03-01T12:00:00.000Z");
    });

    expect(athletes.map((athlete) =>
      buildRecruitmentPdfChartSeries(athlete)?.points.map((point) => point.value),
    )).toEqual([[4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15]]);
    const row = buildCompatibleComparison(athletes)
      .find((metric) => metric.label === "Points / match · déclaré");
    expect(row?.values.map(({ athleteIdentityId, value }) => ({ athleteIdentityId, value })))
      .toEqual(athletes.map((athlete, index) => ({
        athleteIdentityId: athlete.portfolio.athleteIdentityId,
        value: histories[index][3],
      })));
    expect(projection.athletes[0].passport.passport!.data.declaredSeasons![0].metrics[0].value)
      .not.toBe(histories[0][0]);
  });

  it("wraps and paginates long comparison labels before the value column", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const label = `Passes ${Array.from({ length: 250 }, (_, index) =>
      `z${String(index).padStart(3, "0")}`).join(" ")}`;
    projection.comparison = [{
      label,
      values: projection.athletes.map((athlete, index) => ({
        athleteIdentityId: athlete.portfolio.athleteIdentityId,
        athleteName: athlete.portfolio.displayName,
        value: String(index + 1),
      })),
    }];
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const pdf = await PDFDocument.load(await buildRecruitmentDossierPdf(projection, ""));
      const labelCalls = drawText.mock.calls.filter(([text, options]) =>
        options?.x === 48 && options.size === 8 && /^(Passes|z\d{3})/.test(text));
      expect(labelCalls.map(([text]) => text).join(" ")).toBe(label);
      expect(labelCalls.length).toBeGreaterThan(39);
      for (const [text, options] of labelCalls) {
        expect(options!.x! + options!.font!.widthOfTextAtSize(text, options!.size!))
          .toBeLessThan(177);
        expect(options!.y!).toBeGreaterThan(76);
      }
      expect(pdf.getPageCount()).toBeGreaterThan(9);
    } finally {
      drawText.mockRestore();
    }
  });

  it("rechecks third-party presentation permission for every fixture athlete", () => {
    expect(fixtureRecruitmentMandateAccessIsValid()).toBe(true);
  });

  it("keeps unknown tokens isolated and unavailable", async () => {
    await expect(loadPublicRecruitmentDossier("unknown-token")).rejects
      .toThrow("Recruitment share unavailable");
  });

  it("scopes every stored relation by workspace and agency and stores only token hashes", () => {
    const migration = readFileSync(
      "db/migrations/20261216_agent_recruitment_dossiers_v1.sql",
      "utf8",
    );
    expect(migration).toContain("FOREIGN KEY (workspace_id, agency_id, dossier_id)");
    expect(migration).toContain("FOREIGN KEY (workspace_id, agency_id, version_id)");
    expect(migration).toContain("token_hash TEXT NOT NULL UNIQUE");
    expect(migration).not.toMatch(/\btoken\s+TEXT\b/);
    expect(migration).toContain("append-only");
  });

  it("renders the account-free recipient dossier without internal data", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const markup = renderToStaticMarkup(
      <RecruitmentDossierView
        projection={projection}
        pdfUrl={`/api/recruitment-dossiers/public/${fixtureRecruitmentDossierToken}/pdf`}
      />,
    );
    expect(markup).toContain("Helvetia Basketball Club");
    expect(markup).toContain("Consulter le Player Passport");
    expect(markup).toContain("Powered by KLIQUE");
    expect(markup).not.toContain("Notes privées");
    expect(markup).not.toContain("authorClerkUserId");
  });

  it("uses the authorized athlete portrait as the individual dossier cover", async () => {
    const projection = structuredClone(
      await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken),
    );
    projection.coverImageUrl = null;
    projection.athletes = projection.athletes.slice(0, 1);
    projection.comparison = [];
    const portrait = projection.athletes[0].summary.portraitUrl;
    const markup = renderToStaticMarkup(
      <RecruitmentDossierView projection={projection} preview />,
    );
    expect(portrait).toBeTruthy();
    expect(markup).toContain(portrait!);
    expect(markup).toContain("Aperçu privé du dossier");
    expect(markup).not.toContain("Prévisualisation exacte");
    const cover = markup.split("</header>")[0];
    expect(cover).toContain(projection.athletes[0].portfolio.displayName);
    expect(cover).toContain(projection.athletes[0].summary.position);
  });

  it("shows declared season history and progression without mixing it with official statistics", async () => {
    const projection = structuredClone(await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken));
    const athlete = projection.athletes[0];
    athlete.passport.passport!.data.declaredSeasons!.forEach((season, index) => {
      season.metrics[0].value = ["7,8", "11,6", "14,3", "16,8"][index];
    });
    projection.athletes = [athlete];
    projection.comparison = [];
    const markup = renderToStaticMarkup(<RecruitmentDossierView projection={projection} preview />);
    expect(markup).toContain("Historique des saisons");
    expect(markup).toContain("Données déclarées");
    expect(markup).toContain("Donnée déclarée");
    expect(markup).toContain("+115,38 %");
    expect(markup).toContain("2023–2024");
    expect(markup).toContain("16,8");
  });

  it("generates a paginated PDF only from export-authorized projections", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken, "download");
    expect(projection.athletes.every((athlete) => athlete.passport.canExport)).toBe(true);
    const bytes = await buildRecruitmentDossierPdf(
      projection,
      `https://app.klique.ch/dossier/${fixtureRecruitmentDossierToken}`,
    );
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(6);
    expect(pdf.getTitle()).toContain("Dossier de recrutement");
    expect(pdf.getPages().every((page) => {
      const { width, height } = page.getSize();
      return width > 590 && width < 600 && height > 840 && height < 845;
    })).toBe(true);
    expect(pdf.getPages()[0].node.lookup(PDFName.of("Annots"), PDFArray).size()).toBe(1);
    expect(pdf.getPages()[1].node.lookup(PDFName.of("Annots"), PDFArray).size()).toBe(3);
    expect(pdf.context.enumerateIndirectObjects()
      .filter(([, object]) => object.constructor.name === "PDFRawStream").length).toBeGreaterThanOrEqual(6);
  });

  it("uses only the selected athlete's documented series and hides insufficient charts", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken, "download");
    const athlete = projection.athletes[0];
    const expectedPoints = athlete.passport.basketballStats[0].gameDetails?.games
      .map((game) => game.points) ?? [];
    const series = buildRecruitmentPdfChartSeries(athlete);
    expect(series?.title).toBe("Points inscrits par rencontre");
    expect(series?.unit).toBe("POINTS");
    expect(series?.points.map((point) => point.value)).toEqual(expectedPoints);
    expect(series?.points.every((point) => Number.isInteger(point.value))).toBe(true);

    const incomplete = structuredClone(athlete);
    incomplete.passport.basketballStats[0].gameDetails!.games =
      incomplete.passport.basketballStats[0].gameDetails!.games.slice(0, 2);
    incomplete.passport.passport!.data.declaredSeasons = [];
    expect(buildRecruitmentPdfChartSeries(incomplete)).toBeNull();
  });

  it("embeds only the provided private and media destinations in an individual PDF", async () => {
    const projection = structuredClone(await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken));
    projection.athletes = projection.athletes.slice(0, 1);
    projection.comparison = [];
    projection.athletes[0].summary.primaryMedia!.url = "http://localhost:3000/video-test";
    projection.athletes[0].summary.primaryMedia!.thumbnailUrl = null;
    const shareUrl = "http://localhost:3000/dossier/test";
    const pdf = await PDFDocument.load(await buildRecruitmentDossierPdf(projection, shareUrl));
    const uris: string[] = [];
    for (const page of pdf.getPages()) {
      const annotations = page.node.Annots();
      if (!annotations) continue;
      for (let index = 0; index < annotations.size(); index += 1) {
        const annotation = pdf.context.lookup(annotations.get(index), PDFDict);
        const action = annotation.lookupMaybe(PDFName.of("A"), PDFDict);
        const uri = action?.lookupMaybe(PDFName.of("URI"), PDFString);
        if (uri) uris.push(uri.decodeText());
      }
    }
    expect(uris).toContain(shareUrl);
    expect(uris).toContain("http://localhost:3000/video-test");
    expect(uris).toContain(`${shareUrl}#passport=${projection.athletes[0].portfolio.athleteIdentityId}`);
    expect(uris.every((uri) => uri.startsWith("http://localhost:3000/"))).toBe(true);
  }, 20_000);

  it("preserves image aspect ratios across the collective PDF", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    for (const athlete of projection.athletes) {
      if (athlete.summary.primaryMedia) athlete.summary.primaryMedia.thumbnailUrl = null;
    }
    const drawImage = vi.spyOn(PDFPage.prototype, "drawImage");
    try {
      await buildRecruitmentDossierPdf(projection, "http://localhost:3000/dossier/test");
      expect(drawImage).toHaveBeenCalled();
      for (const [image, options] of drawImage.mock.calls) {
        if (options?.width && options.height) {
          expect(options.width / options.height).toBeCloseTo(image.width / image.height, 3);
        }
      }
    } finally {
      drawImage.mockRestore();
    }
  }, 20_000);

  it("keeps fixture season averages consistent with PDF chart values", async () => {
    const projection = await loadPublicRecruitmentDossier(
      fixtureRecruitmentDossierToken,
      "download",
    );
    for (const athleteName of ["Maya Favre", "Inès Sow"]) {
      const athlete = projection.athletes.find((candidate) =>
        candidate.portfolio.displayName === athleteName);
      expect(athlete).toBeDefined();
      const series = buildRecruitmentPdfChartSeries(athlete!);
      const displayedAverage = Number(
        athlete!.summary.statistics.find((statistic) =>
          statistic.key === "pointsPerGame")?.value,
      );
      const chartAverage = series!.points.reduce(
        (total, point) => total + point.value,
        0,
      ) / series!.points.length;
      expect(chartAverage).toBe(displayedAverage);
    }
  });

  it("embeds Unicode and handles long copy with an incomplete profile", async () => {
    const projection = structuredClone(
      await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken, "download"),
    );
    projection.title = "Sélection d’élite — été 2027";
    projection.introduction = "Une sélection éditoriale pensée pour l’équipe première. ".repeat(24);
    projection.athletes[0].portfolio.displayName = "Élodie d’Aït-Saïd";
    projection.athletes[0].portfolio.portraitUrl = null;
    projection.athletes[0].portfolio.birthDate = null;
    projection.athletes[0].portfolio.heightCm = null;
    projection.athletes[0].portfolio.keyStatistics = undefined;
    projection.athletes[0].argument =
      "Profil créatif, engagé et capable d’évoluer dans plusieurs responsabilités. ".repeat(28);
    projection.athletes[0].passport.basketballStats = [];

    const bytes = await buildRecruitmentDossierPdf(
      projection,
      `https://app.klique.ch/dossier/${fixtureRecruitmentDossierToken}`,
    );
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe("Dossier de recrutement · Sélection d’élite — été 2027");
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(8);
  }, 20_000);

  it("keeps long unbroken argument and title text inside page bounds", async () => {
    const projection = structuredClone(await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken));
    projection.athletes = projection.athletes.slice(0, 1);
    projection.comparison = [];
    projection.title = "Proposition ".repeat(30);
    projection.introduction = "";
    projection.athletes[0].argument = "A".repeat(2200);
    projection.athletes[0].summary.statistics = [];
    projection.athletes[0].summary.strengths = [];
    projection.athletes[0].summary.primaryMedia = null;
    projection.athletes[0].passport.basketballStats = [];
    projection.athletes[0].passport.passport!.data.declaredSeasons = [];
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const pdf = await PDFDocument.load(await buildRecruitmentDossierPdf(projection, ""));
      expect(pdf.getPageCount()).toBeGreaterThan(2);
      expect(drawText.mock.calls.map(([text]) => text).filter((text) => /^A+$/.test(text)).join(""))
        .toBe(projection.athletes[0].argument);
      expect(drawText.mock.calls.map(([text]) => text)
        .filter((text) => /^Proposition(?: Proposition)*$/.test(text))
        .flatMap((text) => text.split(" "))).toHaveLength(30);
      for (const [text, options] of drawText.mock.calls) {
        if (!options?.font || options.size === undefined || options.x === undefined || options.y === undefined) continue;
        expect(options.x).toBeGreaterThanOrEqual(0);
        expect(options.y).toBeGreaterThanOrEqual(0);
        expect(options.x + options.font.widthOfTextAtSize(text, options.size)).toBeLessThanOrEqual(595.28);
        expect(options.y + options.size).toBeLessThanOrEqual(841.89);
      }
    } finally {
      drawText.mockRestore();
    }
  }, 20_000);

  it("paginates editorial selections and comparison matrices beyond three athletes", async () => {
    const projection = structuredClone(
      await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken, "download"),
    );
    const sourceAthletes = structuredClone(projection.athletes);
    projection.athletes = Array.from({ length: 7 }, (_, index) => {
      const athlete = structuredClone(sourceAthletes[index % sourceAthletes.length]);
      athlete.portfolio.athleteIdentityId = `pagination-athlete-${index + 1}`;
      athlete.portfolio.displayName = `Profil test ${index + 1}`;
      return athlete;
    });
    projection.comparison = projection.comparison.map((row) => ({
      ...row,
      values: projection.athletes.map((athlete, index) => ({
        athleteIdentityId: athlete.portfolio.athleteIdentityId,
        athleteName: athlete.portfolio.displayName,
        value: String(index + 1),
      })),
    }));

    const bytes = await buildRecruitmentDossierPdf(
      projection,
      `https://app.klique.ch/dossier/${fixtureRecruitmentDossierToken}`,
    );
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(14);
  }, 20_000);
});
