import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentAgencyAdmin } from "@/components/agent/AgentAgencyAdmin";
import { AgentAthleteOperations } from "@/components/agent/AgentAthleteOperations";
import { AgentStatusMessage } from "@/components/agent/AgentStatusMessage";
import {
  agentFeedback,
  agentPublicMessage,
} from "@/lib/agents/feedback";
import { normalizeAgentUrl } from "@/lib/agents/urls";

describe("Agent UX polish", () => {
  it("normalizes valid agency domains and rejects unsafe URLs", () => {
    expect(normalizeAgentUrl("klique.ch")).toBe("https://klique.ch/");
    expect(normalizeAgentUrl("https://agency.example/path")).toBe(
      "https://agency.example/path",
    );
    expect(() => normalizeAgentUrl("javascript:alert(1)")).toThrow(
      "Invalid agency URL",
    );
    expect(() => normalizeAgentUrl("not-a-domain")).toThrow(
      "Invalid agency URL",
    );
  });

  it("redacts technical database errors from user-facing messages", () => {
    expect(agentPublicMessage(
      new Error("duplicate key value violates unique constraint agent_agencies_pkey"),
      "Action impossible.",
    )).toBe("Action impossible.");
    expect(agentPublicMessage("Mandates unavailable.", "Action impossible."))
      .toBe("Les mandats sont momentanément indisponibles.");
  });

  it("renders accessible, toned feedback with a validation icon", () => {
    const markup = renderToStaticMarkup(
      <AgentStatusMessage feedback={agentFeedback("Modifications enregistrées.", "success")} />,
    );

    expect(markup).toContain('role="status"');
    expect(markup).toContain("Modifications enregistrées.");
    expect(markup).toContain("<svg");
  });

  it("labels both administration quotas by their actual purpose", () => {
    const markup = renderToStaticMarkup(<AgentAgencyAdmin />);

    expect(markup).toContain("Capacité totale du portefeuille");
    expect(markup).toContain("Nombre maximal d’athlètes externes");
  });

  it("prefills the editable external profile and keeps a multiline presentation", () => {
    const markup = renderToStaticMarkup(
      <AgentAthleteOperations
        athleteIdentityId="identity-a"
        external
        clubTeam="KLIQUE Basket"
        positionDiscipline="Meneur"
        availability="Disponible"
        shortPresentation="Profil confirmé"
      />,
    );

    expect(markup).toContain('value="KLIQUE Basket"');
    expect(markup).toContain('value="Meneur"');
    expect(markup).toContain("<textarea");
    expect(markup).toContain("Profil confirmé");
    expect(markup).toContain("Enregistrer les modifications");
  });

});
