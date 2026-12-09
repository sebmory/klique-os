import { describe, expect, it, vi } from "vitest";
import {
  PermanentAthleteIdAssignmentError,
  planPermanentAthleteIdAssignment,
} from "@/lib/google-sheets";
import {
  createPermanentAthleteIdHandler,
} from "@/app/api/admin/athletes/permanent-id/route";

const headers = ["Nom", "Sport", "athleteId"];

describe("permanent athleteId assignment", () => {
  it("plans a single blank cell only when the name and athleteId are unique", () => {
    expect(planPermanentAthleteIdAssignment(
      headers,
      [
        ["Antoine Majeux", "Badminton", "antoine-majeux"],
        ["Yann Tercier", "Badminton", ""],
      ],
      "Yann Tercier",
      "yann-tercier",
    )).toEqual({
      status: "ready",
      athleteName: "Yann Tercier",
      athleteId: "yann-tercier",
      sheetRow: 5,
      columnIndex: 2,
    });
  });

  it("stops on duplicate names or an athleteId owned by another row", () => {
    expect(() => planPermanentAthleteIdAssignment(
      headers,
      [
        ["Yann Tercier", "Badminton", ""],
        ["Yann Tercier", "Badminton", ""],
      ],
      "Yann Tercier",
      "yann-tercier",
    )).toThrowError(expect.objectContaining({ code: "duplicate_athlete_name" }));

    expect(() => planPermanentAthleteIdAssignment(
      headers,
      [
        ["Yann Tercier", "Badminton", ""],
        ["Autre Athlète", "Basketball", "yann-tercier"],
      ],
      "Yann Tercier",
      "yann-tercier",
    )).toThrowError(expect.objectContaining({ code: "athlete_id_conflict" }));
  });

  it("allows only an active Admin and surfaces conflicts without writing", async () => {
    const assignAthleteId = vi.fn();
    const inspectAssignment = vi.fn().mockRejectedValue(
      new PermanentAthleteIdAssignmentError(
        "athlete_id_conflict",
        "L’athleteId appartient déjà à une autre ligne.",
      ),
    );
    const handler = createPermanentAthleteIdHandler({
      getAccess: vi.fn().mockResolvedValue({
        clerkUserId: "admin-1",
        role: "admin",
        status: "active",
        workspaceId: "workspace-1",
      }),
      inspectAssignment,
      assignAthleteId,
    });
    const response = await handler(new Request("http://localhost/api/admin/athletes/permanent-id", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "preview",
        athleteName: "Yann Tercier",
        athleteId: "yann-tercier",
      }),
    }));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      ok: false,
      code: "athlete_id_conflict",
    });
    expect(assignAthleteId).not.toHaveBeenCalled();
  });
});
