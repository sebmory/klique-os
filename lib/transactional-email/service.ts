import { createBrevoTransactionalEmailAdapter } from "./brevo";
import type {
  TransactionalEmailAdapter,
  TransactionalEmailAddress,
  TransactionalEmailMessage,
} from "./domain";

const normalize = (value: unknown): string => String(value ?? "").trim();

const optionalAddress = (
  email: string,
  name: string,
): TransactionalEmailAddress | undefined =>
  email ? { email, ...(name ? { name } : {}) } : undefined;

export const createTransactionalEmailService = (
  env: NodeJS.ProcessEnv = process.env,
  request: typeof fetch = fetch,
): TransactionalEmailAdapter => {
  const provider = normalize(env.KLIQUE_TRANSACTIONAL_EMAIL_PROVIDER);
  if (provider !== "brevo") {
    throw new Error("Transactional email provider is not configured");
  }

  const senderEmail = normalize(env.KLIQUE_TRANSACTIONAL_EMAIL_FROM_EMAIL);
  const senderName = normalize(env.KLIQUE_TRANSACTIONAL_EMAIL_FROM_NAME);
  return createBrevoTransactionalEmailAdapter({
    apiKey: normalize(env.BREVO_API_KEY),
    sender: {
      email: senderEmail,
      ...(senderName ? { name: senderName } : {}),
    },
    defaultReplyTo: optionalAddress(
      normalize(env.KLIQUE_TRANSACTIONAL_EMAIL_REPLY_TO_EMAIL),
      normalize(env.KLIQUE_TRANSACTIONAL_EMAIL_REPLY_TO_NAME),
    ),
  }, request);
};

export const sendTransactionalEmail = async (
  message: TransactionalEmailMessage,
) => createTransactionalEmailService().send(message);

export type {
  TransactionalEmailAdapter,
  TransactionalEmailDelivery,
  TransactionalEmailMessage,
} from "./domain";
