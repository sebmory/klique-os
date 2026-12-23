"use client";

import { useEffect, useMemo, useState } from "react";
import type { DragEvent, KeyboardEvent, ReactNode } from "react";
import Image from "next/image";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  Eye,
  ImagePlus,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import {
  normalizeDeclaredSeasonMetric,
} from "@/lib/athlete-passports/declared-performance";
import {
  buildDeclaredSeasonFromCareer,
  declaredSeasonKey,
  duplicateDeclaredSeason,
  findMatchingDeclaredSeason,
  parseLocalPassportDraft,
  serializeLocalPassportDraft,
} from "@/lib/athlete-passports/declared-seasons";
import { stableMediaIdentifier } from "@/lib/athlete-passports/media-identifiers";
import type {
  AthletePassportData,
  AthletePassportDeclaredCareerEntry,
  AthletePassportDeclaredMetric,
  AthletePassportHonour,
  AthletePassportMediaLink,
} from "@/types/athlete-passport";
import styles from "./AgentExternalPassportEditor.module.css";

type Props = {
  athleteIdentityId: string;
  data: AthletePassportData;
  canManageMedia: boolean;
  saving: boolean;
  statisticSuggestions?: string[];
  onChange: (data: AthletePassportData) => void;
  onPreview: () => void;
  onSave: () => Promise<boolean>;
};

type SectionId = "profile" | "situation" | "project" | "career" | "statistics" | "honours" | "media";

const sections: Array<{ id: SectionId; title: string }> = [
  { id: "profile", title: "Identité et profil" },
  { id: "situation", title: "Situation sportive" },
  { id: "project", title: "Disponibilité et projet" },
  { id: "career", title: "Carrière déclarative" },
  { id: "statistics", title: "Statistiques par saison" },
  { id: "honours", title: "Palmarès déclaré" },
  { id: "media", title: "Photos, vidéos et highlights" },
];

const basketballMetrics = [
  "Matchs joués", "Minutes / match", "Points / match", "Rebonds / match",
  "Passes décisives / match", "Interceptions / match", "Contres / match",
  "Pertes de balle / match", "Réussite à 2 pts (%)", "Réussite à 3 pts (%)",
  "Réussite aux tirs (%)", "Réussite aux lancers francs (%)",
];

const uid = (): string => crypto.randomUUID();
const textList = (value: string): string[] =>
  value.split(",").map((item) => item.trim()).filter(Boolean);

const nextSeason = (season: string): string => season.replace(
  /(\d{4})\D+(\d{2,4})/,
  (_, first: string, second: string) => {
    const secondYear = second.length === 2 ? Number(first.slice(0, 2) + second) : Number(second);
    return `${Number(first) + 1}–${secondYear + 1}`;
  },
);

const newCareer = (source?: AthletePassportDeclaredCareerEntry): AthletePassportDeclaredCareerEntry => ({
  id: uid(),
  season: source ? nextSeason(source.season) : "",
  club: source?.club ?? "",
  team: source?.team ?? "",
  competition: source?.competition ?? "",
  role: source?.role ?? "",
  summary: source?.summary ?? "",
  provenance: "agency_declared",
});

const newHonour = (source?: AthletePassportHonour): AthletePassportHonour => ({
  id: uid(),
  kind: source?.kind ?? "team_title",
  period: source?.period ?? "",
  teamSelection: source?.teamSelection ?? "",
  category: source?.category ?? "",
  competition: source?.competition ?? "",
  fact: source?.fact ?? "",
  source: source?.source ?? "",
  status: "draft",
  selectionParticipation: source?.selectionParticipation ?? null,
  confirmedSelectionCount: source?.confirmedSelectionCount ?? null,
  sourceDistinctionId: null,
});

const newMedia = (): AthletePassportMediaLink => ({
  id: uid(),
  kind: "highlight",
  label: "",
  url: "",
  description: "",
  eventDate: null,
  opponent: "",
  competition: "",
  thumbnailUrl: null,
  isPrimary: false,
  provenance: "agency_declared",
});

const youtubeThumbnail = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    const id = parsed.hostname.includes("youtu.be")
      ? parsed.pathname.slice(1)
      : parsed.searchParams.get("v");
    return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
  } catch {
    return null;
  }
};

