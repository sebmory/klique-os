import type { AgentMandatePermission } from "@/lib/agents/domain";
import { agentPermissionDetails } from "@/lib/agents/permission-descriptions";
import type { TransactionalEmailMessage } from "../domain";

export type AgentExternalAuthorizationMessageKind =
  | "accepted_confirmation"
  | "management_link"
  | "permissions_withdrawn"
  | "agency_permissions_withdrawn"
  | "refusal_confirmation"
  | "agency_refusal_notice";

type AgentExternalAuthorizationEmailInput = {
  recipientEmail: string;
  recipientKind: "athlete" | "agency";
  messageKind: AgentExternalAuthorizationMessageKind;
  athleteName: string;
  agencyName: string;
  agencyContactEmail: string;
  permissions: AgentMandatePermission[];
  removedPermissions: AgentMandatePermission[];
  managementUrl: string | null;
  validUntil: string | null;
  mandateEndsOn: string | null;
  idempotencyKey: string;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);

const formatDate = (value: string | null): string =>
  value
    ? new Intl.DateTimeFormat("fr-CH", {
      dateStyle: "long",
      timeZone: "Europe/Zurich",
    }).format(new Date(value))
    : "sans date de fin définie";

const labels = (permissions: AgentMandatePermission[]): string[] =>
  permissions.map((permission) => agentPermissionDetails[permission].label);

const consequenceLabels: Partial<Record<AgentMandatePermission, string>> = {
  profile: "le profil et le Player Passport ne sont plus accessibles à l’agence",
  statistics: "les statistiques ne sont plus visibles par l’agence",
  media: "les photos, vidéos et highlights privés ne sont plus accessibles",
  documents: "les documents privés ne sont plus accessibles",
  exports: "les exports et téléchargements sont bloqués côté serveur",
  third_party_presentation:
    "les liens de dossiers de recrutement concernés sont immédiatement interrompus",
};

