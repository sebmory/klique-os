import type { AgentMandatePermission } from "@/lib/agents/domain";
import { agentPermissionDetails } from "@/lib/agents/permission-descriptions";
import type { TransactionalEmailMessage } from "../domain";

type AgentPermissionExtensionEmailInput = {
  recipientEmail: string;
  athleteName: string;
  agencyName: string;
  agencyContactEmail: string;
  requestedPermissions: AgentMandatePermission[];
  message: string;
  requestUrl: string;
  expiresAt: string;
  minorStatus: "adult" | "minor" | "unknown";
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

const formatExpiry = (value: string): string =>
  new Intl.DateTimeFormat("fr-CH", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Zurich",
  }).format(new Date(value));

export const buildAgentPermissionExtensionEmail = (
  input: AgentPermissionExtensionEmailInput,
): TransactionalEmailMessage => {
  const permissions = input.requestedPermissions
    .map((permission) => agentPermissionDetails[permission].label);
  const subject = `${input.agencyName} demande de nouvelles autorisations`;
  const recipient = input.minorStatus === "adult"
    ? input.athleteName.split(/\s+/)[0] || input.athleteName
    : "représentant légal";
  const permissionItems = permissions
    .map((permission) => `<li style="margin:0 0 8px;">${escapeHtml(permission)}</li>`)
    .join("");
  const message = input.message
    ? `<div style="margin:24px 0;padding:18px;background:#F7F0DB;border-left:5px solid #FFD400;"><strong>Message de l’agence</strong><p style="margin:8px 0 0;white-space:pre-wrap;">${escapeHtml(input.message)}</p></div>`
    : "";
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#EFEDE5;color:#111;font-family:Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;">
      <tr><td style="height:8px;background:#FFD400;"></td></tr>
      <tr><td style="padding:38px 44px;background:#0B0B0A;color:#fff;">
        <strong style="letter-spacing:.14em;">KLIQUE</strong>
        <p style="margin:26px 0 8px;color:#FFD400;font-size:12px;font-weight:800;text-transform:uppercase;">Autorisations</p>
        <h1 style="margin:0;font-size:36px;line-height:1.05;">Votre décision, droit par droit.</h1>
      </td></tr>
      <tr><td style="padding:36px 44px 44px;">
        <p>Bonjour ${escapeHtml(recipient)},</p>
        <p>${escapeHtml(input.agencyName)} souhaite ajouter des autorisations au mandat actif de ${escapeHtml(input.athleteName)}.</p>
        <ul style="padding-left:20px;">${permissionItems}</ul>
        ${message}
        <p>Chaque droit peut être accepté ou refusé séparément. Les droits déjà accordés resteront inchangés.</p>
        <p><a href="${escapeHtml(input.requestUrl)}" style="display:inline-block;padding:15px 22px;background:#FFD400;color:#111;font-weight:800;text-decoration:none;">Examiner la demande</a></p>
        <p style="color:#666;font-size:13px;">Lien personnel à usage unique, valable jusqu’au ${escapeHtml(formatExpiry(input.expiresAt))}. Ne le transférez pas.</p>
      </td></tr>
      <tr><td style="padding:20px 44px;background:#0B0B0A;color:#fff;font-size:12px;">KLIQUE OS · Consentement sécurisé et traçable</td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  const text = [
    "KLIQUE — Autorisations",
    "",
    `Bonjour ${recipient},`,
    "",
    `${input.agencyName} souhaite ajouter des autorisations au mandat actif de ${input.athleteName}.`,
    ...permissions.map((permission) => `- ${permission}`),
    ...(input.message ? ["", `Message de l’agence : ${input.message}`] : []),
    "",
    "Chaque droit peut être accepté ou refusé séparément. Les droits déjà accordés resteront inchangés.",
    input.requestUrl,
    "",
    `Ce lien personnel expire le ${formatExpiry(input.expiresAt)}.`,
  ].join("\n");
  return {
    to: [{ email: input.recipientEmail }],
    subject,
    html,
    text,
    replyTo: input.agencyContactEmail
      ? { email: input.agencyContactEmail, name: input.agencyName }
      : undefined,
    idempotencyKey: input.idempotencyKey,
  };
};
