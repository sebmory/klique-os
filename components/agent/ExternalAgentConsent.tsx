"use client";

import { useEffect, useState } from "react";
import type { AgentMandatePermission } from "@/lib/agents/domain";
import type { ExternalConsentSummary } from "@/lib/agents/repository";

const permissionLabels: Record<AgentMandatePermission, string> = {
  profile: "Profil sportif",
  statistics: "Statistiques",
  media: "Médias",
  contact: "Coordonnées",
  availability: "Disponibilité",
  documents: "Documents",
  exports: "Exports",
  third_party_presentation: "Présentation à des tiers",
};

export function ExternalAgentConsent({ token }: { token: string }) {
  const [summary, setSummary] = useState<ExternalConsentSummary | null>(null);
  const [signerName, setSignerName] = useState("");
  const [permissions, setPermissions] = useState<AgentMandatePermission[]>([]);
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [message, setMessage] = useState("Vérification du lien…");

  useEffect(() => {
    let active = true;
    fetch(`/api/public/agent-consent?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Lien invalide.");
        if (active) {
          setSummary(payload.summary);
          setPermissions(payload.summary.permissions);
          setMessage("");
        }
      })
      .catch((error) => {
        if (active) setMessage(error instanceof Error ? error.message : "Lien invalide.");
      });
    return () => {
      active = false;
    };
  }, [token]);

  const accept = async () => {
    setMessage("");
    try {
      const response = await fetch("/api/public/agent-consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, signerName, permissions }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Consentement impossible.");
      setSummary(null);
      setMessage(payload.activated
        ? "Consentement enregistré. La connexion numérique est active."
        : "Consentement enregistré. Une vérification complémentaire est requise avant activation.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Consentement impossible.");
    }
  };

  return (
    <main style={{ minHeight: "100vh", padding: 24, background: "#f6f1e7", display: "grid", placeItems: "center" }}>
      <section style={{ width: "min(720px, 100%)", padding: 28, borderRadius: 24, background: "#fff", border: "1px solid #e3dccf" }}>
        <p style={{ color: "#8a7200", fontWeight: 900, textTransform: "uppercase" }}>KLIQUE · Consentement indépendant</p>
        <h1>Demande de représentation</h1>
        {message ? <p role="status">{message}</p> : null}
        {summary ? (
          <>
            <p><strong>{summary.agencyName}</strong> souhaite représenter {summary.athleteName}.</p>
            <p>{summary.sportScope.join(", ")} · {summary.territoryScope.join(", ")}</p>
            <fieldset>
              <legend>Permissions accordées</legend>
              {summary.permissions.map((permission) => (
                <label key={permission} style={{ display: "block", margin: "8px 0" }}>
                  <input
                    type="checkbox"
                    checked={permissions.includes(permission)}
                    onChange={(event) => setPermissions((current) =>
                      event.target.checked
                        ? [...current, permission]
                        : current.filter((item) => item !== permission))}
                  /> {permissionLabels[permission]}
                </label>
              ))}
            </fieldset>
            <label style={{ display: "grid", gap: 6, marginTop: 16 }}>
              Nom complet
              <input value={signerName} onChange={(event) => setSignerName(event.target.value)} />
            </label>
            <label style={{ display: "block", margin: "16px 0" }}>
              <input type="checkbox" checked={noticeAccepted} onChange={(event) => setNoticeAccepted(event.target.checked)} />{" "}
              J’accepte la connexion numérique et comprends qu’elle ne constitue pas automatiquement un contrat professionnel.
            </label>
            {summary.minorStatus !== "adult" ? <p>Une validation vérifiée du représentant légal restera requise avant activation.</p> : null}
            <button type="button" disabled={!noticeAccepted || !signerName.trim() || permissions.length === 0} onClick={() => void accept()}>
              Confirmer mon consentement
            </button>
          </>
        ) : null}
      </section>
    </main>
  );
}
