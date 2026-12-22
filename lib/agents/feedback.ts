export type AgentFeedbackTone = "success" | "error" | "warning" | "info";

export type AgentFeedback = {
  text: string;
  tone: AgentFeedbackTone;
};

const technicalErrorPattern =
  /\b(sql|sqlstate|postgres|neon|relation|constraint|column|duplicate key|syntax error|query|database)\b/i;
const genericEnglishErrorPattern =
  /\b(failed|invalid|unavailable|required|cannot|not found|read-only|conflict)\b/i;

const translatedMessages: Record<string, string> = {
  Unauthorized: "Votre session a expiré. Veuillez vous reconnecter.",
  Forbidden: "Vous n’êtes pas autorisé à effectuer cette action.",
  "Agent access failed.": "L’accès à l’espace Agent est momentanément indisponible.",
  "Agent collaborators failed.": "Les collaborateurs sont momentanément indisponibles.",
  "Agent dashboard failed.": "Le tableau de bord est momentanément indisponible.",
  "Agent invitations failed.": "Les invitations sont momentanément indisponibles.",
  "Agent notes failed.": "Les notes privées sont momentanément indisponibles.",
  "Agent portfolio failed.": "Le portefeuille est momentanément indisponible.",
  "Agent profile failed.": "Le profil de l’agence est momentanément indisponible.",
  "Mandates unavailable.": "Les mandats sont momentanément indisponibles.",
  "Notifications failed": "Les notifications sont momentanément indisponibles.",
};

export const agentPublicMessage = (value: unknown, fallback: string): string => {
  const message = typeof value === "string"
    ? value.trim()
    : value instanceof Error
      ? value.message.trim()
      : "";
  if (!message || technicalErrorPattern.test(message)) return fallback;
  const translated = translatedMessages[message];
  if (translated) return translated;
  return genericEnglishErrorPattern.test(message) ? fallback : message;
};

export const agentFeedback = (
  text: string,
  tone: AgentFeedbackTone,
): AgentFeedback => ({ text, tone });

export const agentErrorFeedback = (
  value: unknown,
  fallback: string,
): AgentFeedback => agentFeedback(agentPublicMessage(value, fallback), "error");
