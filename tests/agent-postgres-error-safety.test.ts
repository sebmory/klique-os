import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(async () => {
    throw Object.assign(
      new Error("duplicate key value violates unique constraint agency_secret_key"),
      { code: "23505" },
    );
  }),
}));

vi.mock("@neondatabase/serverless", () => ({
  neon: () => mocks.query,
}));

vi.mock("@/lib/postgres-config", () => ({
  resolvePostgresTarget: () => ({
    databaseUrl: "postgresql://local.invalid/test",
  }),
}));

import { getAgentSql } from "@/lib/agents/postgres";

describe("Agent PostgreSQL error safety", () => {
  it("replaces raw driver errors with a public-safe message", async () => {
    const sql = getAgentSql();

    await expect(sql`SELECT 1`).rejects.toThrow(
      "Le service Agent est momentanément indisponible.",
    );
  });
});
