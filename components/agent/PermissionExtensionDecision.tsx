"use client";

import { useEffect, useState } from "react";
import type { AgentMandatePermission } from "@/lib/agents/domain";
import type { PublicPermissionExtensionRequest } from "@/lib/agents/permission-extensions";
import { agentPermissionDetails } from "@/lib/agents/permission-descriptions";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import { AgentStatusMessage } from "./AgentStatusMessage";
import styles from "./ExternalAgentConsent.module.css";

const formatDate = (value: string): string =>
  new Intl.DateTimeFormat("fr-CH", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(value));

type Decision = "accepted" | "refused";

export function PermissionExtensionDecision({ token }: { token: string }) {
  const [summary, setSummary] = useState<PublicPermissionExtensionRequest | null>(null);
  const [decisions, setDecisions] = useState<
    Partial<Record<AgentMandatePermission, Decision>>
  >({});
  const [signerName, setSignerName] = useState("");
  const [message, setMessage] = useState<AgentFeedback | null>(
    agentFeedback("Vérification du lien sécurisé…", "info"),
  );
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/public/agent-permission-extensions?token=${encodeURIComponent(token)}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Lien invalide.");
        if (active) {
          setSummary(payload.summary);
          setMessage(null);
        }
      })
      .catch((error) => {
        if (active) {
          setMessage(agentErrorFeedback(
            error,
            "Ce lien est expiré, déjà utilisé ou révoqué.",
          ));
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const submit = async () => {
    if (!summary) return;
    setBusy(true);
    try {
      const response = await fetch("/api/public/agent-permission-extensions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, signerName, decisions }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Décision impossible.");
      setCompleted(true);
      setSummary(null);
      setMessage(agentFeedback(
        payload.status === "refused"
          ? "La demande a été refusée. Les autorisations déjà accordées restent inchangées."
          : payload.status === "partially_accepted"
            ? "Votre décision a été enregistrée. Seules les autorisations acceptées ont été ajoutées."
            : "Votre décision a été enregistrée. Les nouvelles autorisations sont actives.",
        "success",
      ));
    } catch (error) {
      setMessage(agentErrorFeedback(error, "La décision n’a pas pu être enregistrée."));
    } finally {
      setBusy(false);
    }
  };

  const complete = summary?.requestedPermissions.every((permission) =>
    decisions[permission] === "accepted" || decisions[permission] === "refused") ?? false;

  return (
    <main className={styles.page}>
      <section className={styles.confirmationShell}>
        <div className={styles.brand}>KLIQUE <span>AGENCY</span></div>
        <p className={styles.eyebrow}>Consentement complémentaire</p>
        <h1>Chaque autorisation reste votre choix.</h1>
        <p className={styles.lead}>
          Acceptez ou refusez chaque nouveau droit séparément. Aucune réponse ne retire les
          autorisations déjà accordées.
        </p>
        <AgentStatusMessage feedback={message} />

        {summary ? (
          <>
            <section className={styles.summaryCard}>
              <h2>{summary.agencyName}</h2>
              <dl>
                <div><dt>Athlète</dt><dd>{summary.athleteName}</dd></div>
                <div><dt>Échéance</dt><dd>{formatDate(summary.expiresAt)}</dd></div>
              </dl>
              {summary.message ? (
                <blockquote>
                  <strong>Message de l’agence</strong>
                  <p>{summary.message}</p>
                </blockquote>
              ) : null}
            </section>

            <section className={styles.permissions}>
              <div className={styles.sectionHeading}>
                <div>
                  <p className={styles.eyebrow}>Nouveaux droits demandés</p>
                  <h2>Votre décision, droit par droit.</h2>
                </div>
              </div>
              <div className={styles.permissionGrid}>
                {summary.requestedPermissions.map((permission) => (
                  <article key={permission} className={styles.permissionCard}>
                    <span>
                      <strong>{agentPermissionDetails[permission].label}</strong>
                      <small>{agentPermissionDetails[permission].description}</small>
                    </span>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={decisions[permission] === "accepted"
                          ? styles.primaryButton
                          : styles.secondaryButton}
                        onClick={() => setDecisions((current) => ({
                          ...current,
                          [permission]: "accepted",
                        }))}
                      >
                        Accepter
                      </button>
                      <button
                        type="button"
                        className={decisions[permission] === "refused"
                          ? styles.dangerButton
                          : styles.secondaryButton}
                        onClick={() => setDecisions((current) => ({
                          ...current,
                          [permission]: "refused",
                        }))}
                      >
                        Refuser
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {summary.minorStatus !== "adult" ? (
              <div className={styles.minorNotice}>
                <strong>Personne mineure</strong>
                <p>Cette décision doit être prise par le représentant légal destinataire du lien.</p>
              </div>
            ) : null}

            <label className={styles.field}>
              <span>Nom complet du signataire</span>
              <input
                value={signerName}
                onChange={(event) => setSignerName(event.target.value)}
                autoComplete="name"
              />
            </label>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={busy || !complete || !signerName.trim()}
              onClick={() => void submit()}
            >
              Confirmer mes décisions
            </button>
          </>
        ) : null}

        {completed ? (
          <p className={styles.lead}>
            Vous pouvez fermer cette page. Le lien personnel ne peut plus être utilisé.
          </p>
        ) : null}
      </section>
    </main>
  );
}
