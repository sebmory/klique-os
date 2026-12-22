"use client";

import { useEffect, useMemo, useState } from "react";
import type { AgentAgency } from "@/lib/agents/domain";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import { normalizeAgentUrl } from "@/lib/agents/urls";
import { AgentStatusMessage } from "./AgentStatusMessage";
import styles from "./AgentWorkspace.module.css";

const split = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);

export function AgentAgencyProfileEditor() {
  const [agency, setAgency] = useState<AgentAgency | null>(null);
  const [message, setMessage] = useState<AgentFeedback | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const logoPreviewUrl = useMemo(
    () => logoFile ? URL.createObjectURL(logoFile) : null,
    [logoFile],
  );

  useEffect(() => {
    fetch("/api/agent/agency", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Profil indisponible.");
        setAgency(payload.agency);
      })
      .catch((error) =>
        setMessage(agentErrorFeedback(error, "Le profil de l’agence est indisponible.")));
  }, []);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    };
  }, [logoPreviewUrl]);

  const save = async () => {
    if (!agency) return;
    setMessage(null);
    let normalizedAgency: AgentAgency;
    try {
      normalizedAgency = {
        ...agency,
        website: normalizeAgentUrl(agency.website),
        socialLinks: agency.socialLinks.map((item) => ({
          ...item,
          url: normalizeAgentUrl(item.url),
        })),
      };
    } catch {
      setMessage(agentFeedback(
        "Vérifiez le site web et les liens sociaux avant l’enregistrement.",
        "error",
      ));
      return;
    }
    const response = await fetch("/api/agent/agency", {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(normalizedAgency),
    });
    const payload = await response.json();
    if (!response.ok) return setMessage(agentErrorFeedback(payload?.message, "Le profil n’a pas pu être enregistré."));
    setAgency(payload.agency);
    setMessage(agentFeedback("Profil de l’agence enregistré.", "success"));
  };

  const uploadLogo = async () => {
    if (!logoFile) return;
    setLogoUploading(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set("file", logoFile);
      const response = await fetch("/api/agent/agency/logo", {
        method: "POST",
        credentials: "include",
        body,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Import du logo impossible.");
      setAgency(payload.agency);
      setLogoFile(null);
      setMessage(agentFeedback("Logo de l’agence enregistré.", "success"));
    } catch (error) {
      setMessage(agentErrorFeedback(error, "Le logo n’a pas pu être importé."));
    } finally {
      setLogoUploading(false);
    }
  };

  if (!agency) return <div className={styles.loading}>{message?.text || "Chargement…"}</div>;
  return (
    <section className={styles.shell}>
      <div className={`${styles.hero} ${styles.agencyHero}`}>
        <div
          className={`${styles.agencyHeroMark} ${logoPreviewUrl || agency.logoUrl ? styles.agencyHeroMarkImage : ""}`}
          style={logoPreviewUrl || agency.logoUrl ? { backgroundImage: `url("${logoPreviewUrl ?? agency.logoUrl}")` } : undefined}
          role="img"
          aria-label={`Logo de ${agency.displayName}`}
        >
          {!logoPreviewUrl && !agency.logoUrl ? agency.displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("") : null}
        </div>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Profil de l’agence</p>
          <h1 className={styles.title}>{agency.displayName}</h1>
          <p className={styles.heroMeta}>{[...agency.sports, ...agency.countries].filter(Boolean).join(" · ")}</p>
          <p className={styles.agencyHeroPresentation}>{agency.presentation || "Présentez ici l’expertise et le positionnement de votre agence."}</p>
        </div>
        <div className={styles.heroStatus}><span className={styles.badge}>Profil actif</span><strong>{agency.contactEmail}</strong></div>
      </div>
      <AgentStatusMessage feedback={message} />
      <article className={styles.panel}>
        <div className={styles.panelHeader}><div><p className={styles.sectionEyebrow}>Identité</p><h2>Informations de l’agence</h2></div><p className={styles.muted}>Ces informations accompagnent vos présentations.</p></div>
        <div className={styles.formGrid}>
          <label>Nom affiché<input className={styles.input} value={agency.displayName} onChange={(e) => setAgency({ ...agency, displayName: e.target.value })} /></label>
          <label>Raison sociale<input className={styles.input} value={agency.legalName} onChange={(e) => setAgency({ ...agency, legalName: e.target.value })} /></label>
          <label className={styles.logoUpload}>
            Logo de l’agence
            <input
              className={styles.input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)}
            />
            <small>JPEG, PNG ou WebP · 10 Mo maximum · 320 px minimum.</small>
            {logoFile ? (
              <button type="button" disabled={logoUploading} onClick={() => void uploadLogo()}>
                {logoUploading ? "Import en cours…" : "Importer ce logo"}
              </button>
            ) : null}
          </label>
          <label>E-mail<input className={styles.input} type="email" value={agency.contactEmail} onChange={(e) => setAgency({ ...agency, contactEmail: e.target.value })} /></label>
          <label>Téléphone<input className={styles.input} value={agency.phone} onChange={(e) => setAgency({ ...agency, phone: e.target.value })} /></label>
          <label>Site web<input className={styles.input} inputMode="url" placeholder="agence.ch" value={agency.website} onChange={(e) => setAgency({ ...agency, website: e.target.value })} /></label>
          <label>Sports<input className={styles.input} value={agency.sports.join(", ")} onChange={(e) => setAgency({ ...agency, sports: split(e.target.value) })} /></label>
          <label>Pays<input className={styles.input} value={agency.countries.join(", ")} onChange={(e) => setAgency({ ...agency, countries: split(e.target.value) })} /></label>
          <label className={styles.fullWidth}>Présentation<textarea className={styles.textarea} value={agency.presentation} onChange={(e) => setAgency({ ...agency, presentation: e.target.value })} /></label>
          <label>Licences et accréditations<textarea className={styles.textarea} value={agency.licences.map((item) => `${item.label}: ${item.value}`).join("\n")} onChange={(e) => setAgency({ ...agency, licences: e.target.value.split("\n").map((line) => line.split(":")).filter(([label, value]) => label?.trim() && value?.trim()).map(([label, ...value]) => ({ label: label.trim(), value: value.join(":").trim() })) })} /></label>
          <label>Réseaux sociaux<textarea className={styles.textarea} value={agency.socialLinks.map((item) => `${item.label}: ${item.url}`).join("\n")} onChange={(e) => setAgency({ ...agency, socialLinks: e.target.value.split("\n").map((line) => line.split(":")).filter(([label, ...url]) => label?.trim() && url.join(":").trim()).map(([label, ...url]) => ({ label: label.trim(), url: url.join(":").trim() })) })} /></label>
        </div>
        <button type="button" onClick={() => void save()}>Enregistrer le profil</button>
      </article>
    </section>
  );
}
