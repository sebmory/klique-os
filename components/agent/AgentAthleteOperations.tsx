"use client";

import { useCallback, useEffect, useState } from "react";
import { AgentStatusMessage } from "./AgentStatusMessage";
import type { AgentPrivateNote } from "@/lib/agents/domain";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import styles from "./AgentWorkspace.module.css";

type Props = {
  athleteIdentityId: string;
  external: boolean;
  clubTeam: string;
  positionDiscipline: string;
  availability: string;
  shortPresentation: string;
};

export function AgentAthleteOperations(props: Props) {
  const [notes, setNotes] = useState<AgentPrivateNote[]>([]);
  const [note, setNote] = useState("");
  const [profile, setProfile] = useState({ clubTeam: props.clubTeam, positionDiscipline: props.positionDiscipline, availability: props.availability, shortPresentation: props.shortPresentation });
  const [message, setMessage] = useState<AgentFeedback | null>(null);
  const loadNotes = useCallback(async () => {
    const response = await fetch(`/api/agent/portfolio/${props.athleteIdentityId}/notes`, { cache: "no-store" });
    const payload = await response.json();
    if (response.ok) setNotes(payload.notes ?? []);
  }, [props.athleteIdentityId]);
  useEffect(() => {
    const timer = window.setTimeout(() => void loadNotes(), 0);
    return () => window.clearTimeout(timer);
  }, [loadNotes]);
  const addNote = async () => {
    const response = await fetch(`/api/agent/portfolio/${props.athleteIdentityId}/notes`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: note }) });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "La note n’a pas pu être ajoutée."));
    setNote("");
    setMessage(agentFeedback("Note privée ajoutée.", "success"));
    await loadNotes();
  };
  const saveProfile = async () => {
    const response = await fetch(`/api/agent/portfolio/${props.athleteIdentityId}/profile`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...profile, sourceLabel: "Mise à jour agence" }) });
    const payload = await response.json();
    setMessage(response.ok
      ? agentFeedback("Modifications enregistrées.", "success")
      : agentErrorFeedback(payload?.message, "La fiche n’a pas pu être enregistrée."));
  };
  return (
    <div className={styles.grid}>
      {props.external ? <article className={styles.panel}>
        <h2>Modifier la fiche</h2>
        <div className={styles.athleteList}>
          <input className={styles.input} value={profile.clubTeam} onChange={(e) => setProfile({ ...profile, clubTeam: e.target.value })} placeholder="Club / équipe" />
          <input className={styles.input} value={profile.positionDiscipline} onChange={(e) => setProfile({ ...profile, positionDiscipline: e.target.value })} placeholder="Poste / discipline" />
          <input className={styles.input} value={profile.availability} onChange={(e) => setProfile({ ...profile, availability: e.target.value })} placeholder="Disponibilité" />
          <textarea className={styles.textarea} value={profile.shortPresentation} onChange={(e) => setProfile({ ...profile, shortPresentation: e.target.value })} placeholder="Présentation" />
          <button type="button" onClick={() => void saveProfile()}>Enregistrer les modifications</button>
        </div>
      </article> : null}
      <article className={`${styles.panel} ${styles.notesPanel}`}>
        <h2>Notes privées</h2>
        <div className={styles.noteComposer}>
          <textarea className={styles.textarea} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note visible uniquement par cette agence" />
          <button type="button" disabled={!note.trim()} onClick={() => void addNote()}>Ajouter la note</button>
        </div>
        <AgentStatusMessage feedback={message} />
        <div className={styles.athleteList}>{notes.map((item) => <div className={styles.profileItem} key={item.id}><span>{new Intl.DateTimeFormat("fr-CH").format(new Date(item.createdAt))} · {item.authorClerkUserId}</span><p>{item.body}</p></div>)}</div>
      </article>
    </div>
  );
}
