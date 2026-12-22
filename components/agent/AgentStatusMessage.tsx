import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  Info,
} from "lucide-react";
import type { AgentFeedback } from "@/lib/agents/feedback";
import styles from "./AgentWorkspace.module.css";

const icons = {
  success: CheckCircle2,
  error: CircleAlert,
  warning: AlertTriangle,
  info: Info,
};

export function AgentStatusMessage({ feedback }: { feedback: AgentFeedback | null }) {
  if (!feedback) return null;
  const Icon = icons[feedback.tone];
  return (
    <div
      className={`${styles.statusMessage} ${styles[`statusMessage_${feedback.tone}`]}`}
      role={feedback.tone === "error" ? "alert" : "status"}
      aria-live={feedback.tone === "error" ? "assertive" : "polite"}
    >
      <Icon aria-hidden />
      <span>{feedback.text}</span>
    </div>
  );
}
