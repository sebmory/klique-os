import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queries: [] as string[],
  values: [] as unknown[][],
  results: [] as Array<Array<Record<string, unknown>>>,
  sql: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    mocks.queries.push(Array.from(strings).join("?"));
    mocks.values.push(values);
    return mocks.results.shift() ?? [];
  }),
}));

vi.mock("@/lib/agents/postgres", () => ({
  getAgentSql: () => mocks.sql,
}));

import { decidePermissionExtensionRequest } from "@/lib/agents/permission-extensions";

describe("permission extension decision PostgreSQL regressions", () => {
  beforeEach(() => {
    mocks.queries.length = 0;
    mocks.values.length = 0;
    mocks.results.length = 0;
    mocks.sql.mockClear();
  });

  it("keeps acceptance arrays typed through the atomic decision", async () => {
    mocks.results.push(
      [{
        id: "11111111-1111-4111-8111-111111111111",
        athlete_name: "Lucas Mercier",
        agency_name: "Pilot Agency",
        agency_legal_name: "",
        agency_contact_email: "agency@example.test",
        agency_phone: "",
        agency_website: "",
        agency_logo_url: null,
        current_permissions: ["profile"],
        minor_status: "adult",
        message: "",
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        requested_permissions: ["exports"],
      }],
      [{ mandate_id: "22222222-2222-4222-8222-222222222222" }],
    );

    await expect(decidePermissionExtensionRequest("token-hash", {
      signerName: "Lucas Mercier",
      decisions: { exports: "accepted" },
    })).resolves.toEqual({
      status: "accepted",
      acceptedPermissions: ["exports"],
      refusedPermissions: [],
    });

    expect(mocks.queries).toHaveLength(2);
    expect(mocks.queries[1]).toContain("cardinality(?::text[])");
    expect(mocks.queries[1]).toContain("'acceptedPermissions', ?::text[]");
    expect(mocks.queries[1]).toContain("'refusedPermissions', ?::text[]");
    expect(mocks.queries[1]).toContain("permissions = consent.permissions");
    expect(mocks.queries[1]).toContain("SET status = 'used', used_at = NOW()");
    expect(mocks.values[1]).toContainEqual(["profile", "exports"]);
  });
});
