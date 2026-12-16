"use client";

import { useEffect, useState } from "react";

export default function AgentActivationPage() {
  const [message, setMessage] = useState("Activation de votre accès Agent…");

  useEffect(() => {
    let active = true;
    fetch("/api/agent/activate", { method: "POST", credentials: "include" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Activation impossible.");
        window.location.replace("/agent");
      })
      .catch((error) => {
        if (active) setMessage(error instanceof Error ? error.message : "Activation impossible.");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main role="status" aria-live="polite" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <p>{message}</p>
    </main>
  );
}
