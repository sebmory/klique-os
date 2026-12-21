import type { AgentMandatePermission } from "@/lib/agents/domain";
import type { TransactionalEmailMessage } from "../domain";

type AgentExternalConsentEmailInput = {
  recipientEmail: string;
  agencyName: string;
  agencyLegalName: string;
  agencyContactEmail: string;
  athleteName: string;
  sportScope: string[];
  territoryScope: string[];
  permissions: AgentMandatePermission[];
  minorStatus: "adult" | "minor" | "unknown";
  consentUrl: string;
  expiresAt: string;
  idempotencyKey: string;
  brandLogoUrl?: string | null;
};

const permissionLabels: Record<AgentMandatePermission, string> = {
  profile: "Profil",
  statistics: "Statistiques",
  media: "Médias",
  contact: "Coordonnées",
  availability: "Disponibilité",
  documents: "Documents",
  exports: "Exports",
  third_party_presentation: "Présentation à des tiers",
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);

const list = (values: string[]): string => values.filter(Boolean).join(", ");

const formatExpiry = (value: string): string =>
  new Intl.DateTimeFormat("fr-CH", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Zurich",
  }).format(new Date(value));

const safeLogoUrl = (value: string | null | undefined): string | null => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
};

export const buildAgentExternalConsentEmail = (
  input: AgentExternalConsentEmailInput,
): TransactionalEmailMessage => {
  const agencyName = input.agencyName.trim();
  const legalName = input.agencyLegalName.trim();
  const athleteName = input.athleteName.trim();
  const sports = list(input.sportScope);
  const territories = list(input.territoryScope);
  const permissions = input.permissions.map((permission) => permissionLabels[permission]);
  const expiry = formatExpiry(input.expiresAt);
  const firstName = athleteName.split(/\s+/)[0] || athleteName;
  const adultRecipient = input.minorStatus === "adult";
  const subject = `Une demande de représentation de ${agencyName} vous attend`;
  const minorNotice = input.minorStatus === "minor"
    ? "Cette demande concerne une personne mineure. La validation du représentant légal reste obligatoire."
    : "";
  const salutation = adultRecipient ? `Bonjour ${firstName},` : "Bonjour,";
  const introduction = adultRecipient
    ? `${agencyName} souhaite vous présenter une demande de représentation. Consultez-en les détails avant de décider.`
    : `${agencyName} souhaite présenter une demande de représentation concernant ${athleteName}.`;
  const consultationNotice = "Consulter cette demande ne vaut pas acceptation. Vous pourrez ensuite donner ou refuser votre consentement.";
  const agencyIdentity = legalName && legalName !== agencyName
    ? `${agencyName} — ${legalName}`
    : agencyName;
  const logoUrl = safeLogoUrl(input.brandLogoUrl);
  const brand = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" width="132" alt="KLIQUE" style="display:block;width:132px;max-width:100%;height:auto;border:0;color:#FFFFFF;font-size:18px;font-weight:800;letter-spacing:.12em;">`
    : `<div style="font-size:18px;line-height:22px;font-weight:800;letter-spacing:.12em;color:#FFFFFF;"><span style="color:#F5D90A;">●</span>&nbsp; KLIQUE</div>`;

  const detailRows = [
    ["Objet", `Demande de représentation pour ${athleteName}`],
    ["Sport", sports],
    ["Territoire", territories],
    ["Accès demandés", permissions.join(", ")],
  ].map(([label, value]) => `
    <tr>
      <td style="padding:10px 0;color:#8A8A8A;font-size:12px;line-height:18px;text-transform:uppercase;letter-spacing:.08em;vertical-align:top;width:130px;">${escapeHtml(label)}</td>
      <td style="padding:10px 0;color:#111111;font-size:15px;line-height:22px;font-weight:600;vertical-align:top;">${escapeHtml(value)}</td>
    </tr>`).join("");

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(subject)}</title>
  <style>
    @media only screen and (max-width:600px) {
      .shell { width:100% !important; }
      .pad { padding:28px 22px !important; }
      .hero-title { font-size:30px !important; line-height:34px !important; }
      .button { display:block !important; text-align:center !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#F2F2F2;color:#111111;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(agencyName)} sollicite votre consentement pour ${escapeHtml(athleteName)}.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F2F2F2;">
    <tr>
      <td align="center" style="padding:32px 12px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" class="shell" style="width:600px;max-width:600px;background:#FFFFFF;border-collapse:collapse;">
          <tr>
            <td style="height:8px;background:#F5D90A;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td class="pad" style="padding:42px 48px 34px;background:#0A0A0A;color:#FFFFFF;">
              ${brand}
              <div style="margin-top:24px;font-size:13px;line-height:18px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#F5D90A;">KLIQUE AGENCY</div>
              <h1 class="hero-title" style="margin:18px 0 0;font-size:38px;line-height:42px;letter-spacing:-.03em;color:#FFFFFF;">Une demande claire.<br>Votre décision vous appartient.</h1>
            </td>
          </tr>
          <tr>
            <td class="pad" style="padding:38px 48px 44px;">
              <p style="margin:0 0 20px;font-size:17px;line-height:26px;color:#222222;">${escapeHtml(salutation)}</p>
              <p style="margin:0 0 26px;font-size:17px;line-height:26px;color:#222222;">${escapeHtml(introduction)}</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #E5E5E5;border-bottom:1px solid #E5E5E5;margin:0 0 28px;">
                ${detailRows}
              </table>
              ${minorNotice ? `<p style="margin:0 0 28px;padding:16px 18px;background:#FFF8C5;border-left:4px solid #F5D90A;font-size:14px;line-height:21px;color:#111111;">${escapeHtml(minorNotice)}</p>` : ""}
              <p style="margin:0 0 24px;font-size:14px;line-height:22px;color:#444444;">${escapeHtml(consultationNotice)}</p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 28px;">
                <tr>
                  <td style="background:#F5D90A;">
                    <a class="button" href="${escapeHtml(input.consentUrl)}" style="display:inline-block;padding:16px 24px;color:#0A0A0A;font-size:15px;line-height:20px;font-weight:800;text-decoration:none;">Consulter la demande</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;font-size:13px;line-height:20px;color:#666666;">Ce lien personnel expire le ${escapeHtml(expiry)}. Ne le transférez pas.</p>
              <p style="margin:0;font-size:13px;line-height:20px;color:#666666;">Agence : ${escapeHtml(agencyIdentity)}${input.agencyContactEmail ? ` · ${escapeHtml(input.agencyContactEmail)}` : ""}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 48px;background:#0A0A0A;color:#FFFFFF;font-size:12px;line-height:18px;">KLIQUE OS · Consentement sécurisé et traçable</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    "KLIQUE AGENCY",
    "",
    salutation,
    "",
    introduction,
    "",
    `Objet : Demande de représentation pour ${athleteName}`,
    `Sport : ${sports}`,
    `Territoire : ${territories}`,
    `Accès demandés : ${permissions.join(", ")}`,
    ...(minorNotice ? ["", minorNotice] : []),
    "",
    consultationNotice,
    "",
    `Consulter la demande : ${input.consentUrl}`,
    "",
    `Ce lien personnel expire le ${expiry}. Ne le transférez pas.`,
    `Agence : ${agencyIdentity}${input.agencyContactEmail ? ` · ${input.agencyContactEmail}` : ""}`,
  ].join("\n");

  return {
    to: [{ email: input.recipientEmail }],
    subject,
    html,
    text,
    replyTo: input.agencyContactEmail
      ? { email: input.agencyContactEmail, name: agencyName }
      : undefined,
    idempotencyKey: input.idempotencyKey,
  };
};
