import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  resolvePermissionExtensionDecision,
} from "@/lib/agents/permission-extensions";
import {
  fixtureRecruitmentDossierToken,
  loadPublicRecruitmentDossier,
} from "@/lib/agents/recruitment-dossiers";
import { buildRecruitmentAthleteSummary } from "@/lib/agents/recruitment-presentation";
import {
  filterAgentFootballData,
  filterAgentPassportData,
  preserveRestrictedPassportData,
} from "@/lib/agents/passports";
import { emptyAthletePassportFootballData } from "@/lib/athlete-passports/football-history-repository";
import { fixtureMandates } from "@/lib/agents/fixtures";
import { buildRecruitmentPdfChartSeries } from "@/lib/agents/recruitment-pdf";
import { summarizeRecruitmentShares } from "@/lib/agents/recruitment-domain";
import { buildAgentPermissionExtensionEmail } from "@/lib/transactional-email/templates/agent-permission-extension";

describe("Agent V3.4 permission extensions", () => {
  it("preserves every existing permission and applies each new decision independently", () => {
    const result = resolvePermissionExtensionDecision(
      ["profile", "availability"],
      ["media", "contact", "exports"],
      {
        media: "accepted",
        contact: "refused",
        exports: "accepted",
      },
    );
    expect(result.status).toBe("partially_accepted");
    expect(result.acceptedPermissions).toEqual(["media", "exports"]);
    expect(result.refusedPermissions).toEqual(["contact"]);
    expect(result.mergedPermissions).toEqual([
      "profile",
      "media",
      "availability",
      "exports",
    ]);
  });

  it("keeps current rights unchanged after a complete refusal", () => {
    const result = resolvePermissionExtensionDecision(
      ["profile", "statistics"],
      ["media", "exports"],
      { media: "refused", exports: "refused" },
    );
    expect(result.status).toBe("refused");
    expect(result.mergedPermissions).toEqual(["profile", "statistics"]);
  });

  it("rejects incomplete decisions and invalid permission dependencies", () => {
    expect(() => resolvePermissionExtensionDecision(
      ["profile"],
      ["media", "exports"],
      { media: "accepted" },
    )).toThrow("Invalid permission extension decision");
    expect(() => resolvePermissionExtensionDecision(
      ["availability"],
      ["statistics"],
      { statistics: "accepted" },
    )).toThrow("Invalid permission extension decision");
  });

  it("stores per-right decisions behind hashed one-use expiring tokens", () => {
    const migration = readFileSync(
      "db/migrations/20261223_agent_permission_extensions_v1.sql",
      "utf8",
    );
    expect(migration).toContain("agent_mandate_permission_request_items");
    expect(migration).toContain("decision IN ('pending', 'accepted', 'refused')");
    expect(migration).toContain(
      "agent_mandate_permission_request_items_decision_state_check",
    );
    expect(migration).toContain("token_hash TEXT NOT NULL UNIQUE");
    expect(migration).toContain("status IN ('active', 'used', 'expired', 'revoked')");
    expect(migration).toContain("agent_mandate_permission_request_outbox");
    expect(migration).toContain(
      "UNIQUE (workspace_id, agency_id, mandate_id, id, recipient_email)",
    );
    expect(migration).toContain("FOREIGN KEY (request_id, token_id)");
    expect(migration).not.toMatch(/\btoken\s+TEXT\b/);
  });

  it("builds a privacy-preserving email that explains individual decisions", () => {
    const email = buildAgentPermissionExtensionEmail({
      recipientEmail: "athlete@example.test",
      athleteName: "Maya Favre",
      agencyName: "KLIQUE Agency",
      agencyContactEmail: "agent@example.test",
      requestedPermissions: ["media", "exports"],
      message: "Le club demande une présentation vidéo.",
      requestUrl: "https://app.klique.ch/agent/permission-request?token=private",
      expiresAt: "2027-01-15T12:00:00.000Z",
      minorStatus: "adult",
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    });
    expect(email.text).toContain("Chaque droit peut être accepté ou refusé séparément");
    expect(email.text).toContain("Les droits déjà accordés resteront inchangés");
    expect(email.text).toContain("Médias");
    expect(email.text).toContain("Exports");
    expect(email.replyTo?.email).toBe("agent@example.test");
  });
});

