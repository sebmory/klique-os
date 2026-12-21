export type TransactionalEmailAddress = {
  email: string;
  name?: string;
};

export type TransactionalEmailMessage = {
  to: TransactionalEmailAddress[];
  subject: string;
  html: string;
  text: string;
  replyTo?: TransactionalEmailAddress;
  idempotencyKey?: string;
};

export type TransactionalEmailDelivery = {
  provider: "brevo";
  messageId: string | null;
};

export interface TransactionalEmailAdapter {
  send(message: TransactionalEmailMessage): Promise<TransactionalEmailDelivery>;
}
