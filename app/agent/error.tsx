"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { AgentStatusMessage } from "@/components/agent/AgentStatusMessage";
import { agentFeedback } from "@/lib/agents/feedback";
import styles from "@/components/agent/AgentWorkspace.module.css";

export default function AgentError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("[agent_error_boundary]", { digest: error.digest ?? null });
  }, [error.digest]);

  return (
    <main className={styles.errorPage}>
      <section className={styles.errorCard}>
        <p className={styles.eyebrow}>KLIQUE Agency</p>
        <h1>Nous n’avons pas pu afficher cet espace</h1>
        <AgentStatusMessage
          feedback={agentFeedback(
            "Un incident temporaire empêche le chargement. Vos données et vos autorisations restent inchangées.",
            "error",
          )}
        />
        <button type="button" onClick={retry}>
          <RotateCcw aria-hidden />
          Réessayer
        </button>
      </section>
    </main>
  );
}
