"use client";

import { useEffect, useMemo, useState } from "react";
import type { AgentAgency } from "@/lib/agents/domain";
import styles from "./AgentWorkspace.module.css";

const split = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);

export function AgentAgencyProfileEditor() {
  const [agency, setAgency] = useState<AgentAgency | null>(null);
  const [message, setMessage] = useState("");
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
      .catch((error) => setMessage(error instanceof Error ? error.message : "Profil indisponible."));
  }, []);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    };
  }, [logoPreviewUrl]);

  const save = async () => {
    if (!agency) return;
    setMessage("");
    const response = await fetch("/api/agent/agency", {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(agency),
    });
    const payload = await response.json();
    if (!response.ok) return setMessage(payload?.message || "Enregistrement impossible.");
    setAgency(payload.agency);
    setMessage("Profil agence enregistré.");
  };

  const uploadLogo = async () => {
    if (!logoFile) return;
    setLogoUploading(true);
    setMessage("");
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
      setMessage("Logo de l’agence enregistré.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Import du logo impossible.");
    } finally {
      setLogoUploading(false);
    }
  };

  if (!agency) return <div className={styles.loading}>{message || "Chargement…"}</div>;
  return (
    <section className={styles.shell}>
      <div className={`${styles.hero} ${styles.agencyHero}`}>
        <div
          className={styles.agencyHeroMark}
          style={logoPreviewUrl || agency.logoUrl ? { backgroundImage: `url("${logoPreviewUrl ?? agency.logoUrl}")` } : undefined}
        >
          {!logoPreviewUrl && !agency.logoUrl ? agency.displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("") : null}
        </div>
        <div className={styles.heroCopy}><p className={styles.eyebrow}>Profil de l’agence</p><h1 className={styles.title}>{agency.displayName}</h1><p className={styles.subtitle}>{agency.sports.join(" · ")} · {agency.countries.join(" · ")}</p></div>
        <div className={styles.heroStatus}><span className={styles.badge}>Profil actif</span><strong>{agency.contactEmail}</strong></div>
      </div>
      {message ? <div className={styles.error} role="status">{message}</div> : null}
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
          <label>Site web<input className={styles.input} value={agency.website} onChange={(e) => setAgency({ ...agency, website: e.target.value })} /></label>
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
