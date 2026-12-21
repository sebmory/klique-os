"use client";

import { useState } from "react";

export default function AgentActivationPage() {
  const [message, setMessage] = useState(
    "Vérifiez cette invitation avant de rattacher votre compte à l’agence.",
  );
  const [submitting, setSubmitting] = useState(false);

  const accept = () => {
    setSubmitting(true);
    setMessage("Acceptation en cours…");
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
        setMessage(error instanceof Error ? error.message : "Activation impossible.");
      });
  };

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <section style={{ maxWidth: 560, display: "grid", gap: 18, padding: 32, border: "1px solid #e4e0d7", borderRadius: 24, background: "#fff" }}>
        <p style={{ margin: 0, color: "#8a7200", fontWeight: 800, textTransform: "uppercase" }}>KLIQUE Agency</p>
        <h1 style={{ margin: 0 }}>Invitation Owner</h1>
        <p role="status" aria-live="polite" style={{ margin: 0 }}>{message}</p>
        <p style={{ margin: 0 }}>Votre rôle Agent sera ajouté sans remplacer vos accès KLIQUE existants.</p>
        <button type="button" disabled={submitting} onClick={accept}>
          {submitting ? "Acceptation…" : "Accepter explicitement l’invitation"}
        </button>
      </section>
    </main>
  );
}
