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
    expect(summary.statistics.map((statistic) => statistic.label)).toEqual([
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
});
