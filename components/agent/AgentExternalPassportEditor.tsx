"use client";

import { useState } from "react";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import type {
  AthletePassportData,
  AthletePassportDeclaredCareerEntry,
  AthletePassportDeclaredSeason,
  AthletePassportHonour,
  AthletePassportMediaLink,
} from "@/types/athlete-passport";
import styles from "./AgentExternalPassportEditor.module.css";

type Props = {
  athleteIdentityId: string;
  data: AthletePassportData;
  canManageMedia: boolean;
  saving: boolean;
  onChange: (data: AthletePassportData) => void;
  onSave: () => void;
};

const uid = (): string => crypto.randomUUID();

const textList = (value: string): string[] =>
  value.split(",").map((item) => item.trim()).filter(Boolean);

const addCareer = (): AthletePassportDeclaredCareerEntry => ({
  id: uid(),
  season: "",
  club: "",
  team: "",
  competition: "",
  role: "",
  summary: "",
  provenance: "agency_declared",
});

const addSeason = (): AthletePassportDeclaredSeason => ({
  id: uid(),
  season: "",
  club: "",
  team: "",
  competition: "",
  metrics: [],
  source: "",
  confirmedAt: null,
  provenance: "agency_declared",
});

const addHonour = (): AthletePassportHonour => ({
  id: uid(),
  kind: "team_title",
  period: "",
  teamSelection: "",
  category: "",
  competition: "",
  fact: "",
  source: "",
  status: "draft",
  selectionParticipation: null,
  confirmedSelectionCount: null,
  sourceDistinctionId: null,
});

const addMedia = (): AthletePassportMediaLink => ({
  id: uid(),
  kind: "highlight",
  label: "",
  url: "",
  provenance: "agency_declared",
});

