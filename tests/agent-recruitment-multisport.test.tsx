import { PDFDocument, PDFPage } from "pdf-lib";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecruitmentDossierView } from "@/components/agent/RecruitmentDossierView";
import { badmintonPassportLocalFixture } from "@/lib/athlete-passports/badminton-local-fixture";
import { buildAthletePassportFootballFixture } from "@/lib/athlete-passports/football-local-fixture";
import { fixtureRecruitmentDossierToken, loadPublicRecruitmentDossier } from "@/lib/agents/recruitment-dossiers";
import { buildRecruitmentDossierPdf, buildRecruitmentPdfChartSeries } from "@/lib/agents/recruitment-pdf";
import { buildRecruitmentAthleteSummary } from "@/lib/agents/recruitment-presentation";

describe("Dossiers de recrutement multisports", () => {
  beforeEach(() => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    vi.stubEnv("KLIQUE_AGENT_ACCESS_ENABLED", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("keeps a declared football source distinct from official data", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const athlete = structuredClone(projection.athletes[0]);
    athlete.portfolio.sport = "Football";
    athlete.passport.basketballStats = [];
    athlete.passport.footballData = buildAthletePassportFootballFixture("outfield");
    athlete.passport.passport!.data.sport = "Football";
    athlete.passport.passport!.data.declaredSeasons = [];
    const summary = buildRecruitmentAthleteSummary(athlete, projection.generatedAt);
    expect(summary.statistics.length).toBeGreaterThan(0);
    expect(summary.statistics.every((statistic) => statistic.provenance === "declared")).toBe(true);
  });

  it("keeps badminton ranking series in one family and discipline without media", async () => {
    const projection = structuredClone(await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken));
    const athlete = projection.athletes[0];
    athlete.portfolio.sport = "Badminton";
    athlete.portfolio.portraitUrl = null;
    athlete.portfolio.keyStatistics = [];
    athlete.passport.basketballStats = [];
    athlete.passport.badmintonData = structuredClone(badmintonPassportLocalFixture);
    athlete.passport.passport!.data.sport = "Badminton";
    athlete.passport.passport!.data.declaredSeasons = [];
    athlete.passport.passport!.data.portraitUrl = null;
    athlete.passport.passport!.data.mediaLinks = [];
    athlete.summary = buildRecruitmentAthleteSummary(athlete, projection.generatedAt);
    projection.athletes = [athlete];
    projection.coverImageUrl = null;
    projection.comparison = [];
    expect(buildRecruitmentPdfChartSeries(athlete)?.points.map((point) => point.value))
      .toEqual([388, 240, 188, 154]);
    const markup = renderToStaticMarkup(<RecruitmentDossierView projection={projection} />);
    expect(markup).toContain("Portrait non disponible");
    expect(markup).not.toContain("Vidéo principale");
    expect(markup).toContain('data-statistics="false"');
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const pdf = await PDFDocument.load(await buildRecruitmentDossierPdf(projection, ""));
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
      const ticks = drawText.mock.calls
        .filter(([, options]) => options?.x === 41)
        .map(([text]) => Number(text.replace(",", ".")));
      expect(ticks).toHaveLength(3);
      expect(ticks[0]).toBeGreaterThan(ticks[2]);
    } finally {
      drawText.mockRestore();
    }
  }, 20_000);
});
