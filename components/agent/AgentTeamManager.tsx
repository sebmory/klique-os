"use client";

import { useCallback, useEffect, useState } from "react";
import type { AgentCollaborator, AgentRole } from "@/lib/agents/domain";
import type { AgentInvitationSummary } from "@/lib/agents/repository";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import { AgentStatusMessage } from "./AgentStatusMessage";
import styles from "./AgentWorkspace.module.css";

export function AgentTeamManager() {
  const [collaborators, setCollaborators] = useState<AgentCollaborator[]>([]);
  const [invitations, setInvitations] = useState<AgentInvitationSummary[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AgentRole>("agent");
  const [message, setMessage] = useState<AgentFeedback | null>(null);
  const load = useCallback(async () => {
    const [membersResponse, invitationsResponse] = await Promise.all([
      fetch("/api/agent/collaborators", { cache: "no-store" }),
      fetch("/api/agent/invitations", { cache: "no-store" }),
    ]);
    const members = await membersResponse.json();
    const invitationPayload = await invitationsResponse.json();
    if (!membersResponse.ok || !invitationsResponse.ok) throw new Error(members?.message || invitationPayload?.message || "Équipe indisponible.");
    setCollaborators(members.collaborators ?? []);
    setInvitations(invitationPayload.invitations ?? []);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((error) =>
        setMessage(agentErrorFeedback(error, "L’équipe est momentanément indisponible.")));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const invite = async () => {
    const response = await fetch("/api/agent/invitations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, role }) });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "L’invitation n’a pas pu être envoyée."));
    setEmail("");
    setMessage(agentFeedback("Invitation envoyée.", "success"));
    await load();
  };
  const update = async (item: AgentCollaborator, next: Partial<Pick<AgentCollaborator, "role" | "status">>) => {
    const response = await fetch(`/api/agent/collaborators/${item.membershipId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: next.role ?? item.role, status: next.status ?? item.status }) });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "La mise à jour a échoué."));
    setMessage(agentFeedback("Collaborateur mis à jour.", "success"));
    await load();
  };
  const revokeInvitation = async (invitationId: string) => {
    const response = await fetch("/api/agent/invitations", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ invitationId }) });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "La révocation a échoué."));
    setMessage(agentFeedback("Invitation révoquée.", "success"));
    await load();
  };

  return (
    <section className={styles.shell}>
      <div className={styles.hero}><div><p className={styles.eyebrow}>Collaborateurs</p><h1 className={styles.title}>Équipe agence</h1><p className={styles.subtitle}>Invitations, rôles et révocations sont appliqués par agence.</p></div></div>
      <AgentStatusMessage feedback={message} />
      <div className={styles.grid}>
        <article className={styles.panel}>
          <h2>Collaborateurs</h2>
          <div className={styles.collaboratorList}>
            {collaborators.map((item) => <div className={styles.collaborator} key={item.membershipId}>
              <div><strong>{item.displayName}</strong><p className={styles.muted}>{item.email || item.status}</p></div>
              <div className={styles.inlineActions}>
                <select className={styles.select} value={item.role} onChange={(e) => void update(item, { role: e.target.value as AgentRole })}>{["owner", "admin", "agent", "analyst"].map((value) => <option key={value}>{value}</option>)}</select>
                {item.status !== "suspended" ? <button type="button" onClick={() => void update(item, { status: "suspended" })}>Suspendre</button> : <button type="button" onClick={() => void update(item, { status: "active" })}>Réactiver</button>}
                {item.status !== "revoked" ? <button type="button" onClick={() => void update(item, { status: "revoked" })}>Révoquer</button> : null}
              </div>
            </div>)}
          </div>
        </article>
        <aside className={styles.panel}>
          <h2>Inviter</h2>
          <div className={styles.athleteList}>
            <input className={styles.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="collaborateur@agence.ch" />
            <select className={styles.select} value={role} onChange={(e) => setRole(e.target.value as AgentRole)}>{["owner", "admin", "agent", "analyst"].map((value) => <option key={value}>{value}</option>)}</select>
            <button type="button" disabled={!email.includes("@")} onClick={() => void invite()}>Envoyer l’invitation</button>
          </div>
          <h3>Suivi</h3>
          {invitations.map((item) => <div key={item.id} className={styles.collaborator}><p className={styles.muted}>{item.email} · {item.role} · {item.status}</p>{item.status === "invited" ? <button type="button" onClick={() => void revokeInvitation(item.id)}>Révoquer l’invitation</button> : null}</div>)}
        </aside>
      </div>
    </section>
  );
}
