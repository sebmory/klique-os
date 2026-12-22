import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentAgencyAdmin } from "@/components/agent/AgentAgencyAdmin";
import { AgentAthleteOperations } from "@/components/agent/AgentAthleteOperations";
import { AgentPortfolioActions } from "@/components/agent/AgentPortfolioActions";
import { AgentTeamManager } from "@/components/agent/AgentTeamManager";

describe("Agent V1 finalization UI", () => {
  it("exposes Admin agency creation and activation workflows", () => {
    const markup = renderToStaticMarkup(<AgentAgencyAdmin />);
    expect(markup).toContain("Créer une agence");
    expect(markup).toContain("Créer en brouillon");
    expect(markup).toContain("Incidents de rapprochement");
    expect(markup).toContain("Passport externe · Swiss Basketball");
  });

  it("exposes collaborator invitations and role management", () => {
    const markup = renderToStaticMarkup(<AgentTeamManager />);
    expect(markup).toContain("Envoyer l’invitation");
    expect(markup).toContain("Équipe agence");
  });

  it("offers exact-ID KLIQUE connections without a private directory", () => {
    const markup = renderToStaticMarkup(<AgentPortfolioActions />);
    expect(markup).toContain("Créer un profil externe");
    expect(markup).toContain("Demander une connexion KLIQUE");
    expect(markup).toContain("Aucun annuaire privé n’est exposé");
  });

  it("exposes versioned external profile editing and private notes", () => {
    const markup = renderToStaticMarkup(
      <AgentAthleteOperations
        athleteIdentityId="identity-a"
        external
        clubTeam=""
        positionDiscipline=""
        availability=""
        shortPresentation=""
      />,
    );
    expect(markup).toContain("Modifier la fiche");
    expect(markup).toContain("Enregistrer les modifications");
    expect(markup).toContain("Notes privées");
  });
});
