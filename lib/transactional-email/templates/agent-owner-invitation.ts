import type { TransactionalEmailMessage } from "../domain";

type AgentOwnerInvitationEmailInput = {
  recipientEmail: string;
  agencyName: string;
  acceptanceUrl: string;
  expiresAt: string;
  idempotencyKey: string;
};

const escapeHtml = (value: string): string => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

export const buildAgentOwnerInvitationEmail = (
  input: AgentOwnerInvitationEmailInput,
): TransactionalEmailMessage => {
  const agencyName = input.agencyName.trim();
  const escapedAgencyName = escapeHtml(agencyName);
  const escapedAcceptanceUrl = escapeHtml(input.acceptanceUrl);
  const expiry = new Intl.DateTimeFormat("fr-CH", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Zurich",
  }).format(new Date(input.expiresAt));

  return {
    to: [{ email: input.recipientEmail }],
    subject: `Invitation Owner · ${agencyName}`,
    html: `<!doctype html>
<html lang="fr">
  <body style="margin:0;background:#f4f1e8;color:#111;font-family:Arial,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border-radius:20px;overflow:hidden">
          <tr><td style="background:#111;padding:28px;color:#fff;font-size:24px;font-weight:800"><span style="color:#ffd500">●</span>&nbsp; KLIQUE</td></tr>
          <tr><td style="padding:32px">
            <p style="margin:0 0 12px;color:#6b665c;font-weight:700;text-transform:uppercase">KLIQUE Agency</p>
            <h1 style="margin:0 0 18px;font-size:30px">Devenir Owner de ${escapedAgencyName}</h1>
            <p style="line-height:1.6">Un administrateur KLIQUE vous invite à administrer cette agence avec votre compte existant.</p>
            <p style="line-height:1.6"><strong>Aucun rattachement ne sera effectué tant que vous n’aurez pas accepté explicitement cette invitation.</strong></p>
            <p style="margin:28px 0">
              <a href="${escapedAcceptanceUrl}" style="display:inline-block;background:#ffd500;color:#111;padding:15px 22px;border-radius:999px;font-weight:800;text-decoration:none">Examiner et accepter</a>
            </p>
            <p style="color:#6b665c;font-size:14px">Lien personnel valable jusqu’au ${escapeHtml(expiry)}. Si vous n’attendez pas cette invitation, ignorez cet e-mail.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
    text: [
      "KLIQUE Agency",
      "",
      `Un administrateur KLIQUE vous invite à devenir Owner de ${agencyName}.`,
      "Aucun rattachement ne sera effectué sans votre acceptation explicite.",
      "",
      `Examiner et accepter : ${input.acceptanceUrl}`,
      "",
      `Lien personnel valable jusqu’au ${expiry}.`,
    ].join("\n"),
    idempotencyKey: input.idempotencyKey,
  };
};
