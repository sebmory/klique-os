import { describe, expect, it } from "vitest";
import { createBrevoTransactionalEmailAdapter } from "@/lib/transactional-email/brevo";
import { buildAgentExternalConsentEmail } from "@/lib/transactional-email/templates/agent-external-consent";
import { buildAgentOwnerInvitationEmail } from "@/lib/transactional-email/templates/agent-owner-invitation";
import { buildAgentExternalAuthorizationEmail } from "@/lib/transactional-email/templates/agent-external-authorization";

describe("transactional email", () => {
  it("builds responsive HTML and text consent variants with escaped agency data", () => {
    const message = buildAgentExternalConsentEmail({
      recipientEmail: "athlete@example.test",
      agencyName: "Agency <Elite>",
      agencyLegalName: "Agency Elite SA",
      agencyContactEmail: "contact@example.test",
      athleteName: "Alex & Morgan",
      sportScope: ["Basketball"],
      territoryScope: ["Suisse", "Europe"],
      permissions: ["profile", "statistics", "third_party_presentation"],
      minorStatus: "minor",
      consentUrl: "https://app.klique.ch/agent/consent?token=private-token",
      expiresAt: "2026-12-28T12:00:00.000Z",
      idempotencyKey: "71111111-1111-4111-8111-111111111111",
    });

    expect(message.subject).toContain("Agency <Elite>");
    expect(message.html).toContain("@media only screen and (max-width:600px)");
    expect(message.html).toContain("Agency &lt;Elite&gt;");
    expect(message.html).toContain("Alex &amp; Morgan");
    expect(message.html).not.toContain("Agency <Elite>");
    expect(message.html).toContain("●</span>&nbsp; KLIQUE");
    expect(message.text).toContain("validation du représentant légal");
    expect(message.text).toContain("Consulter cette demande ne vaut pas acceptation");
    expect(message.text).toContain("Bonjour,\n");
    expect(message.text).toContain("Présentation à des tiers");
    expect(message.replyTo).toEqual({
      email: "contact@example.test",
      name: "Agency <Elite>",
    });
  });

  it("personalizes adult greetings and uses an available HTTPS logo", () => {
    const message = buildAgentExternalConsentEmail({
      recipientEmail: "camille@example.test",
      agencyName: "Horizon Agency",
      agencyLegalName: "Horizon Agency SA",
      agencyContactEmail: "contact@example.test",
      athleteName: "Camille Exemple",
      sportScope: ["Basketball"],
      territoryScope: ["Suisse"],
      permissions: ["profile"],
      minorStatus: "adult",
      consentUrl: "https://app.klique.ch/agent/consent?token=private-token",
      expiresAt: "2026-12-28T12:00:00.000Z",
      idempotencyKey: "71111111-1111-4111-8111-111111111111",
      brandLogoUrl: "https://app.klique.ch/klique-email-logo.png",
    });

    expect(message.text).toContain("Bonjour Camille,");
    expect(message.html).toContain('src="https://app.klique.ch/klique-email-logo.png"');
    expect(message.html).toContain('alt="KLIQUE"');
    expect(message.html).not.toContain("●</span>&nbsp; KLIQUE");
  });

  it("builds an explicit authorization confirmation with management and duration", () => {
    const message = buildAgentExternalAuthorizationEmail({
      recipientEmail: "athlete@example.test",
      recipientKind: "athlete",
      messageKind: "accepted_confirmation",
      athleteName: "Camille Exemple",
      agencyName: "Horizon Agency",
      agencyContactEmail: "contact@example.test",
      permissions: ["profile", "statistics"],
      removedPermissions: [],
      managementUrl: "https://app.klique.ch/agent/authorizations?token=private-token",
      validUntil: "2027-01-21T12:00:00.000Z",
      mandateEndsOn: "2027-06-30",
      idempotencyKey: "71111111-1111-4111-8111-111111111111",
    });

    expect(message.subject).toContain("confirmées");
    expect(message.text).toContain("Gérer mes autorisations");
    expect(message.text).toContain("30 juin 2027");
    expect(message.text).toContain("ne crée pas d’abonnement");
  });

  it("explains removed, retained and interrupted rights after a withdrawal", () => {
    const message = buildAgentExternalAuthorizationEmail({
      recipientEmail: "athlete@example.test",
      recipientKind: "athlete",
      messageKind: "permissions_withdrawn",
      athleteName: "Camille Exemple",
      agencyName: "Horizon Agency",
      agencyContactEmail: "contact@example.test",
      permissions: ["profile"],
      removedPermissions: ["exports", "third_party_presentation"],
      managementUrl: null,
      validUntil: null,
      mandateEndsOn: "2027-06-30",
      idempotencyKey: "71111111-1111-4111-8111-111111111112",
    });

    expect(message.text).toContain("Autorisations retirées");
    expect(message.text).toContain("Restent actives");
    expect(message.text).toContain("exports et téléchargements sont bloqués");
    expect(message.text).toContain("dossiers de recrutement concernés");
  });

  it("sends through Brevo without putting the API key in the payload", async () => {
    const requests: Array<[RequestInfo | URL, RequestInit | undefined]> = [];
    const request: typeof fetch = async (input, init) => {
      requests.push([input, init]);
      return new Response(
        JSON.stringify({ messageId: "brevo-message-id" }),
        { status: 201, headers: { "content-type": "application/json" } },
      );
    };
    const adapter = createBrevoTransactionalEmailAdapter({
      apiKey: "private-brevo-key",
      sender: { email: "notifications@klique.ch", name: "KLIQUE" },
    }, request);

    const delivery = await adapter.send({
      to: [{ email: "athlete@example.test" }],
      subject: "Consentement",
      html: "<p>Consultez la demande</p>",
      text: "Consultez la demande",
      idempotencyKey: "71111111-1111-4111-8111-111111111111",
    });

    expect(delivery).toEqual({
      provider: "brevo",
      messageId: "brevo-message-id",
    });
    const [url, options] = requests[0];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(options?.headers).toMatchObject({
      "api-key": "private-brevo-key",
      idempotencyKey: "71111111-1111-4111-8111-111111111111",
    });
    expect(options?.body).not.toContain("private-brevo-key");
  });

  it("treats a repeated Brevo idempotency key as already delivered", async () => {
    const adapter = createBrevoTransactionalEmailAdapter({
      apiKey: "private-brevo-key",
      sender: { email: "notifications@klique.ch" },
    }, async () => new Response(
      JSON.stringify({ code: "duplicate_parameter" }),
      { status: 400, headers: { "content-type": "application/json" } },
    ));

    await expect(adapter.send({
      to: [{ email: "athlete@example.test" }],
      subject: "Consentement",
      html: "<p>Consultez la demande</p>",
      text: "Consultez la demande",
      idempotencyKey: "71111111-1111-4111-8111-111111111111",
    })).resolves.toEqual({
      provider: "brevo",
      messageId: null,
    });
  });

  it("builds an explicit Owner acceptance email without exposing unescaped agency data", () => {
    const message = buildAgentOwnerInvitationEmail({
      recipientEmail: "owner@example.test",
      agencyName: "Pilot <Agency>",
      acceptanceUrl: "https://app.klique.ch/agent/activate?token=private-token",
      expiresAt: "2026-12-24T12:00:00.000Z",
      idempotencyKey: "71111111-1111-4111-8111-111111111111",
    });

    expect(message.subject).toContain("Pilot <Agency>");
    expect(message.html).toContain("Pilot &lt;Agency&gt;");
    expect(message.html).not.toContain("Pilot <Agency>");
    expect(message.text).toContain("sans votre acceptation explicite");
    expect(message.text).toContain("/agent/activate?token=private-token");
  });
});
