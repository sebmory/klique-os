"use client";

import { useCallback, useEffect, useState } from "react";
import type { AgentAdminOverview, AgentAgency, AgentMandate } from "@/lib/agents/domain";
import type {
  AdminAgentCollaborator,
  AgentIdentityIncident,
} from "@/lib/agents/repository";
import type { ExternalPassportImportCandidate } from "@/lib/agents/external-basketball";
import type { AthletePassportBasketballHistoricalPreview } from "@/types/athlete-passport";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import { AgentStatusMessage } from "./AgentStatusMessage";
import styles from "./AgentWorkspace.module.css";

const pluralize = (count: number, singular: string, plural: string) =>
  count === 1 ? singular : plural;

export function AgentAgencyAdmin() {
  const [agencies, setAgencies] = useState<AgentAgency[]>([]);
  const [overview, setOverview] = useState<AgentAdminOverview | null>(null);
  const [incidents, setIncidents] = useState<AgentIdentityIncident[]>([]);
  const [mandates, setMandates] = useState<AgentMandate[]>([]);
  const [collaborators, setCollaborators] = useState<AdminAgentCollaborator[]>([]);
  const [message, setMessage] = useState<AgentFeedback | null>(null);
  const [form, setForm] = useState({
    displayName: "",
    legalName: "",
    contactEmail: "",
    sports: "Basketball",
    countries: "Suisse",
    athleteQuota: 20,
    externalAthleteQuota: 10,
    directoryVisibility: "private" as AgentAgency["directoryVisibility"],
  });
  const [ownerEmails, setOwnerEmails] = useState<Record<string, string>>({});
  const [passportCandidates, setPassportCandidates] = useState<ExternalPassportImportCandidate[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState("");
  const [officialPersonId, setOfficialPersonId] = useState("");
  const [importPreview, setImportPreview] = useState<AthletePassportBasketballHistoricalPreview | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/agent-agencies", { credentials: "include", cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.message || "Impossible de charger les agences.");
    setAgencies(payload.agencies ?? []);
    setOverview(payload.overview ?? null);
    setIncidents(payload.incidents ?? []);
    setMandates(payload.mandates ?? []);
    setCollaborators(payload.collaborators ?? []);
    const passportResponse = await fetch("/api/admin/agent-external-passports", { credentials: "include", cache: "no-store" });
    const passportPayload = await passportResponse.json();
    if (passportResponse.ok) setPassportCandidates(passportPayload.candidates ?? []);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((error) =>
        setMessage(agentErrorFeedback(error, "Impossible de charger les agences.")));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const create = async () => {
    const response = await fetch("/api/admin/agent-agencies", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, agencyKind: "structured", sports: form.sports.split(",").map((item) => item.trim()).filter(Boolean), countries: form.countries.split(",").map((item) => item.trim()).filter(Boolean) }),
    });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "La création de l’agence a échoué."));
    setMessage(agentFeedback(
      "Agence créée en brouillon. Désignez son propriétaire avant de l’activer.",
      "success",
    ));
    await load();
  };
  const update = async (agency: AgentAgency, values: { status?: AgentAgency["status"]; athleteQuota?: number | null; externalAthleteQuota?: number | null }) => {
    const response = await fetch(`/api/admin/agent-agencies/${agency.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        status: values.status ?? agency.status,
        athleteQuota: values.athleteQuota ?? agency.athleteQuota,
        externalAthleteQuota: values.externalAthleteQuota ?? agency.externalAthleteQuota,
      }),
    });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "La mise à jour a échoué."));
    setMessage(agentFeedback("Agence mise à jour.", "success"));
    await load();
  };
  const inviteOwner = async (agencyId: string) => {
    const response = await fetch(`/api/admin/agent-agencies/${agencyId}/owner-invitation`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: ownerEmails[agencyId] ?? "" }) });
    const payload = await response.json();
    setMessage(response.ok
      ? agentFeedback("Invitation du propriétaire envoyée.", "success")
      : agentErrorFeedback(payload?.message, "L’invitation n’a pas pu être envoyée."));
  };
  const reconcile = async (incident: AgentIdentityIncident) => {
    const response = await fetch("/api/admin/agent-athlete-identities/reconcile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sourceIdentityId: incident.externalIdentityId, targetIdentityId: incident.candidateKliqueIdentityId, reason: "Rapprochement confirmé depuis l’administration Agent" }) });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "Le rapprochement a échoué."));
    setMessage(agentFeedback("Rapprochement confirmé.", "success"));
    await load();
  };
  const updateCollaborator = async (
    collaborator: AdminAgentCollaborator,
    status: AdminAgentCollaborator["status"],
  ) => {
    const response = await fetch(`/api/admin/agent-agencies/${collaborator.agencyId}/collaborators/${collaborator.membershipId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: collaborator.role, status }),
    });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "Le collaborateur n’a pas pu être modifié."));
    setMessage(agentFeedback("Collaborateur mis à jour.", "success"));
    await load();
  };
  const verifyAge = async (mandateId: string, minorStatus: "adult" | "minor") => {
    const evidenceReferenceHash = window.prompt("Référence hachée de la preuve d’âge vérifiée");
    if (!evidenceReferenceHash) return;
    const response = await fetch(`/api/admin/agent-mandates/${mandateId}/age`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ minorStatus, evidenceReferenceHash }) });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "La vérification de l’âge a échoué."));
    setMessage(agentFeedback("Âge vérifié.", "success"));
    await load();
  };
  const verifyGuardian = async (mandateId: string) => {
    const representativeName = window.prompt("Nom du représentant légal");
    const relationshipToAthlete = representativeName ? window.prompt("Lien avec l’athlète") : null;
    const representativeEmail = relationshipToAthlete ? window.prompt("E-mail vérifié du représentant légal") : null;
    const evidenceReferenceHash = representativeEmail ? window.prompt("Référence hachée de la preuve vérifiée") : null;
    if (!representativeName || !relationshipToAthlete || !representativeEmail || !evidenceReferenceHash) return;
    const response = await fetch(`/api/admin/agent-mandates/${mandateId}/guardian`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ representativeName, representativeEmail, relationshipToAthlete, evidenceReferenceHash }) });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "La validation du représentant a échoué."));
    setMessage(agentFeedback("Représentant légal validé.", "success"));
    await load();
  };
  const importBasketball = async (action: "preview" | "save") => {
    const response = await fetch("/api/admin/agent-external-passports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action,
        athleteIdentityId: selectedCandidate,
        officialPersonId,
        confirmedOfficialName: importPreview?.officialName,
      }),
    });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "L’import a échoué."));
    setImportPreview(payload.preview);
    setMessage(agentFeedback(
      action === "save"
        ? "Rattachement et statistiques externes confirmés."
        : "Prévisualisation collectée. Vérifiez l’identité avant de confirmer.",
      action === "save" ? "success" : "info",
    ));
    if (action === "save") await load();
  };

  return (
    <section className={styles.shell}>
      <div className={styles.hero}><div><p className={styles.eyebrow}>Administration KLIQUE</p><h1 className={styles.title}>Agences sportives</h1><p className={styles.subtitle}>Création, activation, capacités, identités et consentements sensibles.</p></div><div className={styles.quota}><strong>{agencies.length}</strong><span>{pluralize(agencies.length, "Agence enregistrée", "Agences enregistrées")}</span></div></div>
      <AgentStatusMessage feedback={message} />
      {overview ? <div className={styles.metrics}>
        <div className={styles.metric}><strong>{overview.activeCollaboratorCount}</strong><span>Collaborateurs actifs</span></div>
        <div className={styles.metric}><strong>{overview.portfolioCount}/{overview.configuredAthleteQuota || "∞"}</strong><span>Athlètes en portefeuille / capacité</span></div>
        <div className={styles.metric}><strong>{overview.activeMandateCount}</strong><span>Mandats actifs</span></div>
        <div className={`${styles.metric} ${styles.metricAccent}`}><strong>{overview.reconciliationIncidentCount}</strong><span>Incidents</span></div>
      </div> : null}
      <div className={styles.grid}>
        <article className={styles.panel}>
          <h2>Agences</h2>
          <div className={styles.collaboratorList}>{agencies.map((agency) => <div className={styles.collaborator} key={agency.id}>
            <div><p className={styles.athleteName}>{agency.displayName}</p><p className={styles.muted}>{agency.sports.join(", ")} · {agency.status === "active" ? "Active" : agency.status === "suspended" ? "Suspendue" : "Brouillon"} · {agency.directoryVisibility === "private" ? "Agence pilote privée" : "Agence publique"}</p></div>
            <div className={styles.inlineActions}>
              <label className={styles.compactField}>Capacité totale du portefeuille<input className={styles.input} type="number" min="0" defaultValue={agency.athleteQuota ?? ""} onBlur={(e) => void update(agency, { athleteQuota: e.target.value ? Number(e.target.value) : null })} /></label>
              <label className={styles.compactField}>Athlètes externes autorisés<input className={styles.input} type="number" min="0" defaultValue={agency.externalAthleteQuota ?? ""} onBlur={(e) => void update(agency, { externalAthleteQuota: e.target.value ? Number(e.target.value) : null })} /></label>
              {agency.status !== "active" ? <button type="button" onClick={() => void update(agency, { status: "active" })}>Activer</button> : <button type="button" onClick={() => void update(agency, { status: "suspended" })}>Suspendre</button>}
              <input className={styles.input} type="email" placeholder="E-mail propriétaire" value={ownerEmails[agency.id] ?? ""} onChange={(e) => setOwnerEmails((current) => ({ ...current, [agency.id]: e.target.value }))} />
              <button type="button" disabled={!(ownerEmails[agency.id] ?? "").includes("@")} onClick={() => void inviteOwner(agency.id)}>Inviter le propriétaire</button>
            </div>
            <article className={styles.panel}>
              <h2>Collaborateurs de toutes les agences</h2>
              <div className={styles.collaboratorList}>
                {collaborators.map((collaborator) => <div className={styles.collaborator} key={collaborator.membershipId}>
                  <div><strong>{collaborator.displayName}</strong><p className={styles.muted}>{agencies.find((agency) => agency.id === collaborator.agencyId)?.displayName} · {collaborator.role} · {collaborator.status}</p></div>
                  <div className={styles.inlineActions}>
                    {collaborator.status === "active" ? <button type="button" onClick={() => void updateCollaborator(collaborator, "suspended")}>Suspendre</button> : <button type="button" onClick={() => void updateCollaborator(collaborator, "active")}>Réactiver</button>}
                    {collaborator.status !== "revoked" ? <button type="button" onClick={() => void updateCollaborator(collaborator, "revoked")}>Révoquer</button> : null}
                  </div>
                </div>)}
              </div>
            </article>
          </div>)}</div>
        </article>
        <aside className={styles.panel}>
          <h2>Créer une agence</h2>
          <div className={styles.athleteList}>
            <input className={styles.input} placeholder="Nom" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
            <input className={styles.input} placeholder="Raison sociale" value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} />
            <input className={styles.input} type="email" placeholder="E-mail" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
            <input className={styles.input} placeholder="Sports" value={form.sports} onChange={(e) => setForm({ ...form, sports: e.target.value })} />
            <input className={styles.input} placeholder="Pays" value={form.countries} onChange={(e) => setForm({ ...form, countries: e.target.value })} />
            <label>Capacité totale du portefeuille<input className={styles.input} type="number" min="0" value={form.athleteQuota} onChange={(e) => setForm({ ...form, athleteQuota: Number(e.target.value) })} /></label>
            <label>Nombre maximal d’athlètes externes<input className={styles.input} type="number" min="0" value={form.externalAthleteQuota} onChange={(e) => setForm({ ...form, externalAthleteQuota: Number(e.target.value) })} /></label>
            <select className={styles.select} value={form.directoryVisibility} onChange={(e) => setForm({ ...form, directoryVisibility: e.target.value === "public" ? "public" : "private" })}>
              <option value="private">Pilote privée · invisible des athlètes</option>
              <option value="public">Publique · visible des athlètes</option>
            </select>
            <button type="button" disabled={!form.displayName.trim() || !form.contactEmail.includes("@")} onClick={() => void create()}>Créer en brouillon</button>
          </div>
        </aside>
      </div>
      <div className={styles.grid}>
        <article className={styles.panel}><h2>Incidents de rapprochement</h2>{incidents.map((incident) => <div className={styles.collaborator} key={incident.externalIdentityId}><div><strong>{incident.externalName}</strong><p className={styles.muted}>{incident.sport} · candidat {incident.candidateKliqueAthleteId}</p></div><button type="button" onClick={() => void reconcile(incident)}>Confirmer le rapprochement</button></div>)}{incidents.length === 0 ? <p className={styles.muted}>Aucun incident.</p> : null}</article>
        <article className={styles.panel}><h2>Âge et représentant légal</h2>{mandates.map((mandate) => <div className={styles.collaborator} key={mandate.id}><div><strong>{mandate.athleteName}</strong><p className={styles.muted}>{mandate.minorStatus} · {mandate.status}</p></div><div className={styles.inlineActions}>{mandate.minorStatus === "unknown" ? <><button type="button" onClick={() => void verifyAge(mandate.id, "adult")}>Confirmer majeur</button><button type="button" onClick={() => void verifyAge(mandate.id, "minor")}>Confirmer mineur</button></> : null}{mandate.minorStatus === "minor" && !mandate.guardianVerified ? <button type="button" onClick={() => void verifyGuardian(mandate.id)}>Valider le représentant</button> : null}</div></div>)}</article>
      </div>
      <article className={styles.panel}>
        <div className={styles.panelHeader}><h2>Passport externe · Swiss Basketball</h2><span className={styles.muted}>Prévisualisation et confirmation Admin obligatoires.</span></div>
        <div className={styles.inlineActions}>
          <select className={styles.select} value={selectedCandidate} onChange={(e) => { setSelectedCandidate(e.target.value); setImportPreview(null); }}>
            <option value="">Choisir un joueur externe éligible</option>
            {passportCandidates.map((candidate) => <option key={candidate.athleteIdentityId} value={candidate.athleteIdentityId}>{candidate.athleteName}{candidate.officialName ? ` · ${candidate.officialName}` : ""}</option>)}
          </select>
          <input className={styles.input} value={officialPersonId} onChange={(e) => setOfficialPersonId(e.target.value)} placeholder="Identifiant personne Swiss Basketball" />
          <button type="button" disabled={!selectedCandidate || !/^\d+$/.test(officialPersonId)} onClick={() => void importBasketball("preview")}>Prévisualiser</button>
          <button type="button" disabled={!importPreview} onClick={() => void importBasketball("save")}>Confirmer l’identité et importer</button>
        </div>
        {importPreview ? <div className={styles.profileItem}><strong>{importPreview.officialName}</strong><p>{importPreview.summaries.length} {pluralize(importPreview.summaries.length, "saison", "saisons")} · {importPreview.summaries.reduce((total, item) => total + item.establishedParticipationCount, 0)} {pluralize(importPreview.summaries.reduce((total, item) => total + item.establishedParticipationCount, 0), "participation établie", "participations établies")}</p></div> : null}
      </article>
    </section>
  );
}
