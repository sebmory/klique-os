"use client";

import { useEffect, useState } from "react";
import type { AgentMandatePermission } from "@/lib/agents/domain";
import type { ExternalAuthorizationSummary } from "@/lib/agents/external-authorization";
import { agentPermissionDetails } from "@/lib/agents/permission-descriptions";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import { AgentStatusMessage } from "./AgentStatusMessage";
import styles from "./ExternalAgentConsent.module.css";

const formatDate = (value: string | null): string =>
  value
    ? new Intl.DateTimeFormat("fr-CH", { dateStyle: "long" }).format(new Date(value))
    : "Sans date de fin définie";

export function ExternalAuthorizationManager({ token }: { token: string }) {
  const [summary, setSummary] = useState<ExternalAuthorizationSummary | null>(null);
  const [remaining, setRemaining] = useState<AgentMandatePermission[]>([]);
  const [message, setMessage] = useState<AgentFeedback | null>(
    agentFeedback("Vérification du lien sécurisé…", "info"),
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [totalWithdrawalConfirmed, setTotalWithdrawalConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [renewalSent, setRenewalSent] = useState(false);
  const [replacementUrl, setReplacementUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/public/agent-authorizations?token=${encodeURIComponent(token)}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Lien invalide.");
        if (active) {
          setSummary(payload.summary);
          setRemaining(payload.summary.permissions);
          setMessage(null);
        }
      })
      .catch((error) => {
        if (active) {
          setMessage(agentErrorFeedback(error, "Ce lien est expiré, déjà utilisé ou révoqué."));
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const toggle = (permission: AgentMandatePermission, checked: boolean) => {
    setRemaining((current) => {
      const next = new Set(current);
      if (checked) next.add(permission);
      else next.delete(permission);
      if (permission === "profile" && !checked) {
        ["statistics", "media", "documents", "exports", "third_party_presentation"]
          .forEach((dependent) => next.delete(dependent as AgentMandatePermission));
      }
      return [...next];
    });
  };

  const withdraw = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/public/agent-authorizations", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, remainingPermissions: remaining }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Retrait impossible.");
      setSummary(null);
      setReplacementUrl(payload.managementUrl);
      setConfirmOpen(false);
      setMessage(agentFeedback(
        payload.fullyRevoked
          ? "Toutes les autorisations numériques ont été retirées immédiatement."
          : "Les autorisations choisies ont été retirées. Un nouveau lien personnel vous a été envoyé.",
        "success",
      ));
    } catch (error) {
      setConfirmOpen(false);
      setMessage(agentErrorFeedback(error, "Le retrait n’a pas pu être enregistré."));
    } finally {
      setBusy(false);
    }
  };

  const requestRenewal = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/public/agent-authorizations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, email }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Demande impossible.");
      setRenewalSent(true);
    } catch (error) {
      setMessage(agentErrorFeedback(error, "La demande n’a pas pu être envoyée."));
    } finally {
      setBusy(false);
    }
  };

  const changed = summary !== null
    && remaining.length !== summary.permissions.length;
  const removed = summary?.permissions.filter((permission) => !remaining.includes(permission)) ?? [];

  return (
    <main className={styles.page}>
      <section className={styles.confirmationShell}>
        <div className={styles.brand}>KLIQUE <span>AGENCY</span></div>
        <p className={styles.eyebrow}>Gestion autonome</p>
        <h1>Vos autorisations restent sous votre contrôle.</h1>
        <p className={styles.lead}>
          Aucun compte KLIQUE n’est nécessaire. Un retrait prend effet immédiatement et ne modifie
          pas à lui seul un éventuel contrat professionnel.
        </p>
        <AgentStatusMessage feedback={message} />

        {summary ? (
          <>
            <section className={styles.summaryCard}>
              <h2>{summary.agencyName}</h2>
              <p>{summary.agencyPresentation}</p>
              <dl>
                <div><dt>Athlète</dt><dd>{summary.athleteName}</dd></div>
                <div><dt>Territoire</dt><dd>{summary.territoryScope.join(", ")}</dd></div>
                <div><dt>Durée</dt><dd>{formatDate(summary.endsOn)}</dd></div>
              </dl>
            </section>
            <section className={styles.permissions}>
              <div className={styles.sectionHeading}>
                <div>
                  <p className={styles.eyebrow}>Accès actuels</p>
                  <h2>Décochez ce que vous retirez.</h2>
                </div>
              </div>
              <div className={styles.permissionGrid}>
                {summary.permissions.map((permission) => (
                  <label key={permission} className={styles.permissionCard}>
                    <input
                      type="checkbox"
                      checked={remaining.includes(permission)}
                      onChange={(event) => toggle(permission, event.target.checked)}
                    />
                    <span>
                      <strong>{agentPermissionDetails[permission].label}</strong>
                      <small>{agentPermissionDetails[permission].description}</small>
                    </span>
                  </label>
                ))}
              </div>
            </section>
            {summary.minorStatus !== "adult" ? (
              <div className={styles.minorNotice}>
                <strong>Personne mineure</strong>
                <p>Le retrait peut être exercé par le représentant légal ayant reçu ce lien personnel.</p>
              </div>
            ) : null}
            <div className={styles.actions}>
              <button
                type="button"
                className={remaining.length ? styles.primaryButton : styles.dangerButton}
                disabled={!changed || busy}
                onClick={() => {
                  setTotalWithdrawalConfirmed(false);
                  setConfirmOpen(true);
                }}
              >
                {remaining.length ? "Confirmer les retraits" : "Retirer toutes les autorisations"}
              </button>
            </div>
          </>
        ) : null}

        {!summary && !replacementUrl ? (
          <section className={styles.discovery}>
            <p className={styles.eyebrow}>Lien indisponible</p>
            <h2>Recevoir un nouveau lien</h2>
            <p>
              Saisissez l’adresse qui avait reçu la demande. La réponse reste identique même si les
              informations ne correspondent pas, afin de protéger votre identité.
            </p>
            {renewalSent ? (
              <p><strong>Si les informations correspondent, un nouveau lien sera envoyé.</strong></p>
            ) : (
              <>
                <label className={styles.field}>
                  <span>Adresse e-mail</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                  />
                </label>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={busy || !email.trim()}
                  onClick={() => void requestRenewal()}
                >
                  Demander un nouveau lien
                </button>
              </>
            )}
          </section>
        ) : null}

        {replacementUrl ? (
          <a className={styles.primaryButton} href={replacementUrl}>
            Continuer avec mon nouveau lien
          </a>
        ) : null}
      </section>

      {confirmOpen && summary ? (
        <div className={styles.modalBackdrop} role="presentation">
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="withdraw-title">
            <p className={styles.eyebrow}>Confirmation obligatoire</p>
            <h2 id="withdraw-title">
              {remaining.length ? "Retirer ces autorisations ?" : "Tout retirer ?"}
            </h2>
            <p>
              {remaining.length
                ? `Retrait immédiat : ${removed.map((permission) => agentPermissionDetails[permission].label).join(", ")}.`
                : `Tous les accès de ${summary.agencyName}, y compris les partages existants contenant l’athlète, seront révoqués lorsque possible.`}
            </p>
            {remaining.length === 0 ? (
              <label className={styles.checkline}>
                <input
                  type="checkbox"
                  checked={totalWithdrawalConfirmed}
                  onChange={(event) => setTotalWithdrawalConfirmed(event.target.checked)}
                />
                <span>
                  Je confirme retirer tous les accès numériques et interrompre les partages
                  de recrutement concernés.
                </span>
              </label>
            ) : null}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.dangerButton}
                disabled={busy || (remaining.length === 0 && !totalWithdrawalConfirmed)}
                onClick={() => void withdraw()}
              >
                {remaining.length ? "Confirmer les retraits" : "Confirmer le retrait total"}
              </button>
              <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => setConfirmOpen(false)}>
                Annuler
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
