"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  Files,
  Link2,
  Plus,
  Save,
  ShieldOff,
  X,
} from "lucide-react";
import type { AgentMandate, AgentMandatePermission, AgentPortfolioAthlete } from "@/lib/agents/domain";
import { agentPermissionDetails } from "@/lib/agents/permission-descriptions";
import type {
  RecruitmentDossier,
  RecruitmentDossierDraftInput,
  RecruitmentDossierPublicProjection,
} from "@/lib/agents/recruitment-domain";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import { RecruitmentDossierView } from "./RecruitmentDossierView";
import { AgentStatusMessage } from "./AgentStatusMessage";
import styles from "./AgentWorkspace.module.css";
import dossierStyles from "./RecruitmentDossier.module.css";

type DraftState = RecruitmentDossierDraftInput & { id: string | null };

const emptyDraft = (): DraftState => ({
  id: null,
  title: "",
  recipientClub: "",
  recipientContact: "",
  targetSeason: "",
  introduction: "",
  coverImageUrl: null,
  items: [],
});

const draftFromDossier = (dossier: RecruitmentDossier): DraftState => ({
  id: dossier.id,
  title: dossier.title,
  recipientClub: dossier.recipientClub,
  recipientContact: dossier.recipientContact,
  targetSeason: dossier.targetSeason,
  introduction: dossier.introduction,
  coverImageUrl: dossier.coverImageUrl,
  items: [...dossier.items]
    .sort((left, right) => left.position - right.position)
    .map((item) => ({
      athleteIdentityId: item.athleteIdentityId,
      argument: item.argument,
    })),
});

const statusLabel: Record<RecruitmentDossier["status"], string> = {
  draft: "Brouillon",
  active: "Actif",
  interrupted: "Interrompu",
  expired: "Expiré",
  revoked: "Révoqué",
  archived: "Archivé",
};

const defaultExpiration = (): string => {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return date.toISOString().slice(0, 10);
};

const dossierPermissions: AgentMandatePermission[] = [
  "profile", "statistics", "media", "availability", "third_party_presentation", "exports",
];

