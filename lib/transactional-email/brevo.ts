import type {
  TransactionalEmailAdapter,
  TransactionalEmailAddress,
  TransactionalEmailMessage,
} from "./domain";

type BrevoConfig = {
  apiKey: string;
  sender: TransactionalEmailAddress;
  defaultReplyTo?: TransactionalEmailAddress;
};

const BREVO_TRANSACTIONAL_EMAIL_URL = "https://api.brevo.com/v3/smtp/email";

const validateAddress = (address: TransactionalEmailAddress, fieldName: string) => {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.email)) {
    throw new Error(`Transactional email ${fieldName} is invalid`);
  }
};

const validateMessage = (message: TransactionalEmailMessage) => {
  if (!message.to.length) throw new Error("Transactional email recipient is required");
  message.to.forEach((address) => validateAddress(address, "recipient"));
  if (!message.subject.trim()) throw new Error("Transactional email subject is required");
  if (!message.html.trim() || !message.text.trim()) {
    throw new Error("Transactional email content is required");
  }
  if (
    message.idempotencyKey
    && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      message.idempotencyKey,
    )
  ) {
    throw new Error("Transactional email idempotency key is invalid");
  }
};

export const createBrevoTransactionalEmailAdapter = (
  config: BrevoConfig,
  request: typeof fetch = fetch,
): TransactionalEmailAdapter => {
  if (!config.apiKey.trim()) throw new Error("Brevo API key is not configured");
  validateAddress(config.sender, "sender");
  if (config.defaultReplyTo) validateAddress(config.defaultReplyTo, "reply-to");

  return {
    async send(message) {
      validateMessage(message);
      const replyTo = message.replyTo ?? config.defaultReplyTo;
      if (replyTo) validateAddress(replyTo, "reply-to");

      const response = await request(BREVO_TRANSACTIONAL_EMAIL_URL, {
        method: "POST",
        headers: {
          accept: "application/json",
          "api-key": config.apiKey,
          "content-type": "application/json",
          ...(message.idempotencyKey ? { idempotencyKey: message.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          sender: config.sender,
          to: message.to,
          ...(replyTo ? { replyTo } : {}),
          subject: message.subject,
          htmlContent: message.html,
          textContent: message.text,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        if (response.status === 400) {
          const errorBody = await response.json().catch(() => null) as {
            code?: unknown;
          } | null;
          if (errorBody?.code === "duplicate_parameter" && message.idempotencyKey) {
            return { provider: "brevo", messageId: null };
          }
        }
        throw new Error(`transactional_email_http_${response.status}`);
      }

      const body = await response.json() as { messageId?: unknown };
      return {
        provider: "brevo",
        messageId: typeof body.messageId === "string" ? body.messageId : null,
      };
    },
  };
};
