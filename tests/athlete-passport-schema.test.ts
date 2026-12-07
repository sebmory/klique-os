import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "db/migrations/20261207_athlete_passports_v1.sql",
  "utf8",
).replace(/\s+/g, " ");

describe("Athlete Passport schema", () => {
  it("creates one private versioned draft per workspace athlete", () => {
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS athlete_passports");
    expect(migration).toContain("UNIQUE (workspace_id, athlete_id)");
    expect(migration).toContain("status TEXT NOT NULL DEFAULT 'draft'");
    expect(migration).toContain("visibility TEXT NOT NULL DEFAULT 'private'");
    expect(migration).toContain("version INTEGER NOT NULL DEFAULT 1");
    expect(migration).toContain("created_by_clerk_user_id TEXT NOT NULL");
    expect(migration).toContain("updated_by_clerk_user_id TEXT NOT NULL");
    expect(migration).toContain("created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()");
    expect(migration).toContain("updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()");
  });

  it("stores only the structured Lot 1 fields", () => {
    for (const column of [
      "athlete_name",
      "sport",
      "club_team",
      "position_discipline",
      "short_presentation",
      "portrait_url",
    ]) {
      expect(migration).toContain(column);
    }
    expect(migration).not.toContain("share_token");
    expect(migration).not.toContain("agent_id");
    expect(migration).not.toContain("published");
  });
});