export function AgentRecruitmentDossiers() {
  const initialized = useRef(false);
  const [dossiers, setDossiers] = useState<RecruitmentDossier[]>([]);
  const [athletes, setAthletes] = useState<AgentPortfolioAthlete[]>([]);
  const [mandates, setMandates] = useState<AgentMandate[]>([]);
  const [draft, setDraft] = useState<DraftState>(emptyDraft);
  const [preview, setPreview] = useState<RecruitmentDossierPublicProjection | null>(null);
  const [expiresOn, setExpiresOn] = useState(defaultExpiration);
  const [shareUrl, setShareUrl] = useState("");
  const [accompaniment, setAccompaniment] = useState("");
  const [message, setMessage] = useState<AgentFeedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [fixturesReadOnly, setFixturesReadOnly] = useState(false);

  const load = useCallback(async () => {
    const [response, mandateResponse] = await Promise.all([
      fetch("/api/agent/dossiers", {
        credentials: "include",
        cache: "no-store",
      }),
      fetch("/api/agent/mandates", {
        credentials: "include",
        cache: "no-store",
      }),
    ]);
    const payload = await response.json();
    const mandatePayload = await mandateResponse.json();
    if (!response.ok) throw new Error(payload?.message || "Dossiers indisponibles.");
    if (!mandateResponse.ok) {
      throw new Error(mandatePayload?.message || "Mandats indisponibles.");
    }
    setDossiers(payload.dossiers ?? []);
    setAthletes(payload.athletes ?? []);
    setMandates(mandatePayload.mandates ?? []);
    setFixturesReadOnly(payload.fixturesReadOnly === true);
    if (!initialized.current) {
      initialized.current = true;
      if (payload.dossiers?.[0]) setDraft(draftFromDossier(payload.dossiers[0]));
    }
    if (payload.fixtureShareUrl) setShareUrl(payload.fixtureShareUrl);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((error) =>
        setMessage(agentErrorFeedback(error, "Les dossiers sont momentanément indisponibles.")));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const selectedDossier = dossiers.find((dossier) => dossier.id === draft.id) ?? null;
  const selectedIds = useMemo(
    () => new Set(draft.items.map((item) => item.athleteIdentityId)),
    [draft.items],
  );

  const request = async (url: string, init: RequestInit) => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(url, {
        credentials: "include",
        headers: { "content-type": "application/json", ...init.headers },
        ...init,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Action impossible.");
      return payload;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    try {
      const payload = await request(
        draft.id ? `/api/agent/dossiers/${encodeURIComponent(draft.id)}` : "/api/agent/dossiers",
        { method: draft.id ? "PATCH" : "POST", body: JSON.stringify(draft) },
      );
      setDraft(draftFromDossier(payload.dossier));
      setMessage(agentFeedback("Dossier enregistré.", "success"));
      await load();
    } catch (error) {
      setMessage(agentErrorFeedback(error, "Le dossier n’a pas pu être enregistré."));
    }
  };

  const action = async (
    name: "duplicate" | "archive" | "revoke" | "share",
    shareId?: string,
  ) => {
    if (!draft.id) return;
    try {
      if (name === "share") {
        await request(`/api/agent/dossiers/${encodeURIComponent(draft.id)}`, {
          method: "PATCH",
          body: JSON.stringify(draft),
        });
      }
      const payload = await request(`/api/agent/dossiers/${encodeURIComponent(draft.id)}`, {
        method: "POST",
        body: JSON.stringify({
          action: name,
          ...(name === "revoke" && shareId ? { shareId } : {}),
          ...(name === "share" ? {
            expiresAt: new Date(`${expiresOn}T23:59:59.999Z`).toISOString(),
          } : {}),
        }),
      });
      if (payload.shareUrl) {
        setShareUrl(payload.shareUrl);
        setAccompaniment(payload.accompaniment ?? "");
      }
      if (payload.dossier) setDraft(draftFromDossier(payload.dossier));
      setMessage(agentFeedback(
        name === "share" ? "Lien privé généré." : "Dossier mis à jour.",
        "success",
      ));
      await load();
    } catch (error) {
      setMessage(agentErrorFeedback(error, "L’action n’a pas pu être effectuée."));
    }
  };

  const openPreview = async () => {
    if (!draft.id) return;
    try {
      const payload = await request(
        `/api/agent/dossiers/${encodeURIComponent(draft.id)}/preview`,
        { method: "POST", body: JSON.stringify(draft) },
      );
      setPreview(payload.projection);
    } catch (error) {
      setMessage(agentErrorFeedback(error, "La prévisualisation est indisponible."));
    }
  };

  const downloadPdf = async () => {
    if (!draft.id) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/agent/dossiers/${encodeURIComponent(draft.id)}/pdf`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload?.message || "Téléchargement indisponible.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "dossier-recrutement.pdf";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(agentErrorFeedback(error, "Le PDF n’a pas pu être téléchargé."));
    } finally {
      setBusy(false);
    }
  };

  const toggleAthlete = (athleteIdentityId: string) => {
    setDraft((current) => ({
      ...current,
      items: selectedIds.has(athleteIdentityId)
        ? current.items.filter((item) => item.athleteIdentityId !== athleteIdentityId)
        : [...current.items, { athleteIdentityId, argument: "" }],
    }));
  };

  const moveAthlete = (index: number, direction: -1 | 1) => {
    setDraft((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.items.length) return current;
      const items = [...current.items];
      [items[index], items[target]] = [items[target], items[index]];
      return { ...current, items };
    });
  };

  const copyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setMessage(agentFeedback("Lien copié.", "success"));
    } catch {
      setMessage(agentFeedback(
        "Copie automatique indisponible. Sélectionnez le lien manuellement.",
        "warning",
      ));
    }
  };

  const requestDossierPermissions = async (mandate: AgentMandate) => {
    try {
      const permissions = dossierPermissions.filter((permission) =>
        !mandate.permissions.includes(permission));
      await request(
        `/api/agent/mandates/${encodeURIComponent(mandate.id)}/permission-extensions`,
        {
          method: "POST",
          body: JSON.stringify({
            permissions,
            message: "Autorisations demandées pour le dossier de recrutement.",
          }),
        },
      );
      setMessage(agentFeedback(
        "La demande d’autorisation a été envoyée. Les droits restent inchangés jusqu’à son acceptation.",
        "success",
      ));
    } catch (error) {
      setMessage(agentErrorFeedback(
        error,
        "La demande d’autorisation n’a pas pu être envoyée.",
      ));
    }
  };

  const uploadCover = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/agent/dossiers/cover", {
        method: "POST",
        credentials: "include",
        body,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Import impossible.");
      setDraft((current) => ({ ...current, coverImageUrl: payload.visual.url }));
      setMessage(agentFeedback(
        "Image de couverture importée. Enregistrez le dossier pour la conserver.",
        "info",
      ));
    } catch (error) {
      setMessage(agentErrorFeedback(error, "L’image n’a pas pu être importée."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.shell}>
      <div className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Recrutement clubs</p>
          <h1 className={styles.title}>Dossiers</h1>
          <p className={styles.subtitle}>Composez une sélection privée, contrôlée et cohérente avec les consentements actifs.</p>
        </div>
        <button type="button" onClick={() => { setDraft(emptyDraft()); setShareUrl(""); }}><Plus aria-hidden />Nouveau dossier</button>
      </div>

      <AgentStatusMessage feedback={message} />

      <div className={styles.dossierLayout}>
        <aside className={styles.panel}>
          <div className={styles.panelHeader}><h2>Dossiers</h2><span className={styles.muted}>{dossiers.length}</span></div>
          <div className={styles.dossierList}>
            {dossiers.map((dossier) => (
              <button
                type="button"
                className={draft.id === dossier.id ? styles.dossierListActive : ""}
                onClick={() => { setDraft(draftFromDossier(dossier)); setShareUrl(""); }}
                key={dossier.id}
              >
                <span><strong>{dossier.title}</strong><small>{dossier.recipientClub}</small></span>
                <span className={styles.badge}>{statusLabel[dossier.status]}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className={styles.dossierEditor}>
          <article className={styles.panel}>
            <div className={styles.panelHeader}>
              <div><p className={styles.sectionEyebrow}>Configuration</p><h2>{draft.id ? "Modifier le dossier" : "Créer un dossier"}</h2></div>
              <div className={`${styles.inlineActions} ${styles.dossierActions}`}>
                <button type="button" disabled={busy || !draft.id} onClick={() => void openPreview()}><Eye aria-hidden />Prévisualiser</button>
                <button type="button" disabled={busy || !draft.id} onClick={() => void downloadPdf()}><Download aria-hidden />Télécharger le PDF</button>
                {draft.id ? <a href="#dossier-liens">Gérer les liens privés</a> : null}
                <button type="button" disabled={busy || !draft.id || fixturesReadOnly} onClick={() => void action("share")}><Link2 aria-hidden />Créer un lien privé</button>
                <button type="button" disabled={busy || fixturesReadOnly} onClick={() => void save()}><Save aria-hidden />Enregistrer</button>
              </div>
            </div>
            {draft.id ? <p className={styles.muted}>Le PDF utilise la dernière version enregistrée du dossier.</p> : null}
            <div className={styles.formGrid}>
              <label>Titre<input className={styles.input} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
              <label>Saison recherchée<input className={styles.input} value={draft.targetSeason} onChange={(event) => setDraft({ ...draft, targetSeason: event.target.value })} placeholder="2027–2028" /></label>
              <label>Club destinataire<input className={styles.input} value={draft.recipientClub} onChange={(event) => setDraft({ ...draft, recipientClub: event.target.value })} /></label>
              <label>Interlocuteur<input className={styles.input} value={draft.recipientContact} onChange={(event) => setDraft({ ...draft, recipientContact: event.target.value })} /></label>
              <label className={styles.fullWidth}>
                Image de couverture
                <input
                  className={styles.input}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={fixturesReadOnly || busy}
                  onChange={(event) => void uploadCover(event.target.files?.[0] ?? null)}
                />
                <small>Stockage sécurisé KLIQUE · JPEG, PNG ou WebP · 10 Mo maximum.</small>
              </label>
              <label className={styles.fullWidth}>Introduction<textarea className={styles.textarea} value={draft.introduction} onChange={(event) => setDraft({ ...draft, introduction: event.target.value })} /></label>
            </div>
          </article>

          <article className={styles.panel}>
            <div className={styles.panelHeader}><div><p className={styles.sectionEyebrow}>Portefeuille</p><h2>Sélection des athlètes</h2></div><span className={styles.muted}>{draft.items.length} sélectionné{draft.items.length === 1 ? "" : "s"}</span></div>
            <div className={styles.athleteSelector}>
              {athletes.map((athlete) => (
                <label key={athlete.athleteIdentityId}>
                  <input type="checkbox" checked={selectedIds.has(athlete.athleteIdentityId)} onChange={() => toggleAthlete(athlete.athleteIdentityId)} />
                  <span><strong>{athlete.displayName}</strong><small>{athlete.positionDiscipline || athlete.sport} · {athlete.clubTeam || "Club à confirmer"}</small></span>
                  <span className={styles.badge}>{athlete.mandateStatus === "active" ? "Mandat actif" : "À vérifier"}</span>
                </label>
              ))}
            </div>
          </article>

          {draft.items.length ? (
            <article className={styles.panel}>
              <div className={styles.panelHeader}><div><p className={styles.sectionEyebrow}>Narration</p><h2>Ordre et argumentaires</h2></div></div>
              <div className={styles.selectedAthletes}>
                {draft.items.map((item, index) => {
                  const athlete = athletes.find((candidate) =>
                    candidate.athleteIdentityId === item.athleteIdentityId);
                  return (
                    <div key={item.athleteIdentityId}>
                      <div className={styles.selectedAthleteHeader}>
                        <span>{String(index + 1).padStart(2, "0")}</span>
                        <strong>{athlete?.displayName ?? "Athlète"}</strong>
                        <button type="button" aria-label="Monter" disabled={index === 0} onClick={() => moveAthlete(index, -1)}><ArrowUp aria-hidden /></button>
                        <button type="button" aria-label="Descendre" disabled={index === draft.items.length - 1} onClick={() => moveAthlete(index, 1)}><ArrowDown aria-hidden /></button>
                      </div>
                      <textarea
                        className={styles.textarea}
                        value={item.argument}
                        onChange={(event) => setDraft((current) => ({
                          ...current,
                          items: current.items.map((candidate) =>
                            candidate.athleteIdentityId === item.athleteIdentityId
                              ? { ...candidate, argument: event.target.value }
                              : candidate),
                        }))}
                        placeholder="Argumentaire individuel libre"
                      />
                    </div>
                  );
                })}
              </div>
            </article>
          ) : null}

          {draft.id ? (
            <article className={styles.panel} id="dossier-liens">
              <div className={styles.panelHeader}><div><p className={styles.sectionEyebrow}>Partage privé</p><h2>Diffusion et suivi</h2></div><span className={styles.badge}>{selectedDossier ? statusLabel[selectedDossier.status] : "Brouillon"}</span></div>
              <div className={styles.shareGrid}>
                {selectedDossier?.shares.length && !shareUrl ? (
                  <p className={styles.muted}>Les liens existants ne peuvent pas être récupérés : seul leur condensat est conservé. Créez explicitement un nouveau lien si nécessaire.</p>
                ) : null}
                <label>Expiration<input className={styles.input} type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} /></label>
                <button type="button" disabled={busy || fixturesReadOnly} onClick={() => void action("share")}><Link2 aria-hidden />Créer un lien privé</button>
                {shareUrl ? (
                  <div className={styles.shareResult}>
                    <label>Lien privé<input className={styles.input} readOnly value={shareUrl} /></label>
                    <button type="button" onClick={() => void copyShareUrl()}><Copy aria-hidden />Copier le lien</button>
                    {accompaniment ? <textarea className={styles.textarea} readOnly value={accompaniment} aria-label="Texte d’accompagnement" /> : null}
                  </div>
                ) : null}
                {selectedDossier?.status === "interrupted" ? (
                  <AgentStatusMessage feedback={agentFeedback(
                    "Lien interrompu après un changement d’autorisation. Le dossier et ses argumentaires sont conservés ; vérifiez les droits avant de créer un nouveau lien.",
                    "warning",
                  )} />
                ) : null}
              </div>
              {mandates.filter((mandate) =>
                mandate.status === "active"
                && selectedIds.has(mandate.athleteIdentityId)
                && dossierPermissions.some((permission) => !mandate.permissions.includes(permission))).length ? (
                  <div className={styles.consentFlow}>
                    <p>
                      <strong>Droits manquants pour certains profils</strong>
                      <span>
                        Les informations et exports restent limités aux autorisations accordées.
                      </span>
                    </p>
                    {mandates.filter((mandate) =>
                      mandate.status === "active"
                      && selectedIds.has(mandate.athleteIdentityId)
                      && dossierPermissions.some((permission) => !mandate.permissions.includes(permission))).map((mandate) => (
                      <div key={mandate.id}>
                        <p>{mandate.athleteName} : {dossierPermissions
                          .filter((permission) => !mandate.permissions.includes(permission))
                          .map((permission) => agentPermissionDetails[permission].label)
                          .join(", ")}</p>
                        <button
                          type="button"
                          disabled={busy || fixturesReadOnly}
                          onClick={() => void requestDossierPermissions(mandate)}
                        >
                          Demander ces droits pour {mandate.athleteName}
                        </button>
                      </div>
                      ))}
                  </div>
                ) : null}
              {selectedDossier?.shares.length ? (
                <div className={styles.trackingGrid}>
                  <div><strong>{selectedDossier.tracking.viewCount}</strong><span>consultation{selectedDossier.tracking.viewCount === 1 ? " cumulée" : "s cumulées"}</span></div>
                  <div><strong>{selectedDossier.tracking.downloadCount}</strong><span>téléchargement{selectedDossier.tracking.downloadCount === 1 ? " cumulé" : "s cumulés"}</span></div>
                  <div><strong>{selectedDossier.tracking.lastViewedAt ? new Intl.DateTimeFormat("fr-CH").format(new Date(selectedDossier.tracking.lastViewedAt)) : "Jamais"}</strong><span>dernière consultation</span></div>
                </div>
              ) : null}
              {selectedDossier?.shares.length ? (
                <div className={styles.athleteList}>
                  {selectedDossier.shares.map((share, index) => (
                    <article className={styles.collaborator} key={share.id}>
                      <div>
                        <p className={styles.athleteName}>Lien {selectedDossier.shares.length - index}</p>
                        <p className={styles.muted}>
                          Créé le {new Intl.DateTimeFormat("fr-CH").format(new Date(share.createdAt))}
                          {" · "}
                          Expire le {new Intl.DateTimeFormat("fr-CH").format(new Date(share.expiresAt))}
                        </p>
                        <p className={styles.muted}>
                          {share.viewCount} consultation{share.viewCount === 1 ? "" : "s"}
                          {" · "}
                          {share.downloadCount} téléchargement{share.downloadCount === 1 ? "" : "s"}
                          {" · "}
                          Dernière consultation : {share.lastViewedAt
                            ? new Intl.DateTimeFormat("fr-CH", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(share.lastViewedAt))
                            : "jamais"}
                        </p>
                      </div>
                      <div className={styles.badges}>
                        <span className={share.status === "active"
                          ? styles.badge
                          : styles.badgeDark}>
                          {share.status === "active" ? "Actif"
                            : share.status === "expired" ? "Expiré" : "Révoqué"}
                        </span>
                        {share.status === "active" ? (
                          <button
                            type="button"
                            disabled={busy || fixturesReadOnly}
                            onClick={() => void action("revoke", share.id)}
                          >
                            <ShieldOff aria-hidden />
                            Révoquer ce lien
                          </button>
                        ) : null}
                      </div>
                    </article>
                  ))}
                  <p className={styles.muted}>
                    Révoquer un lien coupe uniquement cet accès. La révocation du mandat se gère
                    séparément dans Mandats & consentements.
                  </p>
                </div>
              ) : null}
              <div className={styles.inlineActions}>
                <button type="button" disabled={busy || fixturesReadOnly} onClick={() => void action("duplicate")}><Files aria-hidden />Dupliquer</button>
                <button type="button" disabled={busy || fixturesReadOnly} onClick={() => void action("archive")}><Archive aria-hidden />Archiver</button>
              </div>
              {selectedDossier?.history.length ? (
                <details className={styles.historyDisclosure}>
                  <summary>Historique immuable</summary>
                  <div>{selectedDossier.history.map((event) => (
                    <p key={event.id}><strong>{event.eventType}</strong><span>{new Intl.DateTimeFormat("fr-CH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(event.createdAt))}</span></p>
                  ))}</div>
                </details>
              ) : null}
            </article>
          ) : null}
        </div>
      </div>

      {preview ? (
        <div className={styles.previewOverlay} role="dialog" aria-modal="true" aria-label="Prévisualisation du dossier">
          <button type="button" className={styles.previewClose} onClick={() => setPreview(null)}><X aria-hidden />Fermer</button>
          <div className={dossierStyles.document}>
            <RecruitmentDossierView projection={preview} preview />
          </div>
        </div>
      ) : null}
    </section>
  );
}
