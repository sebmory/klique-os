import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AgentActivationPage from "@/app/agent/activate/page";
import {
  canSeeAgentAgencyAdminNavigation,
} from "@/components/app-shell/Sidebar";
import { adminNavigationGroups } from "@/components/app-shell/data";
import { AgentAgencyAdmin } from "@/components/agent/AgentAgencyAdmin";

describe("Agent preactivation guardrails", () => {
  it("keeps Agency administration navigation exclusive to authorized Admins", () => {
    const agencyItem = adminNavigationGroups
      .flatMap((group) => group.items)
      .find((item) => item.href === "/settings/agent-agencies");

    expect(agencyItem?.label).toBe("Agences sportives");
    expect(canSeeAgentAgencyAdminNavigation("admin")).toBe(true);
    expect(canSeeAgentAgencyAdminNavigation("athlete")).toBe(false);
    expect(canSeeAgentAgencyAdminNavigation("partner_expert")).toBe(false);
    expect(canSeeAgentAgencyAdminNavigation(null)).toBe(false);
  });

  it("defaults new pilot agencies to private visibility", () => {
    const markup = renderToStaticMarkup(<AgentAgencyAdmin />);

    expect(markup).toContain("Pilote privée · invisible des athlètes");
    expect(markup).toContain('<option value="private" selected="">');
  });

  it("requires an explicit Owner acceptance action", () => {
    const markup = renderToStaticMarkup(<AgentActivationPage />);

    expect(markup).toContain("Accepter explicitement l’invitation");
    expect(markup).toContain("sans remplacer vos accès KLIQUE existants");
  });
});