export const buildAgentExternalAuthorizationEmail = (
  input: AgentExternalAuthorizationEmailInput,
): TransactionalEmailMessage => {
  const remaining = labels(input.permissions);
  const removed = labels(input.removedPermissions);
  const isAgency = input.recipientKind === "agency";
  const consequences = input.removedPermissions
    .map((permission) => consequenceLabels[permission])
    .filter((value): value is string => Boolean(value));
  const content = (() => {
    switch (input.messageKind) {
      case "accepted_confirmation":
        return {
          subject: `Vos autorisations pour ${input.agencyName} sont confirmées`,
          title: "Votre décision est enregistrée.",
          intro: `Vous avez autorisé ${input.agencyName} à utiliser les accès sélectionnés dans KLIQUE pour ${input.athleteName}.`,
          detail: `Autorisations actives : ${remaining.join(", ")}. Durée : ${formatDate(input.mandateEndsOn)}.`,
        };
      case "management_link":
        return {
          subject: "Votre nouveau lien de gestion KLIQUE",
          title: "Un nouveau lien sécurisé.",
          intro: `Voici votre nouveau lien personnel pour gérer les autorisations accordées à ${input.agencyName}.`,
          detail: `Autorisations actives : ${remaining.join(", ")}.`,
        };
      case "permissions_withdrawn":
        return {
          subject: "Retrait de vos autorisations confirmé",
          title: "Votre retrait prend effet immédiatement.",
          intro: `KLIQUE a enregistré votre retrait pour ${input.agencyName}.`,
          detail: `Autorisations retirées : ${removed.join(", ")}.${remaining.length ? ` Restent actives : ${remaining.join(", ")}.` : " Toutes les autorisations numériques sont retirées."}`,
        };
      case "agency_permissions_withdrawn":
        return {
          subject: `Autorisations modifiées pour ${input.athleteName}`,
          title: "Les accès de votre agence ont changé.",
          intro: `${input.athleteName} a retiré une ou plusieurs autorisations numériques.`,
          detail: `Autorisations retirées : ${removed.join(", ")}.${remaining.length ? ` Restent actives : ${remaining.join(", ")}.` : " Le mandat numérique est révoqué."}`,
        };
      case "refusal_confirmation":
        return {
          subject: `Votre refus de la demande de ${input.agencyName} est confirmé`,
          title: "Votre refus est enregistré.",
          intro: `Vous avez refusé la demande numérique présentée par ${input.agencyName}.`,
          detail: "Aucun accès KLIQUE n’a été accordé.",
        };
      case "agency_refusal_notice":
        return {
          subject: `Demande refusée par ${input.athleteName}`,
          title: "La demande numérique a été refusée.",
          intro: `${input.athleteName} a refusé la demande présentée par votre agence.`,
          detail: "Aucun accès KLIQUE n’a été accordé.",
        };
    }
  })();
  const expiry = input.validUntil
    ? `Ce lien personnel expire le ${formatDate(input.validUntil)} et ne peut être utilisé qu’une fois.`
    : "";
  const consequenceBlock = consequences.length
    ? `<div style="margin:22px 0;padding:18px;background:#111;color:#FFF;"><strong style="color:#F5D90A;">Conséquences immédiates</strong><ul style="margin:12px 0 0;padding-left:20px;line-height:1.55;">${consequences.map((consequence) => `<li>${escapeHtml(consequence)}</li>`).join("")}</ul></div>`
    : "";
  const button = input.managementUrl
    ? `<a href="${escapeHtml(input.managementUrl)}" style="display:inline-block;padding:15px 22px;background:#F5D90A;color:#0A0A0A;font-weight:800;text-decoration:none;">Gérer mes autorisations</a>`
    : "";
  const html = `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#F1EFE8;font-family:Arial,Helvetica,sans-serif;color:#111;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:600px;max-width:100%;background:#FFFDF7;">
      <tr><td style="padding:34px 40px;background:#090909;color:#FFF;border-top:7px solid #F5D90A;">
        <div style="font-weight:900;letter-spacing:.14em;"><span style="color:#F5D90A;">●</span> KLIQUE AGENCY</div>
        <h1 style="margin:24px 0 0;font-size:34px;line-height:1.08;">${escapeHtml(content.title)}</h1>
      </td></tr>
      <tr><td style="padding:36px 40px;">
        <p style="font-size:17px;line-height:1.55;">${escapeHtml(content.intro)}</p>
        <p style="padding:18px;background:#F6F2E8;border-left:4px solid #F5D90A;line-height:1.55;">${escapeHtml(content.detail)}</p>
        ${consequenceBlock}
        ${button ? `<p style="margin:28px 0;">${button}</p>` : ""}
        ${expiry ? `<p style="font-size:13px;color:#666;line-height:1.5;">${escapeHtml(expiry)}</p>` : ""}
        <p style="font-size:13px;color:#666;line-height:1.5;">KLIQUE fournit l’outil numérique à l’agence. Cette action ne crée pas d’abonnement et ne modifie pas à elle seule un éventuel contrat professionnel.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>`;
  const text = [
    "KLIQUE AGENCY",
    "",
    content.title,
    "",
    content.intro,
    content.detail,
    ...(consequences.length ? ["", "Conséquences immédiates :", ...consequences.map((consequence) => `- ${consequence}`)] : []),
    ...(input.managementUrl ? ["", `Gérer mes autorisations : ${input.managementUrl}`] : []),
    ...(expiry ? ["", expiry] : []),
    "",
    "KLIQUE fournit l’outil numérique à l’agence. Cette action ne crée pas d’abonnement et ne modifie pas à elle seule un éventuel contrat professionnel.",
  ].join("\n");

  return {
    to: [{ email: input.recipientEmail }],
    subject: content.subject,
    html,
    text,
    replyTo: !isAgency && input.agencyContactEmail
      ? { email: input.agencyContactEmail, name: input.agencyName }
      : undefined,
    idempotencyKey: input.idempotencyKey,
  };
};
