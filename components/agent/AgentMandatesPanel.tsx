"use client";

import { useEffect, useState } from "react";
import type {
  AgentMandate,
  AgentMandatePermission,
  AgentPortfolioAthlete,
} from "@/lib/agents/domain";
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
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [externalEmails, setExternalEmails] = useState<Record<string, string>>({});
  const [deliveryStatuses, setDeliveryStatuses] = useState<Record<string, string>>({});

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
        if (active) setMessage(error instanceof Error ? error.message : "Chargement impossible.");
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

  const requestMandate = async () => {
    const athlete = athletes.find((item) => item.athleteIdentityId === selectedAthleteId);
    if (!athlete) return;
    setBusy(true);
    setMessage("");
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
      setMessage("Demande de représentation enregistrée.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Demande impossible.");
    } finally {
      setBusy(false);
    }
  };

  const transition = async (mandateId: string, status: "active" | "suspended" | "revoked") => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/agent/mandates/${encodeURIComponent(mandateId)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Transition impossible.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Transition impossible.");
    } finally {
      setBusy(false);
    }
  };

  const prepareExternalConsent = async (mandateId: string) => {
    setBusy(true);
    setMessage("");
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
      setMessage(payload.consentUrl
        ? `Lien local préparé : ${payload.consentUrl}`
        : "Consentement placé dans la file de livraison sécurisée.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Préparation du consentement impossible.");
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
        <div className={styles.quota}><strong>{mandates.filter((item) => item.status === "active").length}</strong><span>Relations actives</span></div>
      </div>

      {message ? <div className={styles.error} role="status">{message}</div> : null}

      <div className={styles.grid}>
        <article className={styles.panel}>
          <div className={styles.panelHeader}><h2>Relations</h2><span className={styles.muted}>{mandates.length} dossier(s)</span></div>
          <div className={styles.collaboratorList}>
            {mandates.map((mandate) => (
              <div className={styles.collaborator} key={mandate.id}>
                <div>
                  <p className={styles.athleteName}>{mandate.athleteName}</p>
                  <p className={styles.muted}>
                    {statusLabel(mandate.status)} · {mandate.sportScope.join(", ")} · {mandate.territoryScope.join(", ")}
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
                  {mandate.status === "requested" && mandate.athleteIdentityKind === "external" ? (
                    <>
                      <span className={styles.muted}>Livraison : {deliveryStatuses[mandate.id] ?? "chargement…"}</span>
                      <input
                        className={styles.input}
                        type="email"
                        value={externalEmails[mandate.id] ?? ""}
                        onChange={(event) => setExternalEmails((current) => ({ ...current, [mandate.id]: event.target.value }))}
                        placeholder="E-mail vérifié de l’athlète"
                      />
                      <button
                        disabled={busy || !(externalEmails[mandate.id] ?? "").includes("@")}
                        type="button"
                        onClick={() => void prepareExternalConsent(mandate.id)}
                      >
                        Préparer le consentement externe
                      </button>
                    </>
                  ) : null}
                </div> : null}
              </div>
            ))}
          </div>
        </article>

        {canManage ? <aside className={styles.panel}>
          <h2>Nouvelle demande</h2>
          <div className={styles.athleteList}>
            <select className={styles.select} value={selectedAthleteId} onChange={(event) => setSelectedAthleteId(event.target.value)}>
              <option value="">Choisir un athlète</option>
              {athletes.map((athlete) => <option value={athlete.athleteIdentityId} key={athlete.athleteIdentityId}>{athlete.displayName}</option>)}
            </select>
            <input className={styles.input} value={territory} onChange={(event) => setTerritory(event.target.value)} placeholder="Territoire" />
            <label>Début<input className={styles.input} type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} /></label>
            <label>Fin<input className={styles.input} type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} /></label>
            <select className={styles.select} value={minorStatus} onChange={(event) => setMinorStatus(event.target.value as AgentMandate["minorStatus"])}>
              <option value="unknown">Âge à vérifier</option>
              <option value="adult">Majeur</option>
              <option value="minor">Mineur</option>
            </select>
            <div className={styles.athleteList}>
              {(Object.entries(permissionLabels) as Array<[AgentMandatePermission, string]>).map(([permission, label]) => (
                <label key={permission}>
                  <input
                    type="checkbox"
                    checked={permissions.includes(permission)}
                    onChange={(event) => setPermissions((current) =>
                      event.target.checked
                        ? [...current, permission]
                        : current.filter((item) => item !== permission))}
                  /> {label}
                </label>
              ))}
            </div>
            <button type="button" disabled={busy || !selectedAthleteId || !territory.trim() || permissions.length === 0} onClick={() => void requestMandate()}>
              Envoyer la demande
            </button>
          </div>
        </aside> : null}
      </div>
    </section>
  );
}
