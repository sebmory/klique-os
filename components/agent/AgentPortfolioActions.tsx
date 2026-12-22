"use client";

import { useState } from "react";
import { AgentStatusMessage } from "./AgentStatusMessage";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import styles from "./AgentWorkspace.module.css";

export function AgentPortfolioActions() {
  const [kind, setKind] = useState<"external" | "klique">("external");
  const [form, setForm] = useState({ displayName: "", sport: "", clubTeam: "", positionDiscipline: "", availability: "", shortPresentation: "", permanentAthleteId: "" });
  const [message, setMessage] = useState<AgentFeedback | null>(null);
  const submit = async () => {
    setMessage(null);
    const response = await fetch("/api/agent/portfolio", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, ...form, sourceLabel: "Création depuis l’espace Agent" }),
    });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "L’athlète n’a pas pu être ajouté."));
    setMessage(agentFeedback(
      kind === "external"
        ? "Profil externe créé."
        : "Connexion ajoutée au portefeuille. Un mandat reste nécessaire.",
      "success",
    ));
    window.location.reload();
  };
  return (
    <article className={styles.panel} id="ajouter-athlete">
      <details className={styles.actionDisclosure}>
        <summary>
          <span><strong>Ajouter un athlète</strong><small>Créer un profil ou demander une connexion sécurisée.</small></span>
          <span className={styles.summaryAction}>Ouvrir</span>
        </summary>
        <div className={styles.disclosureBody}>
          <AgentStatusMessage feedback={message} />
          <p className={styles.muted}>Aucun annuaire privé n’est exposé.</p>
          <div className={styles.viewToggle}>
            <button type="button" aria-pressed={kind === "external"} onClick={() => setKind("external")}>Créer un profil externe</button>
            <button type="button" aria-pressed={kind === "klique"} onClick={() => setKind("klique")}>Demander une connexion KLIQUE</button>
          </div>
          {kind === "klique" ? (
            <div className={styles.athleteList}>
              <label>Identifiant permanent communiqué par l’athlète<input className={styles.input} value={form.permanentAthleteId} onChange={(e) => setForm({ ...form, permanentAthleteId: e.target.value })} /></label>
              <p className={styles.muted}>La connexion utilise uniquement l’identifiant transmis par l’athlète.</p>
            </div>
          ) : (
            <div className={styles.formGrid}>
              <label>Nom sportif<input className={styles.input} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></label>
              <label>Sport<input className={styles.input} value={form.sport} onChange={(e) => setForm({ ...form, sport: e.target.value })} /></label>
              <label>Club / équipe<input className={styles.input} value={form.clubTeam} onChange={(e) => setForm({ ...form, clubTeam: e.target.value })} /></label>
              <label>Poste / discipline<input className={styles.input} value={form.positionDiscipline} onChange={(e) => setForm({ ...form, positionDiscipline: e.target.value })} /></label>
              <label>Disponibilité<input className={styles.input} value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} /></label>
              <label className={styles.fullWidth}>Présentation<textarea className={styles.textarea} value={form.shortPresentation} onChange={(e) => setForm({ ...form, shortPresentation: e.target.value })} /></label>
            </div>
          )}
          <button type="button" disabled={kind === "external" ? !form.displayName.trim() || !form.sport.trim() : !form.permanentAthleteId.trim()} onClick={() => void submit()}>Ajouter au portefeuille</button>
        </div>
      </details>
    </article>
  );
}
