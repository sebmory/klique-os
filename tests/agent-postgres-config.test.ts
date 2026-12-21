import { afterEach, describe, expect, it, vi } from "vitest";
import { getAgentSql } from "@/lib/agents/postgres";

describe("Agent PostgreSQL configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the shared PostgreSQL aliases when DATABASE_URL is absent", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv(
      "POSTGRES_DATABASE_URL",
      "postgresql://user:password@localhost:5432/klique_test",
    );

    expect(getAgentSql()).toBeTypeOf("function");
  });

  it("preserves strict Production target validation", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(
      "DATABASE_URL",
      "postgresql://user:password@ep-main.eu.neon.tech/neondb",
    );
    vi.stubEnv(
      "POSTGRES_URL",
      "postgresql://user:password@ep-preview.eu.neon.tech/neondb",
    );

    expect(() => getAgentSql()).toThrow("Cible PostgreSQL refusee en Production");
  });
});