export function AgentExternalPassportEditor({
  athleteIdentityId,
  data,
  canManageMedia,
  saving,
  onChange,
  onSave,
}: Props) {
  const [uploading, setUploading] = useState<"portrait" | "gallery" | null>(null);
  const [uploadError, setUploadError] = useState("");
  const career = data.declaredCareer ?? [];
  const seasons = data.declaredSeasons ?? [];
  const mediaLinks = data.mediaLinks ?? [];

  const update = <Key extends keyof AthletePassportData>(
    key: Key,
    value: AthletePassportData[Key],
  ) => onChange({ ...data, [key]: value });

  const upload = async (file: File, target: "portrait" | "gallery") => {
    setUploading(target);
    setUploadError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch(
        `/api/agent/portfolio/${encodeURIComponent(athleteIdentityId)}/passport/media`,
        { method: "POST", credentials: "include", body },
      );
      const payload = await response.json() as {
        message?: string;
        visual?: { url?: string; pathname?: string };
      };
      if (!response.ok || !payload.visual?.url) {
        throw new Error(payload.message || "Import impossible.");
      }
      if (target === "portrait") {
        update("portraitUrl", payload.visual.url);
      } else {
        update("gallery", [
          ...data.gallery,
          {
            visualId: payload.visual.pathname || uid(),
            url: payload.visual.url,
            caption: "",
            credit: "",
          },
        ]);
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Import impossible.");
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className={styles.editor}>
      <header className={styles.header}>
        <div>
          <span>Données déclarées par l’agence</span>
          <h4>Compléter le Player Passport</h4>
          <p>Les statistiques officielles restent séparées et ne sont jamais modifiées ici.</p>
        </div>
        <button type="button" onClick={onSave} disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer une nouvelle version"}
        </button>
      </header>

      <fieldset>
        <legend>Identité et profil</legend>
        <div className={styles.grid}>
          <label><span>Identité sportive</span><input value={data.athleteName} onChange={(event) => update("athleteName", event.target.value)} /></label>
          <label><span>Sport</span><input value={data.sport} onChange={(event) => update("sport", event.target.value)} /></label>
          <label><span>Date de naissance</span><input type="date" value={data.birthDate ?? ""} onChange={(event) => update("birthDate", event.target.value || null)} /></label>
          <label><span>Nationalités</span><input value={(data.nationalities ?? []).map((item) => item.countryName).join(", ")} onChange={(event) => update("nationalities", textList(event.target.value).map((countryName) => ({ countryCode: null, countryName })))} placeholder="Suisse, France" /></label>
          <label><span>Taille (cm)</span><input type="number" min="50" max="400" value={data.heightCm ?? ""} onChange={(event) => update("heightCm", event.target.value ? Number(event.target.value) : null)} /></label>
          <label><span>Poids (kg)</span><input type="number" min="20" max="300" step="0.1" value={data.weightKg ?? ""} onChange={(event) => update("weightKg", event.target.value ? Number(event.target.value) : null)} /></label>
          <label><span>Envergure (cm)</span><input type="number" min="50" max="400" value={data.wingspanCm ?? ""} onChange={(event) => update("wingspanCm", event.target.value ? Number(event.target.value) : null)} /></label>
          <label><span>Portée debout (cm)</span><input type="number" min="50" max="400" value={data.standingReachCm ?? ""} onChange={(event) => update("standingReachCm", event.target.value ? Number(event.target.value) : null)} /></label>
        </div>
        {canManageMedia ? (
          <label className={styles.upload}>
            <ImagePlus aria-hidden />
            <span>{uploading === "portrait" ? "Import du portrait…" : data.portraitUrl ? "Remplacer le portrait" : "Ajouter le portrait"}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading !== null} onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file, "portrait");
              event.target.value = "";
            }} />
          </label>
        ) : <p className={styles.notice}>Le droit Médias est requis pour modifier le portrait et les médias.</p>}
      </fieldset>

      <fieldset>
        <legend>Situation sportive</legend>
        <div className={styles.grid}>
          <label><span>Club</span><input value={data.clubTeam} onChange={(event) => update("clubTeam", event.target.value)} /></label>
          <label><span>Équipe</span><input value={data.team ?? ""} onChange={(event) => update("team", event.target.value)} /></label>
          <label><span>Compétition</span><input value={data.competition ?? ""} onChange={(event) => update("competition", event.target.value)} /></label>
          <label><span>Poste / discipline</span><input value={data.positionDiscipline} onChange={(event) => update("positionDiscipline", event.target.value)} /></label>
        </div>
        <label><span>Présentation courte</span><textarea value={data.shortPresentation} onChange={(event) => update("shortPresentation", event.target.value)} /></label>
        <label><span>Biographie</span><textarea value={data.biography ?? ""} onChange={(event) => update("biography", event.target.value)} /></label>
        <label><span>Points forts</span><input value={(data.strengths ?? []).join(", ")} onChange={(event) => update("strengths", textList(event.target.value))} placeholder="Lecture du jeu, explosivité, leadership" /></label>
      </fieldset>

      <fieldset>
        <legend>Disponibilité et projet</legend>
        <div className={styles.grid}>
          <label><span>Disponibilité</span><input value={data.sportingProject.availability} onChange={(event) => update("sportingProject", { ...data.sportingProject, availability: event.target.value })} /></label>
          <label><span>Langues</span><input value={data.sportingProject.languages} onChange={(event) => update("sportingProject", { ...data.sportingProject, languages: event.target.value })} /></label>
          <label><span>Formation</span><input value={data.sportingProject.education} onChange={(event) => update("sportingProject", { ...data.sportingProject, education: event.target.value })} /></label>
          <label><span>Diplôme</span><input value={data.sportingProject.diploma} onChange={(event) => update("sportingProject", { ...data.sportingProject, diploma: event.target.value })} /></label>
        </div>
        <label><span>Projet sportif recherché</span><textarea value={data.sportingProject.soughtProjects} onChange={(event) => update("sportingProject", { ...data.sportingProject, soughtProjects: event.target.value })} /></label>
      </fieldset>

      <fieldset>
        <legend>Carrière déclarative</legend>
        {career.map((entry, index) => (
          <article className={styles.repeatable} key={entry.id}>
            <div className={styles.repeatableHeader}><strong>Étape {index + 1}</strong><button type="button" aria-label={`Supprimer l’étape ${index + 1}`} onClick={() => update("declaredCareer", career.filter((item) => item.id !== entry.id))}><Trash2 aria-hidden /></button></div>
            <div className={styles.grid}>
              {(["season", "club", "team", "competition", "role"] as const).map((field) => (
                <label key={field}><span>{{ season: "Saison", club: "Club", team: "Équipe", competition: "Compétition", role: "Rôle / poste" }[field]}</span><input value={entry[field]} onChange={(event) => update("declaredCareer", career.map((item) => item.id === entry.id ? { ...item, [field]: event.target.value } : item))} /></label>
              ))}
            </div>
            <label><span>Résumé</span><textarea value={entry.summary} onChange={(event) => update("declaredCareer", career.map((item) => item.id === entry.id ? { ...item, summary: event.target.value } : item))} /></label>
          </article>
        ))}
        <button className={styles.add} type="button" onClick={() => update("declaredCareer", [...career, addCareer()])}><Plus aria-hidden />Ajouter une étape</button>
      </fieldset>

      <fieldset>
        <legend>Statistiques déclaratives par saison</legend>
        {seasons.map((season, index) => (
          <article className={styles.repeatable} key={season.id}>
            <div className={styles.repeatableHeader}><strong>Saison {index + 1} · déclaratif</strong><button type="button" aria-label={`Supprimer la saison ${index + 1}`} onClick={() => update("declaredSeasons", seasons.filter((item) => item.id !== season.id))}><Trash2 aria-hidden /></button></div>
            <div className={styles.grid}>
              {(["season", "club", "team", "competition", "source"] as const).map((field) => (
                <label key={field}><span>{{ season: "Saison", club: "Club", team: "Équipe", competition: "Compétition", source: "Source déclarée" }[field]}</span><input value={season[field]} onChange={(event) => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, [field]: event.target.value } : item))} /></label>
              ))}
              <label><span>Confirmé le</span><input type="date" value={season.confirmedAt ?? ""} onChange={(event) => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, confirmedAt: event.target.value || null } : item))} /></label>
            </div>
            <div className={styles.metrics}>
              {season.metrics.map((metric) => (
                <div key={metric.id}>
                  <input aria-label="Métrique" value={metric.label} onChange={(event) => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, metrics: item.metrics.map((value) => value.id === metric.id ? { ...value, label: event.target.value } : value) } : item))} placeholder="Points / match" />
                  <input aria-label="Valeur" value={metric.value} onChange={(event) => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, metrics: item.metrics.map((value) => value.id === metric.id ? { ...value, value: event.target.value } : value) } : item))} placeholder="14,2" />
                  <button type="button" aria-label="Supprimer la métrique" onClick={() => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, metrics: item.metrics.filter((value) => value.id !== metric.id) } : item))}><Trash2 aria-hidden /></button>
                </div>
              ))}
              <button className={styles.add} type="button" onClick={() => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, metrics: [...item.metrics, { id: uid(), label: "", value: "" }] } : item))}><Plus aria-hidden />Ajouter une métrique</button>
            </div>
          </article>
        ))}
        <button className={styles.add} type="button" onClick={() => update("declaredSeasons", [...seasons, addSeason()])}><Plus aria-hidden />Ajouter une saison</button>
      </fieldset>

      <fieldset>
        <legend>Palmarès déclaré</legend>
        {data.honours.map((honour, index) => (
          <article className={styles.repeatable} key={honour.id}>
            <div className={styles.repeatableHeader}><strong>Repère {index + 1}</strong><button type="button" aria-label={`Supprimer le repère ${index + 1}`} onClick={() => update("honours", data.honours.filter((item) => item.id !== honour.id))}><Trash2 aria-hidden /></button></div>
            <div className={styles.grid}>
              <label><span>Type</span><select value={honour.kind} onChange={(event) => update("honours", data.honours.map((item) => item.id === honour.id ? { ...item, kind: event.target.value as AthletePassportHonour["kind"], selectionParticipation: null, confirmedSelectionCount: null } : item))}><option value="team_title">Titre collectif</option><option value="individual_distinction">Distinction individuelle</option><option value="selection">Sélection</option></select></label>
              <label><span>Statut</span><select value={honour.status} onChange={(event) => update("honours", data.honours.map((item) => item.id === honour.id ? { ...item, status: event.target.value as AthletePassportHonour["status"] } : item))}><option value="draft">Brouillon</option><option value="validated">Validé par l’agence</option></select></label>
              {honour.kind === "selection" ? (
                <label><span>Participation</span><select value={honour.selectionParticipation ?? ""} onChange={(event) => update("honours", data.honours.map((item) => item.id === honour.id ? { ...item, selectionParticipation: event.target.value ? event.target.value as AthletePassportHonour["selectionParticipation"] : null } : item))}><option value="">À préciser</option><option value="callup">Convocation</option><option value="participated">Participation effective</option></select></label>
              ) : null}
              {(["period", "teamSelection", "category", "competition", "fact", "source"] as const).map((field) => (
                <label key={field}><span>{{ period: "Saison / année", teamSelection: "Équipe / sélection", category: "Catégorie", competition: "Compétition", fact: "Résultat", source: "Source" }[field]}</span><input value={honour[field]} onChange={(event) => update("honours", data.honours.map((item) => item.id === honour.id ? { ...item, [field]: event.target.value } : item))} /></label>
              ))}
            </div>
          </article>
        ))}
        <button className={styles.add} type="button" onClick={() => update("honours", [...data.honours, addHonour()])}><Plus aria-hidden />Ajouter au palmarès</button>
      </fieldset>

      <fieldset>
        <legend>Photos, vidéos et highlights</legend>
        {canManageMedia ? (
          <>
            <div className={styles.gallery}>
              {data.gallery.map((image, index) => (
                <figure key={image.visualId}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image.url} alt="" />
                  <input aria-label={`Légende de la photo ${index + 1}`} value={image.caption} onChange={(event) => update("gallery", data.gallery.map((item) => item.visualId === image.visualId ? { ...item, caption: event.target.value } : item))} placeholder="Légende" />
                  <input aria-label={`Crédit de la photo ${index + 1}`} value={image.credit} onChange={(event) => update("gallery", data.gallery.map((item) => item.visualId === image.visualId ? { ...item, credit: event.target.value } : item))} placeholder="Crédit" />
                  <button type="button" onClick={() => update("gallery", data.gallery.filter((item) => item.visualId !== image.visualId))}>Retirer</button>
                </figure>
              ))}
            </div>
            {data.gallery.length < 6 ? (
              <label className={styles.upload}>
                <ImagePlus aria-hidden /><span>{uploading === "gallery" ? "Import…" : "Ajouter une photo"}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading !== null} onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void upload(file, "gallery");
                  event.target.value = "";
                }} />
              </label>
            ) : null}
            {mediaLinks.map((media, index) => (
              <div className={styles.mediaRow} key={media.id}>
                <select aria-label={`Type du média ${index + 1}`} value={media.kind} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, kind: event.target.value as AthletePassportMediaLink["kind"] } : item))}><option value="highlight">Highlight</option><option value="video">Vidéo</option></select>
                <input aria-label={`Libellé du média ${index + 1}`} value={media.label} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, label: event.target.value } : item))} placeholder="Highlights 2026" />
                <input aria-label={`URL du média ${index + 1}`} type="url" value={media.url} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, url: event.target.value } : item))} placeholder="https://…" />
                <button type="button" aria-label={`Supprimer le média ${index + 1}`} onClick={() => update("mediaLinks", mediaLinks.filter((item) => item.id !== media.id))}><Trash2 aria-hidden /></button>
              </div>
            ))}
            <button className={styles.add} type="button" onClick={() => update("mediaLinks", [...mediaLinks, addMedia()])}><Plus aria-hidden />Ajouter une vidéo ou un highlight</button>
          </>
        ) : <p className={styles.notice}>Les médias sont masqués et non modifiables après retrait de ce droit.</p>}
        {uploadError ? <p className={styles.error}>{uploadError}</p> : null}
      </fieldset>

      <footer className={styles.footer}>
        <span>Chaque enregistrement crée une version historisée.</span>
        <button type="button" onClick={onSave} disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer une nouvelle version"}
        </button>
      </footer>
    </div>
  );
}
