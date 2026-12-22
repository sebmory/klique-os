"use client";

import { useEffect, useState } from "react";
import type { AgentMandatePermission } from "@/lib/agents/domain";
import type { ExternalConsentSummary } from "@/lib/agents/repository";
import { agentPermissionDetails } from "@/lib/agents/permission-descriptions";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import { AgentStatusMessage } from "./AgentStatusMessage";
import styles from "./ExternalAgentConsent.module.css";

type Confirmation = {
  activated: boolean;
  permissions: AgentMandatePermission[];
  managementUrl: string;
  managementExpiresAt: string;
  agencyName: string;
  endsOn: string | null;
};

const formatDate = (value: string | null): string =>
  value
    ? new Intl.DateTimeFormat("fr-CH", { dateStyle: "long" }).format(new Date(value))
    : "Sans date de fin définie";

const formatDateTime = (value: string): string =>
  new Intl.DateTimeFormat("fr-CH", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(value));

export function ExternalAgentConsent({ token }: { token: string }) {
  const [summary, setSummary] = useState<ExternalConsentSummary | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [signerName, setSignerName] = useState("");
  const [permissions, setPermissions] = useState<AgentMandatePermission[]>([]);
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [authorityConfirmed, setAuthorityConfirmed] = useState(false);
  const [refusalOpen, setRefusalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<AgentFeedback | null>(
    agentFeedback("Vérification du lien sécurisé…", "info"),
  );

  useEffect(() => {
    let active = true;
    fetch(`/api/public/agent-consent?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Lien invalide.");
        if (active) {
          setSummary(payload.summary);
          setPermissions([]);
          setMessage(null);
        }
      })
      .catch((error) => {
        if (active) {
          setMessage(agentErrorFeedback(error, "Ce lien de consentement est invalide ou expiré."));
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const submit = async (decision: "accept" | "refuse") => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/public/agent-consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token,
          signerName,
          permissions,
          decision,
          parentalAuthorityDeclared:
            summary?.minorStatus === "minor" ? authorityConfirmed : undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Décision impossible.");
      if (decision === "refuse") {
        setSummary(null);
        setRefusalOpen(false);
        setMessage(agentFeedback(
          `Votre refus a été enregistré. Aucun accès n’a été accordé à ${payload.agencyName}.`,
          "success",
        ));
        return;
      }
      setConfirmation({
        activated: Boolean(payload.activated),
        permissions: payload.permissions,
        managementUrl: payload.managementUrl,
        managementExpiresAt: payload.managementExpiresAt,
        agencyName: summary?.agencyName ?? "",
        endsOn: summary?.endsOn ?? null,
      });
      setSummary(null);
      setMessage(null);
    } catch (error) {
      setMessage(agentErrorFeedback(error, "Votre décision n’a pas pu être enregistrée."));
    } finally {
      setBusy(false);
    }
  };

  const togglePermission = (permission: AgentMandatePermission, checked: boolean) => {
    setPermissions((current) => {
      const next = new Set(current);
      if (checked) next.add(permission);
      else next.delete(permission);
      if (permission === "profile" && !checked) {
        ["statistics", "media", "documents", "exports", "third_party_presentation"]
          .forEach((dependent) => next.delete(dependent as AgentMandatePermission));
      }
      if (
        checked
        && ["statistics", "media", "documents", "exports", "third_party_presentation"]
          .includes(permission)
      ) {
        next.add("profile");
      }
      return [...next];
    });
  };

  if (confirmation) {
    return (
      <main className={styles.page}>
        <section className={styles.confirmationShell}>
          <div className={styles.brand}>KLIQUE <span>AGENCY</span></div>
          <p className={styles.eyebrow}>Confirmation sécurisée</p>
          <h1>Votre décision est enregistrée.</h1>
          <p className={styles.lead}>
            {confirmation.activated
              ? `${confirmation.agencyName} dispose maintenant uniquement des autorisations choisies.`
              : "Votre choix est enregistré. Les accès resteront inactifs jusqu’à la validation requise pour la personne mineure."}
          </p>
          <div className={styles.summaryCard}>
            <h2>Autorisations accordées</h2>
            <ul>
              {confirmation.permissions.map((permission) => (
                <li key={permission}>{agentPermissionDetails[permission].label}</li>
              ))}
            </ul>
            <dl>
              <div><dt>Durée</dt><dd>{formatDate(confirmation.endsOn)}</dd></div>
              <div><dt>Lien de gestion</dt><dd>Valable jusqu’au {formatDateTime(confirmation.managementExpiresAt)}</dd></div>
            </dl>
          </div>
          <a className={styles.primaryButton} href={confirmation.managementUrl}>
            Gérer mes autorisations
          </a>
          <aside className={styles.discovery}>
            <p className={styles.eyebrow}>Découvrir, sans obligation</p>
            <h2>KLIQUE et le Player Passport</h2>
            <p>
              KLIQUE aide les athlètes à structurer leur identité sportive et leurs données.
              Découvrir le service est facultatif : aucun compte, abonnement ou consentement
              marketing n’a été créé par votre décision.
            </p>
          </aside>
        </section>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <section className={styles.shell}>
        <header className={styles.hero}>
          <div className={styles.brand}>KLIQUE <span>AGENCY</span></div>
          <p className={styles.eyebrow}>Décision personnelle et sécurisée</p>
          <h1>Comprendre avant de décider.</h1>
          <p>
            KLIQUE fournit à l’agence un outil de gestion. Vous choisissez les accès numériques
            que l’agence peut utiliser — sans inscription et sans abonnement KLIQUE obligatoire.
          </p>
        </header>

        <div className={styles.content}>
          <AgentStatusMessage feedback={message} />
          {summary ? (
            <>
              <section className={styles.introGrid}>
                <div>
                  <p className={styles.eyebrow}>La demande</p>
                  <h2>{summary.agencyName} souhaite représenter {summary.athleteName}</h2>
                  <p>{summary.agencyPresentation || "L’agence utilise KLIQUE pour organiser son activité de représentation sportive."}</p>
                </div>
                <dl className={styles.identityCard}>
                  <div><dt>Agence</dt><dd>{summary.agencyLegalName || summary.agencyName}</dd></div>
                  <div><dt>Contact</dt><dd>{summary.agencyContactEmail || "Non renseigné"}</dd></div>
                  <div><dt>Téléphone</dt><dd>{summary.agencyPhone || "Non renseigné"}</dd></div>
                  <div><dt>Site</dt><dd>{summary.agencyWebsite || "Non renseigné"}</dd></div>
                </dl>
              </section>

              <section className={styles.scope}>
                <div><span>Sport</span><strong>{summary.sportScope.join(", ")}</strong></div>
                <div><span>Territoire</span><strong>{summary.territoryScope.join(", ")}</strong></div>
                <div><span>Début</span><strong>{formatDate(summary.startsOn)}</strong></div>
                <div><span>Fin</span><strong>{formatDate(summary.endsOn)}</strong></div>
              </section>

              <section className={styles.permissions}>
                <div className={styles.sectionHeading}>
                  <div>
                    <p className={styles.eyebrow}>Vos autorisations</p>
                    <h2>Aucune case n’est précochée.</h2>
                  </div>
                  <p>Chaque accès peut être retiré plus tard, individuellement ou en totalité.</p>
                </div>
                <div className={styles.permissionGrid}>
                  {summary.permissions.map((permission) => {
                    const detail = agentPermissionDetails[permission];
                    return (
                      <label key={permission} className={styles.permissionCard}>
                        <input
                          type="checkbox"
                          checked={permissions.includes(permission)}
                          onChange={(event) => togglePermission(permission, event.target.checked)}
                        />
                        <span>
                          <strong>{detail.label}</strong>
                          <small>{detail.description}</small>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>

              <section className={styles.legal}>
                <h2>Ce que cette décision signifie</h2>
                <ul>
                  <li>Elle autorise uniquement les usages KLIQUE sélectionnés.</li>
                  <li>Elle ne constitue pas automatiquement un contrat professionnel avec l’agence.</li>
                  <li>Elle ne crée ni compte, ni abonnement, ni consentement marketing.</li>
                  <li>Les liens personnels ne doivent pas être transférés.</li>
                </ul>
                {summary.minorStatus !== "adult" ? (
                  <div className={styles.minorNotice}>
                    <strong>Protection d’une personne mineure</strong>
                    <p>
                      La personne qui signe doit être son représentant légal. Les accès ne seront
                      activés qu’après la validation complémentaire prévue par KLIQUE.
                    </p>
                  </div>
                ) : null}
              </section>

              <section className={styles.decision}>
                <label className={styles.field}>
                  <span>{summary.minorStatus === "adult" ? "Votre nom complet" : "Nom complet du représentant légal"}</span>
                  <input
                    value={signerName}
                    onChange={(event) => setSignerName(event.target.value)}
                    autoComplete="name"
                  />
                </label>
                <label className={styles.checkline}>
                  <input
                    type="checkbox"
                    checked={authorityConfirmed}
                    onChange={(event) => setAuthorityConfirmed(event.target.checked)}
                  />
                  <span>
                    {summary.minorStatus === "adult"
                      ? "Je confirme être la personne concernée par cette demande."
                      : "Je confirme être le représentant légal habilité à décider pour cette personne mineure."}
                  </span>
                </label>
                <label className={styles.checkline}>
                  <input
                    type="checkbox"
                    checked={noticeAccepted}
                    onChange={(event) => setNoticeAccepted(event.target.checked)}
                  />
                  <span>
                    J’ai compris la portée des autorisations choisies et leur distinction avec un
                    contrat professionnel.
                  </span>
                </label>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={busy || !noticeAccepted || !authorityConfirmed || !signerName.trim() || permissions.length === 0}
                    onClick={() => void submit("accept")}
                  >
                    Accepter les autorisations choisies
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={busy || !signerName.trim() || !authorityConfirmed}
                    onClick={() => setRefusalOpen(true)}
                  >
                    Refuser la demande
                  </button>
                </div>
              </section>
            </>
          ) : null}
        </div>
      </section>

      {refusalOpen && summary ? (
        <div className={styles.modalBackdrop} role="presentation">
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="refusal-title">
            <p className={styles.eyebrow}>Confirmation</p>
            <h2 id="refusal-title">Refuser toute la demande ?</h2>
            <p>
              Aucun accès ne sera accordé à {summary.agencyName}. L’agence et vous recevrez une
              confirmation de cette décision.
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.dangerButton} disabled={busy} onClick={() => void submit("refuse")}>
                Oui, refuser la demande
              </button>
              <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => setRefusalOpen(false)}>
                Revenir à la demande
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
