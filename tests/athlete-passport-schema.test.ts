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
const sportingProjectMigration = readFileSync(
  "db/migrations/20261207_athlete_passport_sporting_project_v4.sql",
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

  it("adds the optional sporting project and two distinct centimeter measures", () => {
    expect(sportingProjectMigration).toContain(
      "ADD COLUMN IF NOT EXISTS sporting_project JSONB NOT NULL DEFAULT '{}'::jsonb",
    );
    expect(sportingProjectMigration).toContain(
      "ADD COLUMN IF NOT EXISTS wingspan_cm SMALLINT NULL",
    );
    expect(sportingProjectMigration).toContain(
      "ADD COLUMN IF NOT EXISTS standing_reach_cm SMALLINT NULL",
    );
    expect(sportingProjectMigration).toContain(
      "CHECK (jsonb_typeof(sporting_project) = 'object')",
    );
    expect(sportingProjectMigration).toContain(
      "wingspan_cm IS NULL OR wingspan_cm BETWEEN 50 AND 400",
    );
    expect(sportingProjectMigration).toContain(
      "standing_reach_cm IS NULL OR standing_reach_cm BETWEEN 50 AND 400",
    );
  });
});
