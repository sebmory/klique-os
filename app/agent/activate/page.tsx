"use client";

import { useState } from "react";
import { AgentStatusMessage } from "@/components/agent/AgentStatusMessage";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";

export default function AgentActivationPage() {
  const [message, setMessage] = useState<AgentFeedback>(
    agentFeedback(
      "Vérifiez cette invitation avant de rattacher votre compte à l’agence.",
      "info",
    ),
  );
  const [submitting, setSubmitting] = useState(false);

  const accept = () => {
    setSubmitting(true);
    setMessage(agentFeedback("Acceptation en cours…", "info"));
    const token = new URL(window.location.href).searchParams.get("token")?.trim() ?? "";
    fetch("/api/agent/activate", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...(token ? { token } : {}) }),
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Activation impossible.");
        window.location.replace("/agent");
      })
      .catch((error) => {
        setSubmitting(false);
        setMessage(agentErrorFeedback(error, "L’invitation n’a pas pu être acceptée."));
      });
  };

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <section style={{ maxWidth: 560, display: "grid", gap: 18, padding: 32, border: "1px solid #e4e0d7", borderRadius: 24, background: "#fff" }}>
        <p style={{ margin: 0, color: "#8a7200", fontWeight: 800, textTransform: "uppercase" }}>KLIQUE Agency</p>
        <h1 style={{ margin: 0 }}>Invitation Owner</h1>
        <AgentStatusMessage feedback={message} />
        <p style={{ margin: 0 }}>Votre rôle Agent sera ajouté sans remplacer vos accès KLIQUE existants.</p>
        <button type="button" disabled={submitting} onClick={accept}>
          {submitting ? "Acceptation…" : "Accepter explicitement l’invitation"}
        </button>
      </section>
    </main>
  );
}
