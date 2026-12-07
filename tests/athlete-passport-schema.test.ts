import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "db/migrations/20261207_athlete_passports_v1.sql",
  "utf8",
).replace(/\s+/g, " ");
const honoursMigration = readFileSync(
  "db/migrations/20261207_athlete_passport_honours_v2.sql",
  "utf8",
).replace(/\s+/g, " ");
const galleryMigration = readFileSync(
  "db/migrations/20261207_athlete_passport_gallery_v3.sql",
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

  it("adds structured private honours without changing Passport identity", () => {
    expect(honoursMigration).toContain(
      "ADD COLUMN IF NOT EXISTS honours JSONB NOT NULL DEFAULT '[]'::jsonb",
    );
    expect(honoursMigration).toContain("CHECK (jsonb_typeof(honours) = 'array')");
    expect(honoursMigration).not.toContain("share_token");
    expect(honoursMigration).not.toContain("published");
  });

  it("adds an ordered private gallery without public or sharing fields", () => {
    expect(galleryMigration).toContain(
      "ADD COLUMN IF NOT EXISTS gallery JSONB NOT NULL DEFAULT '[]'::jsonb",
    );
    expect(galleryMigration).toContain("CHECK (jsonb_typeof(gallery) = 'array')");
    expect(galleryMigration).not.toContain("share_token");
    expect(galleryMigration).not.toContain("published");
  });
});