const countFilled = (values: Array<unknown>): string => {
  const filled = values.filter((value) => (
    Array.isArray(value) ? value.length > 0 : String(value ?? "").trim().length > 0
  )).length;
  return `${filled}/${values.length}`;
};

function AccordionSection({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <details className={styles.section} open={open}>
      <summary onClick={(event) => { event.preventDefault(); onToggle(); }}>
        <span><strong>{title}</strong><small>{summary}</small></span>
        <ChevronDown aria-hidden />
      </summary>
      <div className={styles.sectionBody}>{children}</div>
    </details>
  );
}

export function AgentExternalPassportEditor({
  athleteIdentityId,
  data,
  canManageMedia,
  saving,
  statisticSuggestions = [],
  onChange,
  onPreview,
  onSave,
}: Props) {
  const storageKey = `klique:agent-passport-draft:${athleteIdentityId}`;
  const [initialSnapshot, setInitialSnapshot] = useState(() => JSON.stringify(data));
  const [openSections, setOpenSections] = useState<Set<SectionId>>(new Set());
  const [openItems, setOpenItems] = useState<Set<string>>(new Set());
  const [uploading, setUploading] = useState<"portrait" | "gallery" | null>(null);
  const [status, setStatus] = useState("");
  const [pendingDraft, setPendingDraft] = useState<AthletePassportData | null>(null);
  const [duplicateCareerId, setDuplicateCareerId] = useState<string | null>(null);
  const [duplicateTargetSeason, setDuplicateTargetSeason] = useState("");
  const [draggedGalleryIndex, setDraggedGalleryIndex] = useState<number | null>(null);
  const career = data.declaredCareer ?? [];
  const seasons = data.declaredSeasons ?? [];
  const mediaLinks = data.mediaLinks ?? [];
  const dirty = JSON.stringify(data) !== initialSnapshot;

  const metricPresets = useMemo(() => Array.from(new Set([
    ...(/\bbasket(?:ball)?\b/i.test(data.sport) ? basketballMetrics : []),
    ...statisticSuggestions,
  ])), [data.sport, statisticSuggestions]);

  useEffect(() => {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return;
    try {
      const restored = parseLocalPassportDraft(stored);
      if (JSON.stringify(restored) === JSON.stringify(data)) return;
      queueMicrotask(() => setPendingDraft(restored));
    } catch {
      localStorage.removeItem(storageKey);
      queueMicrotask(() =>
        setStatus("Le brouillon local était illisible et a été supprimé."));
    }
  // The persisted draft is checked once when this editor opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    if (!dirty) return;
    const timeout = window.setTimeout(() => {
      localStorage.setItem(storageKey, serializeLocalPassportDraft(data));
      setStatus("Brouillon privé enregistré automatiquement sur cet appareil.");
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [data, dirty, storageKey]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = <Key extends keyof AthletePassportData>(
    key: Key,
    value: AthletePassportData[Key],
  ) => onChange({ ...data, [key]: value });

  const openNewItem = (id: string, section: SectionId) => {
    setOpenSections((current) => new Set(current).add(section));
    setOpenItems((current) => new Set(current).add(id));
  };

  const toggleSection = (id: SectionId) => setOpenSections((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const toggleItem = (id: string) => setOpenItems((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const upload = async (file: File, target: "portrait" | "gallery") => {
    setUploading(target);
    setStatus("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch(
        `/api/agent/portfolio/${encodeURIComponent(athleteIdentityId)}/passport/media`,
        { method: "POST", credentials: "include", body },
      );
      const payload = await response.json() as {
        message?: string;
        visual?: { url?: string; pathname?: string; visualId?: string };
      };
      if (!response.ok || !payload.visual?.url) {
        throw new Error(payload.message || "Import impossible.");
      }
      if (target === "portrait") {
        update("portraitUrl", payload.visual.url);
      } else {
        update("gallery", [...data.gallery, {
          visualId: payload.visual.visualId
            || stableMediaIdentifier(payload.visual.pathname || "", payload.visual.url),
          url: payload.visual.url,
          caption: "",
          credit: "",
        }]);
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Import impossible.");
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    const saved = await onSave();
    if (!saved) return;
    localStorage.removeItem(storageKey);
    setInitialSnapshot(JSON.stringify(data));
  };

  const moveGallery = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= data.gallery.length) return;
    const gallery = [...data.gallery];
    [gallery[index], gallery[target]] = [gallery[target], gallery[index]];
    update("gallery", gallery);
  };

  const dropGallery = (event: DragEvent<HTMLElement>, targetIndex: number) => {
    event.preventDefault();
    if (draggedGalleryIndex === null || draggedGalleryIndex === targetIndex) {
      setDraggedGalleryIndex(null);
      return;
    }
    const gallery = [...data.gallery];
    const [dragged] = gallery.splice(draggedGalleryIndex, 1);
    gallery.splice(targetIndex, 0, dragged);
    update("gallery", gallery);
    setDraggedGalleryIndex(null);
  };

  const sectionSummary: Record<SectionId, string> = {
    profile: `${data.athleteName || "Identité à compléter"} · ${countFilled([data.birthDate, data.nationalities, data.heightCm, data.weightKg])}`,
    situation: `${data.clubTeam || "Club à compléter"} · ${data.positionDiscipline || "Poste à compléter"}`,
    project: `${data.sportingProject.availability || "Disponibilité à compléter"} · ${countFilled([data.sportingProject.soughtProjects, data.sportingProject.languages, data.sportingProject.education, data.sportingProject.diploma])}`,
    career: `${career.length} saison${career.length === 1 ? "" : "s"}`,
    statistics: `${seasons.length} saison${seasons.length === 1 ? "" : "s"}`,
    honours: `${data.honours.length} distinction${data.honours.length === 1 ? "" : "s"}`,
    media: `${data.gallery.length} photo${data.gallery.length === 1 ? "" : "s"} · ${mediaLinks.length} vidéo${mediaLinks.length === 1 ? "" : "s"}`,
  };

  const addMetricPreset = (seasonId: string, label: string) => {
    const metric: AthletePassportDeclaredMetric = { id: uid(), label, value: "" };
    update("declaredSeasons", seasons.map((item) => item.id === seasonId
      ? item.metrics.some((existing) => (
        normalizeDeclaredSeasonMetric(existing, item.metrics, data.sport).key
        === normalizeDeclaredSeasonMetric(metric, [...item.metrics, metric], data.sport).key
      ))
        ? item
        : { ...item, metrics: [...item.metrics, metric] }
      : item));
  };

  const openSeason = (seasonId: string) => {
    setOpenSections((current) => new Set(current).add("statistics"));
    setOpenItems((current) => new Set(current).add(seasonId));
  };

  const completeCareerSeason = (entry: AthletePassportDeclaredCareerEntry) => {
    const existing = findMatchingDeclaredSeason(seasons, entry);
    if (existing) {
      openSeason(existing.id);
      return;
    }
    const season = buildDeclaredSeasonFromCareer(entry, metricPresets, uid);
    update("declaredSeasons", [...seasons, season]);
    openSeason(season.id);
  };

  const confirmDuplication = (entry: AthletePassportDeclaredCareerEntry) => {
    const targetSeason = duplicateTargetSeason.trim();
    if (!targetSeason) {
      setStatus("Choisissez la saison cible avant de dupliquer.");
      return;
    }
    const identity = { ...entry, season: targetSeason };
    if (findMatchingDeclaredSeason(seasons, identity)) {
      setStatus("Cette saison, ce club, cette équipe et cette compétition existent déjà.");
      return;
    }
    const source = findMatchingDeclaredSeason(seasons, entry)
      ?? buildDeclaredSeasonFromCareer(entry, metricPresets, uid);
    const duplicate = duplicateDeclaredSeason(source, targetSeason, uid);
    update("declaredSeasons", [...seasons, duplicate]);
    setDuplicateCareerId(null);
    setDuplicateTargetSeason("");
    openSeason(duplicate.id);
  };

  const focusNextMetric = (
    event: KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const list = event.currentTarget.closest("[data-metric-list]");
    const inputs = Array.from(
      list?.querySelectorAll<HTMLInputElement>("[data-metric-value]") ?? [],
    );
    const index = inputs.indexOf(event.currentTarget);
    inputs[index + 1]?.focus();
  };

  const updateSeasonField = (
    seasonId: string,
    field: "season" | "club" | "team" | "competition" | "source",
    value: string,
  ) => {
    const current = seasons.find((season) => season.id === seasonId);
    if (!current) return;
    const candidate = { ...current, [field]: value };
    if (
      field !== "source"
      && seasons.some((season) =>
        season.id !== seasonId
        && declaredSeasonKey(season) === declaredSeasonKey(candidate))
    ) {
      setStatus("Cette saison, ce club, cette équipe et cette compétition existent déjà.");
      return;
    }
    update("declaredSeasons", seasons.map((season) =>
      season.id === seasonId ? candidate : season));
  };

  return (
    <div className={styles.editor}>
      <header className={styles.header}>
        <div>
          <span>Données déclarées par l’agence</span>
          <h4>Compléter le Player Passport</h4>
          <p>Les données officielles restent séparées et ne sont jamais modifiées ici.</p>
        </div>
        <span className={styles.completeness}>{countFilled([
          data.athleteName, data.clubTeam, data.positionDiscipline,
          data.shortPresentation, data.sportingProject.soughtProjects,
        ])} repères essentiels</span>
      </header>

      <div className={styles.expandActions}>
        <button type="button" onClick={() => setOpenSections(new Set(sections.map(({ id }) => id)))}>Tout déplier</button>
        <button type="button" onClick={() => setOpenSections(new Set())}>Tout replier</button>
      </div>

      {pendingDraft ? (
        <aside className={styles.restoreDraft}>
          <div>
            <strong>Brouillon privé disponible</strong>
            <span>
              {pendingDraft.declaredSeasons?.length ?? 0} saison(s) statistique(s),
              dont {(pendingDraft.declaredSeasons ?? []).filter((season) =>
                !season.season && !season.club && !season.team && !season.competition
                && season.metrics.every((metric) => !metric.label && !metric.value)).length} vide(s).
            </span>
          </div>
          <div>
            <button type="button" onClick={() => {
              onChange(pendingDraft);
              setPendingDraft(null);
              setStatus("Brouillon privé restauré.");
            }}>Restaurer</button>
            <button type="button" onClick={() => {
              localStorage.removeItem(storageKey);
              setPendingDraft(null);
              setStatus("Brouillon local ignoré.");
            }}>Ignorer</button>
          </div>
        </aside>
      ) : null}

      <AccordionSection title="Identité et profil" summary={sectionSummary.profile} open={openSections.has("profile")} onToggle={() => toggleSection("profile")}>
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
        {canManageMedia ? <label className={styles.upload}><ImagePlus aria-hidden /><span>{uploading === "portrait" ? "Import du portrait…" : "Ajouter ou remplacer le portrait"}</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading !== null} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file, "portrait"); event.target.value = ""; }} /></label> : null}
      </AccordionSection>

      <AccordionSection title="Situation sportive" summary={sectionSummary.situation} open={openSections.has("situation")} onToggle={() => toggleSection("situation")}>
        <div className={styles.grid}>
          <label><span>Club</span><input value={data.clubTeam} onChange={(event) => update("clubTeam", event.target.value)} /></label>
          <label><span>Équipe</span><input value={data.team ?? ""} onChange={(event) => update("team", event.target.value)} /></label>
          <label><span>Compétition / championnat</span><input value={data.competition ?? ""} onChange={(event) => update("competition", event.target.value)} /></label>
          <label><span>Poste / discipline</span><input value={data.positionDiscipline} onChange={(event) => update("positionDiscipline", event.target.value)} /></label>
        </div>
        <label><span>Présentation courte</span><textarea value={data.shortPresentation} onChange={(event) => update("shortPresentation", event.target.value)} /></label>
        <label><span>Biographie</span><textarea value={data.biography ?? ""} onChange={(event) => update("biography", event.target.value)} /></label>
        <label><span>Points forts</span><input value={(data.strengths ?? []).join(", ")} onChange={(event) => update("strengths", textList(event.target.value))} /></label>
      </AccordionSection>

      <AccordionSection title="Disponibilité et projet" summary={sectionSummary.project} open={openSections.has("project")} onToggle={() => toggleSection("project")}>
        <div className={styles.grid}>
          <label><span>Disponibilité</span><input value={data.sportingProject.availability} onChange={(event) => update("sportingProject", { ...data.sportingProject, availability: event.target.value })} /></label>
          <label><span>Langues</span><input value={data.sportingProject.languages} onChange={(event) => update("sportingProject", { ...data.sportingProject, languages: event.target.value })} /></label>
          <label><span>Formation</span><input value={data.sportingProject.education} onChange={(event) => update("sportingProject", { ...data.sportingProject, education: event.target.value })} /></label>
          <label><span>Diplôme</span><input value={data.sportingProject.diploma} onChange={(event) => update("sportingProject", { ...data.sportingProject, diploma: event.target.value })} /></label>
        </div>
        <label><span>Projet sportif recherché</span><textarea value={data.sportingProject.soughtProjects} onChange={(event) => update("sportingProject", { ...data.sportingProject, soughtProjects: event.target.value })} /></label>
      </AccordionSection>

      <AccordionSection title="Carrière déclarative" summary={sectionSummary.career} open={openSections.has("career")} onToggle={() => toggleSection("career")}>
        {career.map((entry, index) => (
          <details className={styles.repeatable} open={openItems.has(entry.id)} key={entry.id}>
            <summary onClick={(event) => { event.preventDefault(); toggleItem(entry.id); }}><span><strong>{entry.season || `Saison ${index + 1}`}</strong><small>{[entry.club, entry.team, entry.competition].filter(Boolean).join(" · ") || "À compléter"}</small></span><ChevronDown aria-hidden /></summary>
            <div className={styles.repeatableBody}>
              <div className={styles.cardActions}><button type="button" onClick={() => { const copy = newCareer(entry); update("declaredCareer", [...career, copy]); openNewItem(copy.id, "career"); }}><Copy aria-hidden />Dupliquer et proposer la saison suivante</button><button type="button" aria-label={`Supprimer la saison ${index + 1}`} onClick={() => update("declaredCareer", career.filter((item) => item.id !== entry.id))}><Trash2 aria-hidden /></button></div>
              <div className={styles.grid}>{(["season", "club", "team", "competition", "role"] as const).map((field) => <label key={field}><span>{{ season: "Saison", club: "Club", team: "Équipe", competition: "Compétition", role: "Rôle / poste" }[field]}</span><input value={entry[field]} onChange={(event) => update("declaredCareer", career.map((item) => item.id === entry.id ? { ...item, [field]: event.target.value } : item))} /></label>)}</div>
              <label><span>Résumé</span><textarea value={entry.summary} onChange={(event) => update("declaredCareer", career.map((item) => item.id === entry.id ? { ...item, summary: event.target.value } : item))} /></label>
            </div>
          </details>
        ))}
        <button className={styles.add} type="button" onClick={() => { const entry = newCareer(); update("declaredCareer", [...career, entry]); openNewItem(entry.id, "career"); }}><Plus aria-hidden />Ajouter une saison de carrière</button>
      </AccordionSection>

      <AccordionSection title="Statistiques par saison" summary={sectionSummary.statistics} open={openSections.has("statistics")} onToggle={() => toggleSection("statistics")}>
        <p className={styles.provenanceNote}>
          Données déclarées par l’agence. Les statistiques officielles restent séparées.
        </p>
        <div className={styles.careerSeasonList}>
          {career.map((entry) => {
            const matching = findMatchingDeclaredSeason(seasons, entry);
            const filledMetrics = matching
              ? new Set(matching.metrics
                .filter((metric) => metric.label.trim() && metric.value.trim())
                .map((metric) => normalizeDeclaredSeasonMetric(
                  metric,
                  matching.metrics,
                  data.sport,
                ).key)).size
              : 0;
            return (
              <article key={entry.id}>
                <div>
                  <strong>{entry.season || "Saison à préciser"}</strong>
                  <span>{[entry.club, entry.team, entry.competition].filter(Boolean).join(" · ") || "Parcours à compléter"}</span>
                  <small>{filledMetrics} indicateur{filledMetrics === 1 ? "" : "s"} renseigné{filledMetrics === 1 ? "" : "s"}</small>
                </div>
                <div className={styles.seasonActions}>
                  <button type="button" onClick={() => openNewItem(entry.id, "career")}>
                    <Edit3 aria-hidden />Modifier
                  </button>
                  <button type="button" onClick={() => completeCareerSeason(entry)}>
                    <Plus aria-hidden />Compléter
                  </button>
                  <button type="button" onClick={() => {
                    setDuplicateCareerId(entry.id);
                    setDuplicateTargetSeason(nextSeason(entry.season));
                  }}>
                    <Copy aria-hidden />Dupliquer
                  </button>
                </div>
                {duplicateCareerId === entry.id ? (
                  <div className={styles.duplicateTarget}>
                    <label>
                      <span>Saison cible</span>
                      <input
                        autoFocus
                        value={duplicateTargetSeason}
                        onChange={(event) => setDuplicateTargetSeason(event.target.value)}
                        placeholder="2026–2027"
                      />
                    </label>
                    <button type="button" onClick={() => confirmDuplication(entry)}>
                      Confirmer la duplication
                    </button>
                    <button type="button" onClick={() => setDuplicateCareerId(null)}>
                      Annuler
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
          {career.length === 0 ? (
            <p className={styles.notice}>Ajoutez d’abord une saison dans la carrière pour bénéficier du préremplissage.</p>
          ) : null}
        </div>
        {seasons.map((season, index) => (
          <details className={styles.repeatable} open={openItems.has(season.id)} key={season.id}>
            <summary onClick={(event) => { event.preventDefault(); toggleItem(season.id); }}><span><strong>{season.season || `Saison ${index + 1}`}</strong><small>{season.metrics.length} indicateur{season.metrics.length === 1 ? "" : "s"} · {season.club || "Club à compléter"} · données déclarées</small></span><ChevronDown aria-hidden /></summary>
            <div className={styles.repeatableBody}>
              <div className={styles.cardActions}><button type="button" aria-label={`Supprimer la saison statistique ${index + 1}`} onClick={() => update("declaredSeasons", seasons.filter((item) => item.id !== season.id))}><Trash2 aria-hidden /></button></div>
              <div className={styles.grid}>{(["season", "club", "team", "competition", "source"] as const).map((field) => <label key={field}><span>{{ season: "Saison", club: "Club", team: "Équipe", competition: "Compétition", source: "Provenance" }[field]}</span><input value={season[field]} onChange={(event) => updateSeasonField(season.id, field, event.target.value)} /></label>)}</div>
              {metricPresets.length ? <div className={styles.presets}><span>Indicateurs rapides</span>{metricPresets.filter((label) => {
                const candidate: AthletePassportDeclaredMetric = { id: "", label, value: "" };
                return !season.metrics.some((metric) => (
                  normalizeDeclaredSeasonMetric(metric, season.metrics, data.sport).key
                  === normalizeDeclaredSeasonMetric(candidate, [...season.metrics, candidate], data.sport).key
                ));
              }).map((label) => <button type="button" key={label} onClick={() => addMetricPreset(season.id, label)}>{label}</button>)}</div> : null}
              <div className={styles.metrics} data-metric-list>{season.metrics.map((metric) => <div key={metric.id}><input aria-label="Indicateur" value={metric.label} onChange={(event) => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, metrics: item.metrics.map((value) => value.id === metric.id ? { ...value, label: event.target.value } : value) } : item))} /><input data-metric-value aria-label={`Valeur pour ${metric.label || "l’indicateur"}`} value={metric.value} onKeyDown={focusNextMetric} onChange={(event) => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, metrics: item.metrics.map((value) => value.id === metric.id ? { ...value, value: event.target.value } : value) } : item))} placeholder="Valeur puis Entrée" /><button type="button" aria-label="Supprimer l’indicateur" onClick={() => update("declaredSeasons", seasons.map((item) => item.id === season.id ? { ...item, metrics: item.metrics.filter((value) => value.id !== metric.id) } : item))}><Trash2 aria-hidden /></button></div>)}</div>
              <button className={styles.add} type="button" onClick={() => addMetricPreset(season.id, "") }><Plus aria-hidden />Indicateur personnalisé</button>
            </div>
          </details>
        ))}
      </AccordionSection>

      <AccordionSection title="Palmarès déclaré" summary={sectionSummary.honours} open={openSections.has("honours")} onToggle={() => toggleSection("honours")}>
        <p className={styles.draftWarning}>Les distinctions au statut « Brouillon » restent privées et ne sont pas visibles dans le Player Passport.</p>
        {data.honours.map((honour, index) => (
          <details className={styles.repeatable} open={openItems.has(honour.id)} key={honour.id}>
            <summary onClick={(event) => { event.preventDefault(); toggleItem(honour.id); }}><span><strong>{honour.fact || `Distinction ${index + 1}`}</strong><small>{honour.period || "Période à compléter"} · {honour.status === "draft" ? "Brouillon privé" : "Visible"}</small></span><ChevronDown aria-hidden /></summary>
            <div className={styles.repeatableBody}>
              <div className={styles.cardActions}><button type="button" onClick={() => { const copy = newHonour(honour); update("honours", [...data.honours, copy]); openNewItem(copy.id, "honours"); }}><Copy aria-hidden />Dupliquer</button><button type="button" onClick={() => update("honours", data.honours.filter((item) => item.id !== honour.id))}><Trash2 aria-hidden /></button></div>
              <div className={styles.grid}>
                <label><span>Type</span><select value={honour.kind} onChange={(event) => update("honours", data.honours.map((item) => item.id === honour.id ? { ...item, kind: event.target.value as AthletePassportHonour["kind"], selectionParticipation: null, confirmedSelectionCount: null } : item))}><option value="team_title">Titre collectif</option><option value="individual_distinction">Distinction individuelle</option><option value="selection">Sélection</option></select></label>
                <label><span>Statut</span><select value={honour.status} onChange={(event) => update("honours", data.honours.map((item) => item.id === honour.id ? { ...item, status: event.target.value as AthletePassportHonour["status"] } : item))}><option value="draft">Brouillon privé</option><option value="validated">Validé par l’agence</option></select></label>
                {(["period", "teamSelection", "category", "competition", "fact", "source"] as const).map((field) => <label key={field}><span>{{ period: "Saison / année", teamSelection: "Équipe / sélection", category: "Catégorie", competition: "Compétition", fact: "Résultat", source: "Source" }[field]}</span><input value={honour[field]} onChange={(event) => update("honours", data.honours.map((item) => item.id === honour.id ? { ...item, [field]: event.target.value } : item))} /></label>)}
              </div>
            </div>
          </details>
        ))}
        <button className={styles.add} type="button" onClick={() => { const honour = newHonour(); update("honours", [...data.honours, honour]); openNewItem(honour.id, "honours"); }}><Plus aria-hidden />Ajouter une distinction</button>
      </AccordionSection>

      <AccordionSection title="Photos, vidéos et highlights" summary={sectionSummary.media} open={openSections.has("media")} onToggle={() => toggleSection("media")}>
        {canManageMedia ? <>
          <div className={styles.gallery}>{data.gallery.map((image, index) => <figure
            key={image.visualId}
            draggable
            className={draggedGalleryIndex === index ? styles.dragging : undefined}
            onDragStart={() => setDraggedGalleryIndex(index)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => dropGallery(event, index)}
            onDragEnd={() => setDraggedGalleryIndex(null)}
          ><Image unoptimized width={640} height={800} src={image.url} alt="" /><figcaption><input aria-label={`Légende de la photo ${index + 1}`} value={image.caption} onChange={(event) => update("gallery", data.gallery.map((item) => item.visualId === image.visualId ? { ...item, caption: event.target.value } : item))} placeholder="Légende" /><input aria-label={`Crédit de la photo ${index + 1}`} value={image.credit} onChange={(event) => update("gallery", data.gallery.map((item) => item.visualId === image.visualId ? { ...item, credit: event.target.value } : item))} placeholder="Crédit" /><div><button type="button" disabled={index === 0} onClick={() => moveGallery(index, -1)} aria-label="Déplacer avant"><ChevronUp aria-hidden /></button><button type="button" disabled={index === data.gallery.length - 1} onClick={() => moveGallery(index, 1)} aria-label="Déplacer après"><ChevronDown aria-hidden /></button><button type="button" onClick={() => update("gallery", data.gallery.filter((item) => item.visualId !== image.visualId))}><Trash2 aria-hidden />Retirer</button></div></figcaption></figure>)}</div>
          {data.gallery.length < 6 ? <label className={styles.upload}><ImagePlus aria-hidden /><span>{uploading === "gallery" ? "Import…" : "Ajouter une photo"}</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading !== null} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file, "gallery"); event.target.value = ""; }} /></label> : null}
          {mediaLinks.map((media, index) => {
            const thumbnail = media.thumbnailUrl || youtubeThumbnail(media.url);
            return <details className={styles.repeatable} open={openItems.has(media.id)} key={media.id}><summary onClick={(event) => { event.preventDefault(); toggleItem(media.id); }}><span><strong>{media.label || `Vidéo ${index + 1}`}</strong><small>{media.kind === "highlight" ? "Highlight" : media.kind === "full_match" ? "Match complet" : "Autre vidéo"}{media.isPrimary ? " · Principale" : ""}</small></span>{thumbnail ? <Image unoptimized width={160} height={90} className={styles.mediaThumb} src={thumbnail} alt="" /> : <ChevronDown aria-hidden />}</summary><div className={styles.repeatableBody}>
              <div className={styles.cardActions}><button type="button" onClick={() => update("mediaLinks", mediaLinks.map((item) => ({ ...item, isPrimary: item.id === media.id })))}>{media.isPrimary ? "Vidéo principale" : "Définir comme principale"}</button><button type="button" onClick={() => update("mediaLinks", mediaLinks.filter((item) => item.id !== media.id))}><Trash2 aria-hidden /></button></div>
              <div className={styles.grid}><label><span>Type</span><select value={media.kind} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, kind: event.target.value as AthletePassportMediaLink["kind"] } : item))}><option value="highlight">Highlight</option><option value="full_match">Match complet</option><option value="other_video">Autre vidéo</option></select></label><label><span>Titre</span><input value={media.label} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, label: event.target.value } : item))} /></label><label><span>URL HTTPS</span><input type="url" value={media.url} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, url: event.target.value, thumbnailUrl: item.thumbnailUrl || youtubeThumbnail(event.target.value) } : item))} /></label><label><span>Date</span><input type="date" value={media.eventDate ?? ""} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, eventDate: event.target.value || null } : item))} /></label><label><span>Adversaire</span><input value={media.opponent ?? ""} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, opponent: event.target.value } : item))} /></label><label><span>Compétition</span><input value={media.competition ?? ""} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, competition: event.target.value } : item))} /></label></div>
              <label><span>Description</span><textarea value={media.description ?? ""} onChange={(event) => update("mediaLinks", mediaLinks.map((item) => item.id === media.id ? { ...item, description: event.target.value } : item))} /></label>
            </div></details>;
          })}
          <button className={styles.add} type="button" onClick={() => { const media = newMedia(); update("mediaLinks", [...mediaLinks, media]); openNewItem(media.id, "media"); }}><Plus aria-hidden />Ajouter une vidéo</button>
        </> : <p className={styles.notice}>Le droit Médias est requis. Le stockage sécurisé et les permissions serveur restent inchangés.</p>}
      </AccordionSection>

      {status ? <p className={styles.status} role="status">{status}</p> : null}
      <footer className={styles.footer}>
        <span>{dirty ? "Modifications conservées dans un brouillon privé local." : "Toutes les modifications sont enregistrées."}</span>
        <div><button type="button" onClick={onPreview}><Eye aria-hidden />Prévisualiser</button><button type="button" onClick={() => void save()} disabled={saving}><Save aria-hidden />{saving ? "Enregistrement…" : "Enregistrer la version"}</button></div>
      </footer>
    </div>
  );
}
