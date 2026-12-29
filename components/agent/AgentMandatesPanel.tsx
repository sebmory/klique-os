"use client";

import { useEffect, useState } from "react";
import type {
  AgentMandate,
  AgentMandatePermission,
  AgentPortfolioAthlete,
} from "@/lib/agents/domain";
import type { AgentPermissionExtensionRequest } from "@/lib/agents/permission-extensions";
import { formatAgentSwissDate } from "@/lib/agents/dates";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import { AgentStatusMessage } from "./AgentStatusMessage";
import styles from "./AgentWorkspace.module.css";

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

const statusLabel = (status: AgentMandate["status"]) => ({
  requested: "Demande en attente",
  active: "Actif",
  refused: "Refusé",
  suspended: "Suspendu",
  expired: "Expiré",
  revoked: "Révoqué",
}[status]);

const deliveryLabel = (status: string) => ({
  pending: "En attente d’envoi",
  sent: "Envoyé",
  failed: "Échec de livraison, nouvel essai prévu",
  cancelled: "Annulé",
}[status] ?? status);

export function AgentMandatesPanel() {
  const [mandates, setMandates] = useState<AgentMandate[]>([]);
  const [athletes, setAthletes] = useState<AgentPortfolioAthlete[]>([]);
  const [selectedAthleteId, setSelectedAthleteId] = useState("");
  const [territory, setTerritory] = useState("Suisse");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [minorStatus, setMinorStatus] = useState<AgentMandate["minorStatus"]>("unknown");
  const [permissions, setPermissions] = useState<AgentMandatePermission[]>([
    "profile",
    "availability",
  ]);
  const [message, setMessage] = useState<AgentFeedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [externalEmails, setExternalEmails] = useState<Record<string, string>>({});
  const [deliveryStatuses, setDeliveryStatuses] = useState<Record<string, string>>({});
  const [extensionRequests, setExtensionRequests] = useState<
    Record<string, AgentPermissionExtensionRequest[]>
  >({});
  const [extensionPermissions, setExtensionPermissions] = useState<
    Record<string, AgentMandatePermission[]>
  >({});
  const [extensionMessages, setExtensionMessages] = useState<Record<string, string>>({});
  const [extensionOpen, setExtensionOpen] = useState<string | null>(null);

  const load = async () => {
    const [mandatesResponse, portfolioResponse] = await Promise.all([
      fetch("/api/agent/mandates", { credentials: "include", cache: "no-store" }),
      fetch("/api/agent/portfolio", { credentials: "include", cache: "no-store" }),
    ]);
    const mandatesPayload = await mandatesResponse.json();
    const portfolioPayload = await portfolioResponse.json();
    if (!mandatesResponse.ok) throw new Error(mandatesPayload?.message || "Mandats indisponibles.");
    if (!portfolioResponse.ok) throw new Error(portfolioPayload?.message || "Portefeuille indisponible.");
    setMandates(mandatesPayload.mandates ?? []);
    setCanManage((mandatesPayload.collaboratorPermissions ?? []).includes("portfolio_manage"));
    setAthletes(portfolioPayload.athletes ?? []);
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/agent/mandates", { credentials: "include", cache: "no-store" }),
      fetch("/api/agent/portfolio", { credentials: "include", cache: "no-store" }),
    ])
      .then(async ([mandatesResponse, portfolioResponse]) => {
        const mandatesPayload = await mandatesResponse.json();
        const portfolioPayload = await portfolioResponse.json();
        if (!mandatesResponse.ok) throw new Error(mandatesPayload?.message || "Mandats indisponibles.");
        if (!portfolioResponse.ok) throw new Error(portfolioPayload?.message || "Portefeuille indisponible.");
        return { mandatesPayload, portfolioPayload };
      })
      .then(({ mandatesPayload, portfolioPayload }) => {
        if (!active) return;
        setMandates(mandatesPayload.mandates ?? []);
        setCanManage((mandatesPayload.collaboratorPermissions ?? []).includes("portfolio_manage"));
        setAthletes(portfolioPayload.athletes ?? []);
      })
      .catch((error) => {
        if (active) setMessage(agentErrorFeedback(error, "Les mandats n’ont pas pu être chargés."));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const external = mandates.filter((mandate) =>
      mandate.status === "requested" && mandate.athleteIdentityKind === "external");
    void Promise.all(external.map(async (mandate) => {
      const response = await fetch(`/api/agent/mandates/${encodeURIComponent(mandate.id)}/external-consent`, { cache: "no-store" });
      const payload = await response.json();
      return [mandate.id, payload?.delivery?.status ?? "non préparé"] as const;
    })).then((entries) => setDeliveryStatuses(Object.fromEntries(entries)));
  }, [mandates]);

  useEffect(() => {
    const active = mandates.filter((mandate) => mandate.status === "active");
    if (active.length === 0) return;
    void Promise.all(active.map(async (mandate) => {
      const response = await fetch(
        `/api/agent/mandates/${encodeURIComponent(mandate.id)}/permission-extensions`,
        { cache: "no-store" },
      );
      const payload = await response.json();
      return [mandate.id, response.ok ? payload.requests ?? [] : []] as const;
    })).then((entries) => setExtensionRequests(Object.fromEntries(entries)));
  }, [mandates]);

  const requestMandate = async () => {
    const athlete = athletes.find((item) => item.athleteIdentityId === selectedAthleteId);
    if (!athlete) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/agent/mandates", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          athleteIdentityId: athlete.athleteIdentityId,
          startsOn: startsOn || null,
          endsOn: endsOn || null,
          sportScope: [athlete.sport],
          territoryScope: [territory],
          permissions,
          minorStatus,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Demande impossible.");
      setMessage(agentFeedback(
        "Demande créée. Pour un athlète externe, préparez ensuite l’envoi sécurisé du consentement.",
        "success",
      ));
      await load();
    } catch (error) {
      setMessage(agentErrorFeedback(error, "La demande n’a pas pu être créée."));
    } finally {
      setBusy(false);
    }
  };

  const transition = async (mandateId: string, status: "active" | "suspended" | "revoked") => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/agent/mandates/${encodeURIComponent(mandateId)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Transition impossible.");
      setMessage(agentFeedback("Relation mise à jour.", "success"));
      await load();
    } catch (error) {
      setMessage(agentErrorFeedback(error, "La relation n’a pas pu être mise à jour."));
    } finally {
      setBusy(false);
    }
  };

  const prepareExternalConsent = async (mandateId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/agent/mandates/${encodeURIComponent(mandateId)}/external-consent`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: externalEmails[mandateId] ?? "" }),
        },
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Préparation du consentement impossible.");
      setMessage(agentFeedback(
        payload.consentUrl
          ? "Consentement de test préparé localement."
          : "Consentement préparé et placé dans la file de livraison sécurisée.",
        "success",
      ));
    } catch (error) {
      setMessage(agentErrorFeedback(error, "Le consentement externe n’a pas pu être préparé."));
    } finally {
      setBusy(false);
    }
  };

  const sendManagementLink = async (mandateId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/agent/mandates/${encodeURIComponent(mandateId)}/authorization-link`,
        { method: "POST", credentials: "include" },
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Envoi du lien impossible.");
      setMessage(agentFeedback(
        "Le lien de gestion a été placé dans la file de livraison sécurisée.",
        "success",
      ));
    } catch (error) {
      setMessage(agentErrorFeedback(error, "Le lien de gestion n’a pas pu être envoyé."));
    } finally {
      setBusy(false);
    }
  };

  const requestAdditionalPermissions = async (mandate: AgentMandate) => {
    const requested = extensionPermissions[mandate.id] ?? [];
    if (requested.length === 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/agent/mandates/${encodeURIComponent(mandate.id)}/permission-extensions`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            permissions: requested,
            message: extensionMessages[mandate.id] ?? "",
          }),
        },
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Demande impossible.");
      setExtensionOpen(null);
      setExtensionPermissions((current) => ({ ...current, [mandate.id]: [] }));
      setExtensionMessages((current) => ({ ...current, [mandate.id]: "" }));
      setMessage(agentFeedback(
        "La demande a été placée dans la file de livraison sécurisée. Aucun droit n’est ajouté avant la décision.",
        "success",
      ));
      await load();
    } catch (error) {
      setMessage(agentErrorFeedback(error, "La demande d’autorisations n’a pas pu être créée."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.shell}>
      <div className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>Représentation</p>
          <h1 className={styles.title}>Mandats & consentements</h1>
          <p className={styles.subtitle}>
            La connexion numérique KLIQUE organise les accès. Elle ne constitue pas automatiquement
            un contrat professionnel de représentation.
          </p>
        </div>
        <div className={styles.quota}><strong>{mandates.filter((item) => item.status === "active").length}</strong><span>{mandates.filter((item) => item.status === "active").length === 1 ? "Relation active" : "Relations actives"}</span></div>
      </div>

      <AgentStatusMessage feedback={message} />

      <div className={styles.grid}>
        <article className={styles.panel}>
          <div className={styles.panelHeader}><h2>Relations</h2><span className={styles.muted}>{mandates.length} {mandates.length === 1 ? "mandat" : "mandats"}</span></div>
          <div className={styles.collaboratorList}>
            {mandates.map((mandate) => (
              <div className={`${styles.collaborator} ${mandate.status === "active" ? styles.activeMandate : ""}`} key={mandate.id}>
                <div>
                  <div className={styles.mandateTitle}>
                    <p className={styles.athleteName}>{mandate.athleteName}</p>
                    <span className={mandate.status === "active" ? styles.badge : styles.badgeDark}>{statusLabel(mandate.status)}</span>
                  </div>
                  <p className={styles.muted}>
                    {[mandate.sportScope.join(", "), mandate.territoryScope.join(", ")].filter(Boolean).join(" · ")}
                  </p>
                  <p className={styles.mandateValidity}>
                    Validité : {mandate.startsOn ? formatAgentSwissDate(mandate.startsOn) : "dès acceptation"} – {mandate.endsOn ? formatAgentSwissDate(mandate.endsOn) : "sans date de fin"}
                  </p>
                  <p className={styles.muted}>{mandate.permissions.map((item) => permissionLabels[item]).join(" · ")}</p>
                  {mandate.minorStatus === "minor" && !mandate.guardianVerified
                    ? <p className={styles.statusSuspended}>Validation du représentant légal requise.</p>
                    : null}
                </div>
                {canManage ? <div className={styles.badges}>
                  {mandate.status === "active" ? (
                    <button disabled={busy} type="button" onClick={() => void transition(mandate.id, "suspended")}>Suspendre</button>
                  ) : null}
                  {mandate.status === "suspended" ? (
                    <button disabled={busy} type="button" onClick={() => void transition(mandate.id, "active")}>Réactiver</button>
                  ) : null}
                  {["requested", "active", "suspended"].includes(mandate.status) ? (
                    <button disabled={busy} type="button" onClick={() => void transition(mandate.id, "revoked")}>Révoquer</button>
                  ) : null}
                  {mandate.athleteIdentityKind === "external"
                    && mandate.consentVerified
                    && ["requested", "active", "suspended"].includes(mandate.status) ? (
                      <button disabled={busy} type="button" onClick={() => void sendManagementLink(mandate.id)}>
                        Envoyer le lien de gestion des autorisations
                      </button>
                    ) : null}
                  {mandate.status === "active"
                    && mandate.permissions.length < Object.keys(permissionLabels).length ? (
                      <button
                        className={styles.permissionExtensionToggle}
                        disabled={busy}
                        type="button"
                        onClick={() => setExtensionOpen((current) =>
                          current === mandate.id ? null : mandate.id)}
                      >
                        Demander des autorisations supplémentaires
                      </button>
                    ) : null}
                  {extensionOpen === mandate.id ? (
                    <div className={styles.consentFlow}>
                      <p>
                        <strong>Nouveaux droits</strong>
                        <span>
                          La personne destinataire décide droit par droit. Les autorisations actuelles
                          restent actives, même en cas de refus.
                        </span>
                      </p>
                      <fieldset className={styles.permissionGrid}>
                        <legend>Autorisations manquantes</legend>
                        {(Object.entries(permissionLabels) as Array<
                          [AgentMandatePermission, string]
                        >)
                          .filter(([permission]) => !mandate.permissions.includes(permission))
                          .map(([permission, label]) => (
                            <label key={permission}>
                              <input
                                type="checkbox"
                                checked={(extensionPermissions[mandate.id] ?? [])
                                  .includes(permission)}
                                onChange={(event) => setExtensionPermissions((current) => {
                                  const next = new Set(current[mandate.id] ?? []);
                                  if (event.target.checked) {
                                    next.add(permission);
                                    if (
                                      permission !== "profile"
                                      && !mandate.permissions.includes("profile")
                                    ) next.add("profile");
                                  } else {
                                    next.delete(permission);
                                    if (permission === "profile") {
                                      ["statistics", "media", "documents", "exports", "third_party_presentation"]
                                        .forEach((dependent) => next.delete(
                                          dependent as AgentMandatePermission,
                                        ));
                                    }
                                  }
                                  return { ...current, [mandate.id]: [...next] };
                                })}
                              />
                              <span>{label}</span>
                            </label>
                          ))}
                      </fieldset>
                      <label>
                        Message facultatif
                        <textarea
                          className={styles.textarea}
                          maxLength={2000}
                          value={extensionMessages[mandate.id] ?? ""}
                          onChange={(event) => setExtensionMessages((current) => ({
                            ...current,
                            [mandate.id]: event.target.value,
                          }))}
                          placeholder="Expliquez l’usage prévu de ces nouveaux droits."
                        />
                      </label>
                      <button
                        disabled={busy || (extensionPermissions[mandate.id] ?? []).length === 0}
                        type="button"
                        onClick={() => void requestAdditionalPermissions(mandate)}
                      >
                        Envoyer la demande sécurisée
                      </button>
                    </div>
                  ) : null}
                  {(extensionRequests[mandate.id] ?? []).slice(0, 3).map((request) => (
                    <div className={styles.consentFlow} key={request.id}>
                      <p>
                        <strong>
                          Demande du {formatAgentSwissDate(request.createdAt)}
                        </strong>
                        <span>
                          {request.requestedPermissions.length
                            ? request.requestedPermissions.map((permission) =>
                              permissionLabels[permission]).join(" · ")
                            : [
                              ...request.acceptedPermissions,
                              ...request.refusedPermissions,
                            ].map((permission) => permissionLabels[permission]).join(" · ")}
                        </span>
                      </p>
                      <span className={styles.muted}>
                        {request.status === "pending"
                          ? `En attente · ${deliveryLabel(request.deliveryStatus)}`
                          : request.status === "accepted" ? "Acceptée"
                            : request.status === "partially_accepted" ? "Partiellement acceptée"
                              : request.status === "refused" ? "Refusée"
                                : request.status === "expired" ? "Expirée"
                                  : "Révoquée"}
                      </span>
                    </div>
                  ))}
                  {mandate.status === "requested" && mandate.athleteIdentityKind === "external" ? (
                    <div className={styles.consentFlow}>
                      <p><strong>Consentement externe</strong><span>1. Vérifiez l’adresse · 2. Préparez l’envoi · 3. L’athlète décide depuis le lien sécurisé.</span></p>
                      <span className={styles.muted}>Livraison : {deliveryLabel(deliveryStatuses[mandate.id] ?? "Chargement…")}</span>
                      <label>
                        E-mail vérifié de l’athlète
                        <input
                          className={styles.input}
                          type="email"
                          value={externalEmails[mandate.id] ?? ""}
                          onChange={(event) => setExternalEmails((current) => ({ ...current, [mandate.id]: event.target.value }))}
                        />
                      </label>
                      <button
                        disabled={busy || !(externalEmails[mandate.id] ?? "").includes("@")}
                        type="button"
                        onClick={() => void prepareExternalConsent(mandate.id)}
                      >
                        Préparer et envoyer le consentement
                      </button>
                    </div>
                  ) : null}
                </div> : null}
              </div>
            ))}
          </div>
        </article>

        {canManage ? <aside className={styles.panel}>
          <h2>Nouvelle demande</h2>
          <div className={styles.athleteList}>
            <label>Athlète<select className={styles.select} value={selectedAthleteId} onChange={(event) => setSelectedAthleteId(event.target.value)}>
                <option value="">Choisir un athlète</option>
                {athletes.map((athlete) => <option value={athlete.athleteIdentityId} key={athlete.athleteIdentityId}>{athlete.displayName}</option>)}
              </select></label>
            <label>Territoire couvert<input className={styles.input} value={territory} onChange={(event) => setTerritory(event.target.value)} /></label>
            <label>Date de début<input className={styles.input} type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} /></label>
            <label>Date de fin<input className={styles.input} type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} /></label>
            <label>Statut de majorité<select className={styles.select} value={minorStatus} onChange={(event) => setMinorStatus(event.target.value as AgentMandate["minorStatus"])}>
                <option value="unknown">Âge à vérifier</option>
                <option value="adult">Majeur</option>
                <option value="minor">Mineur</option>
              </select></label>
            <fieldset className={styles.permissionGrid}>
              <legend>Accès demandés</legend>
              {(Object.entries(permissionLabels) as Array<[AgentMandatePermission, string]>).map(([permission, label]) => (
                <label key={permission}>
                  <input
                    type="checkbox"
                    checked={permissions.includes(permission)}
                    onChange={(event) => setPermissions((current) =>
                      event.target.checked
                        ? [...current, permission]
                        : current.filter((item) => item !== permission))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            <button type="button" disabled={busy || !selectedAthleteId || !territory.trim() || permissions.length === 0} onClick={() => void requestMandate()}>
              Créer la demande
            </button>
          </div>
        </aside> : null}
      </div>
    </section>
  );
}
