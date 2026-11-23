import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = {
  id: string;
  version: number;
  admin_status: string;
  football_resolution: string | null;
  dismissed_by_clerk_user_id: string | null;
  dismissed_at: string | null;
};

const state = vi.hoisted(() => ({
  rows: new Map<string, unknown>(),
  events: [] as unknown[][],
}));

// Applies the statements the way Postgres would, including the real table constraints.
vi.mock("@/lib/content-storage/db", () => ({
  createContentStorageClient: () => {
    const rows = state.rows as Map<string, Row>;
    const query = (text: string, params: unknown[]) => () => {
      if (text.includes("UPDATE sports_watch_candidates")) {
        const [, id, version, status, resolution, actor] = params as [
          string, string, number, string, string, string,
        ];
        const row = rows.get(id);
        if (!row || row.version !== version || row.admin_status !== "pending") return [];
        const next: Row = {
          ...row,
          admin_status: status,
          football_resolution: resolution,
          version: row.version + 1,
        };
        if (/dismissed_by_clerk_user_id\s*=/.test(text) && status === "dismissed") {
          next.dismissed_by_clerk_user_id = actor;
          next.dismissed_at = "2026-11-23T14:00:00.000Z";
        }
        if (next.admin_status === "dismissed"
          && (!next.dismissed_by_clerk_user_id?.trim() || !next.dismissed_at)) {
          throw new Error(
            'new row for relation "sports_watch_candidates" violates check constraint "sports_watch_candidates_dismissal_check"',
          );
        }
        rows.set(id, next);
        return [{ id }];
      }
      if (text.includes("INSERT INTO sports_watch_candidate_events")) {
        state.events.push(params);
        return [];
      }
      throw new Error(`Unexpected SQL: ${text}`);
    };
    return {
      query: (text: string, params: unknown[]) => query(text, params),
      transaction: async (queries: Array<() => unknown>) => queries.map((run) => run()),
    };
  },
}));

vi.mock("@/lib/sports-watch/activation", () => ({ isSportsWatchEnabled: () => true }));

vi.mock("@/lib/sports-watch/service", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/sports-watch/service")>(),
  requireSportsWatchAdmin: async () => ({ workspaceId: "ws", clerkUserId: "admin-1" }),
}));

vi.mock("@/lib/sports-watch/repository", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sports-watch/repository")>();
  return {
    ...actual,
    PostgresSportsWatchRepository: {
      ...actual.PostgresSportsWatchRepository,
      getCandidate: async (_workspace: string, id: string) => state.rows.get(id) ?? null,
    },
  };
});

import { PATCH } from "@/app/api/admin/sports-watch/football-candidates/[candidateId]/route";

const ids = {
  dismissed: "00000000-0000-4000-8000-000000000001",
  unverifiable: "00000000-0000-4000-8000-000000000002",
  incorrect: "00000000-0000-4000-8000-000000000003",
  bystander: "00000000-0000-4000-8000-000000000004",
};

const pending = (id: string): Row => ({
  id,
  version: 1,
  admin_status: "pending",
  football_resolution: null,
  dismissed_by_clerk_user_id: null,
  dismissed_at: null,
});

const patch = (id: string, resolution: string) => PATCH(
  new Request(`http://localhost/api/admin/sports-watch/football-candidates/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "resolve", expectedVersion: 1, resolution }),
  }),
  { params: Promise.resolve({ candidateId: id }) },
);

describe("football candidate resolution persistence", () => {
  beforeEach(() => {
    state.rows.clear();
    state.events.length = 0;
    Object.values(ids).forEach((id) => state.rows.set(id, pending(id)));
  });

  it("persists « Ne pas exploiter » with dismissal metadata without touching other candidates", async () => {
    const response = await patch(ids.dismissed, "not_exploitable");
    expect(response.status).toBe(200);
    expect((await patch(ids.unverifiable, "participation_unverifiable")).status).toBe(200);
    expect((await patch(ids.incorrect, "incorrect")).status).toBe(200);

    const rows = state.rows as Map<string, Row>;
    expect(rows.get(ids.dismissed)).toMatchObject({
      admin_status: "dismissed",
      football_resolution: "not_exploitable",
      dismissed_by_clerk_user_id: "admin-1",
      version: 2,
    });
    expect(rows.get(ids.dismissed)?.dismissed_at).not.toBeNull();
    expect(rows.get(ids.unverifiable)).toMatchObject({
      admin_status: "dismissed",
      football_resolution: "participation_unverifiable",
      dismissed_by_clerk_user_id: "admin-1",
    });
    expect(rows.get(ids.incorrect)).toMatchObject({
      admin_status: "rejected",
      football_resolution: "incorrect",
      dismissed_by_clerk_user_id: null,
      dismissed_at: null,
    });
    expect(rows.get(ids.bystander)).toEqual(pending(ids.bystander));
  });
});
