import { createHash, randomBytes } from "node:crypto";

export const hashAgentInvitationToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

export const createAgentInvitationToken = (): {
  token: string;
  tokenHash: string;
} => {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashAgentInvitationToken(token),
  };
};