describe("Agent V3.4 recruitment presentation", () => {
  beforeEach(() => {
    vi.stubEnv("KLIQUE_AGENT_FIXTURES_ENABLED", "true");
    vi.stubEnv("KLIQUE_AGENT_ACCESS_ENABLED", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("aggregates every share without losing individual link history", () => {
    const tracking = summarizeRecruitmentShares([
      {
        id: "share-1",
        status: "revoked",
        expiresAt: "2027-01-01T00:00:00.000Z",
        lastViewedAt: "2026-12-10T10:00:00.000Z",
        viewCount: 4,
        downloadCount: 1,
        revokedAt: "2026-12-11T10:00:00.000Z",
        createdAt: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "share-2",
        status: "active",
        expiresAt: "2027-02-01T00:00:00.000Z",
        lastViewedAt: "2026-12-15T12:00:00.000Z",
        viewCount: 7,
        downloadCount: 3,
        revokedAt: null,
        createdAt: "2026-12-12T10:00:00.000Z",
      },
    ]);
    expect(tracking).toEqual({
      viewCount: 11,
      downloadCount: 4,
      lastViewedAt: "2026-12-15T12:00:00.000Z",
    });
  });

  it("reuses V3.3.1 declared metric normalization and labels its provenance", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const athlete = structuredClone(projection.athletes[0]);
    athlete.passport.basketballStats = [];
    athlete.passport.footballData = null;
    const source = {
      argument: athlete.argument,
      portfolio: athlete.portfolio,
      passport: athlete.passport,
    };
    const summary = buildRecruitmentAthleteSummary(source, "2027-03-01T12:00:00.000Z");
    expect(summary.season).toBe("2026–2027");
    expect(summary.statistics.map((statistic) => statistic.label).slice(0, 4)).toEqual([
      "Points / match",
      "Passes décisives / match",
      "Rebonds / match",
      "Minutes / match",
    ]);
    expect(summary.statistics.every((statistic) =>
      statistic.provenance === "declared")).toBe(true);
    expect(summary.primaryMedia?.youtubeId).toBe("aqz-KE-bpKQ");
  });

  it("keeps incomplete profiles renderable without inventing values", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const athlete = structuredClone(projection.athletes[0]);
    athlete.passport.basketballStats = [];
    athlete.passport.footballData = null;
    athlete.passport.passport!.data.declaredSeasons = [];
    athlete.passport.passport!.data.nationalities = [];
    athlete.passport.passport!.data.birthDate = null;
    athlete.passport.passport!.data.heightCm = null;
    athlete.passport.passport!.data.weightKg = null;
    athlete.portfolio.keyStatistics = [];
    athlete.portfolio.country = "";
    athlete.portfolio.birthDate = null;
    athlete.portfolio.heightCm = null;
    const source = {
      argument: athlete.argument,
      portfolio: athlete.portfolio,
      passport: athlete.passport,
    };
    const summary = buildRecruitmentAthleteSummary(source, "2027-03-01T12:00:00.000Z");
    expect(summary.age).toBeNull();
    expect(summary.nationalities).toEqual([]);
    expect(summary.heightCm).toBeNull();
    expect(summary.weightKg).toBeNull();
    expect(summary.statistics).toEqual([]);
  });

  it("removes media, declared statistics and availability when those rights are missing", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const data = projection.athletes[0].passport.passport!.data;
    const filtered = filterAgentPassportData(data, ["profile"]);
    expect(filtered.portraitUrl).toBeNull();
    expect(filtered.gallery).toEqual([]);
    expect(filtered.mediaLinks).toEqual([]);
    expect(filtered.declaredSeasons).toEqual([]);
    expect(filtered.sportingProject.availability).toBe("");
    expect(data.declaredSeasons?.length).toBeGreaterThan(0);
    expect(filterAgentPassportData(data, ["profile", "statistics", "media", "availability"]))
      .toEqual(data);
    const saved = preserveRestrictedPassportData(filtered, data, ["profile"]);
    expect(saved.portraitUrl).toBe(data.portraitUrl);
    expect(saved.gallery).toEqual(data.gallery);
    expect(saved.mediaLinks).toEqual(data.mediaLinks);
    expect(saved.declaredSeasons).toEqual(data.declaredSeasons);
    expect(saved.sportingProject.availability).toBe(data.sportingProject.availability);
    expect(() => preserveRestrictedPassportData(
      { ...filtered, portraitUrl: data.portraitUrl },
      data,
      ["profile"],
    )).toThrow("Mandate access denied: media");
    expect(() => preserveRestrictedPassportData(data, data, ["profile"]))
      .toThrow("Mandate access denied");
  });

  it("rechecks withdrawn rights for public viewing and export", async () => {
    const initial = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const selected = fixtureMandates.filter((mandate) => initial.athletes.some((athlete) =>
      athlete.portfolio.athleteIdentityId === mandate.athleteIdentityId));
    const originalPermissions = selected.map((mandate) => mandate.permissions);
    try {
      selected[0].permissions = selected[0].permissions.filter((permission) =>
        !["media", "statistics", "availability", "exports"].includes(permission));
      const view = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
      const restricted = view.athletes.find((athlete) =>
        athlete.portfolio.athleteIdentityId === selected[0].athleteIdentityId)!;
      expect(restricted.summary.portraitUrl).toBeNull();
      expect(restricted.summary.primaryMedia).toBeNull();
      expect(restricted.summary.statistics).toEqual([]);
      expect(restricted.summary.availability).toBe("");
      const exported = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken, "download");
      expect(exported.athletes).toHaveLength(initial.athletes.length - 1);
      expect(exported.athletes.some((athlete) =>
        athlete.portfolio.athleteIdentityId === selected[0].athleteIdentityId)).toBe(false);
      selected.forEach((mandate) => {
        mandate.permissions = mandate.permissions.filter((permission) => permission !== "exports");
      });

      await expect(loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken, "download"))
        .rejects.toThrow("Recruitment export unavailable");
    } finally {
      selected.forEach((mandate, index) => {
        mandate.permissions = originalPermissions[index];
      });
    }
  });

  it("removes football highlights and availability independently of statistics rights", () => {
    const data = {
      ...emptyAthletePassportFootballData(),
      profile: {
        birthDate: null,
        nationalities: [],
        heightCm: null,
        weightKg: null,
        shirtNumber: null,
        club: "Club de test",
        team: "",
        division: "",
        strongFoot: null,
        primaryPosition: null,
        secondaryPositions: [],
        sportingPresentation: "",
        qualities: [],
        project: "",
        languages: [],
        education: "",
        videoLinks: [{ label: "Vidéo privée", url: "http://localhost/private-video" }],
      },
      availability: {
        contractStatus: "free_agent" as const,
        availableFrom: "2027-07-01",
        openToTrials: true,
        contactAuthorized: true,
        soughtLevel: "",
        mobility: "",
        soughtRegions: [],
        soughtCountries: [],
        representation: "",
      },
      highlights: [{
        id: "fixture-highlight",
        label: "Video privée",
        url: "http://localhost/video",
        eventDate: null,
        opponent: "",
        competition: "",
      }],
    };
    const restricted = filterAgentFootballData(data, ["profile", "statistics"]);
    expect(restricted.availability).toBeNull();
    expect(restricted.highlights).toEqual([]);
    expect(restricted.profile?.videoLinks).toEqual([]);
    expect(restricted.profile?.club).toBe(data.profile.club);
    const withMedia = filterAgentFootballData(data, ["profile", "statistics", "media"]);
    expect(withMedia.highlights).toEqual(data.highlights);
    expect(withMedia.profile?.videoLinks).toEqual(data.profile.videoLinks);
    expect(withMedia.availability).toBeNull();
    const withAvailability = filterAgentFootballData(data, ["profile", "statistics", "availability"]);
    expect(withAvailability.availability).toEqual(data.availability);
    expect(withAvailability.profile?.videoLinks).toEqual([]);
    expect(data.profile.videoLinks).toEqual([{ label: "Vidéo privée", url: "http://localhost/private-video" }]);
    expect(data.highlights).toHaveLength(1);
    expect(filterAgentFootballData({ ...data, profile: null }, ["profile", "statistics"]).profile)
      .toBeNull();
  });

  it("charts declared season averages with accurate absolute and relative progression", async () => {
    const projection = await loadPublicRecruitmentDossier(fixtureRecruitmentDossierToken);
    const athlete = structuredClone(projection.athletes[0]);
    athlete.passport.basketballStats = [];
    athlete.passport.passport!.data.declaredSeasons!.forEach((season, index) => {
      season.metrics[0].value = ["7,8", "11,6", "14,3", "16,8"][index];
    });
    const series = buildRecruitmentPdfChartSeries(athlete);
    expect(series?.points.map((point) => point.value)).toEqual([7.8, 11.6, 14.3, 16.8]);
    expect(series?.title).toContain("données déclarées");
    expect(series?.progress).toContain("+9");
    expect(series?.progress).toContain("+115,38 %");
    athlete.passport.passport!.data.declaredSeasons = [];
    expect(buildRecruitmentPdfChartSeries(athlete)).toBeNull();
  });
});
