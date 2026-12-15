"use client";

import { useEffect, useState } from "react";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportBadmintonPreview } from "@/components/crm/AthletePassportBadmintonPreview";
import { AthletePassportBadmintonImport } from "@/components/crm/AthletePassportBadmintonImport";
import { AthletePassportFootballPreview } from "@/components/crm/AthletePassportFootballPreview";
import { AthletePassportFootballImport } from "@/components/crm/AthletePassportFootballImport";
import { AthletePassportHonoursEditor } from "@/components/crm/AthletePassportHonoursEditor";
import { AthletePassportGalleryEditor } from "@/components/crm/AthletePassportGalleryEditor";
import { AthletePassportSportingProjectEditor } from "@/components/crm/AthletePassportSportingProjectEditor";
import { AthletePassportBasketballHistoricalImport } from "@/components/crm/AthletePassportBasketballHistoricalImport";
import { AthletePassportAutomaticRefreshCard } from "@/components/crm/AthletePassportAutomaticRefreshCard";
import type {
  AthletePassportBasketballStats,
  AthletePassportBadmintonData,
  AthletePassportBadmintonTournament,
  AthletePassportCrmProjectReference,
  AthletePassportData,
  AthletePassportExistingDistinction,
  AthletePassportFootballData,
  AthletePassportPrivateDto,
  AthletePassportVisualOption,
} from "@/types/athlete-passport";

type PassportPayload = {
  ok?: boolean;
  passport?: AthletePassportPrivateDto | null;
  prefill?: AthletePassportData;
  basketballStats?: AthletePassportBasketballStats[];
  badmintonTournaments?: AthletePassportBadmintonTournament[];
  badmintonData?: AthletePassportBadmintonData;
  footballData?: AthletePassportFootballData | null;
  existingDistinctions?: AthletePassportExistingDistinction[];
  existingPalmares?: string;
  availableVisuals?: AthletePassportVisualOption[];
  projectReference?: AthletePassportCrmProjectReference;
  error?: string;
  code?: string;
};

const emptyData: AthletePassportData = {
  athleteName: "",
  sport: "",
  clubTeam: "",
  positionDiscipline: "",
  shortPresentation: "",
  portraitUrl: null,
  honours: [],
  gallery: [],
  sportingProject: {
    availability: "",
    soughtProjects: "",
    education: "",
    diploma: "",
    languages: "",
    source: "",
    confirmedAt: null,
  },
  wingspanCm: null,
  standingReachCm: null,
};

const emptyProjectReference: AthletePassportCrmProjectReference = {
  objective: "",
  longTerm: "",
  desiredAreas: "",
  heightWeight: "",
  birthDate: "",
};

const emptyFootballData: AthletePassportFootballData = {
  source: null,
  profile: null,
  availability: null,
  career: [],
  seasons: [],
  matches: [],
  documentedHonours: [],
  highlights: [],
  version: null,
};

const fieldStyle = {
  display: "grid",
  gap: "0.35rem",
  color: "#374151",
  fontSize: "0.82rem",
  fontWeight: 700,
} as const;

const inputStyle = {
  width: "100%",
  border: "1px solid #d1d5db",
  borderRadius: "10px",
  padding: "0.65rem 0.75rem",
  background: "#fff",
  color: "#111827",
  font: "inherit",
} as const;

export function AthletePassportAdminCard({ athleteId }: { athleteId: string }) {
  const [passport, setPassport] = useState<AthletePassportPrivateDto | null>(null);
  const [data, setData] = useState<AthletePassportData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [basketballStats, setBasketballStats] = useState<AthletePassportBasketballStats[]>([]);
  const [badmintonTournaments, setBadmintonTournaments] = useState<
    AthletePassportBadmintonTournament[]
  >([]);
  const [badmintonData, setBadmintonData] = useState<AthletePassportBadmintonData>({
    rankings: [],
    interclubs: [],
    documentedHonours: [],
  });
  const [footballData, setFootballData] = useState<AthletePassportFootballData>(
    emptyFootballData,
  );
  const [existingDistinctions, setExistingDistinctions] = useState<
    AthletePassportExistingDistinction[]
  >([]);
  const [existingPalmares, setExistingPalmares] = useState("");
  const [availableVisuals, setAvailableVisuals] = useState<AthletePassportVisualOption[]>([]);
  const [projectReference, setProjectReference] = useState(emptyProjectReference);
  const [previewOpen, setPreviewOpen] = useState(false);

  const endpoint = `/api/admin/athletes/${encodeURIComponent(athleteId)}/passport`;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(endpoint, { credentials: "include", cache: "no-store" });
        const payload = await response.json() as PassportPayload;
        if (!response.ok) throw new Error(payload.error || "Impossible de charger le Player Passport.");
        if (!active) return;
        const loadedPassport = payload.passport ?? null;
        setPassport(loadedPassport);
        setData(loadedPassport?.data ?? payload.prefill ?? emptyData);
        setBasketballStats(payload.basketballStats ?? []);
        setBadmintonTournaments(payload.badmintonTournaments ?? []);
        setBadmintonData(payload.badmintonData ?? {
          rankings: [],
          interclubs: [],
          documentedHonours: [],
        });
        setFootballData(payload.footballData ?? emptyFootballData);
        setExistingDistinctions(payload.existingDistinctions ?? []);
        setExistingPalmares(payload.existingPalmares ?? "");
        setAvailableVisuals(payload.availableVisuals ?? []);
        setProjectReference(payload.projectReference ?? emptyProjectReference);
        setPreviewOpen(false);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger le Player Passport.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [endpoint]);

  const update = (field: keyof AthletePassportData, value: string) => {
    setSaved(false);
    setData((current) => ({ ...current, [field]: value }));
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: passport?.version ?? null,
          data,
        }),
      });
      const payload = await response.json() as PassportPayload;
      if (!response.ok || !payload.passport) {
        throw new Error(payload.error || "Impossible de sauvegarder le Player Passport.");
      }
      setPassport(payload.passport);
      setData(payload.passport.data);
      setBasketballStats(payload.basketballStats ?? []);
      setBadmintonTournaments(payload.badmintonTournaments ?? []);
      setBadmintonData(payload.badmintonData ?? {
        rankings: [],
        interclubs: [],
        documentedHonours: [],
      });
      setFootballData(payload.footballData ?? emptyFootballData);
      setPreviewOpen(false);
      setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Impossible de sauvegarder le Player Passport.");
    } finally {
      setSaving(false);
    }
  };

  const reloadBasketballStats = async () => {
    const response = await fetch(endpoint, { credentials: "include", cache: "no-store" });
    const payload = await response.json() as PassportPayload;
    if (!response.ok) throw new Error(payload.error || "Impossible de recharger la carrière.");
    setBasketballStats(payload.basketballStats ?? []);
  };

  const reloadBadmintonData = async () => {
    const response = await fetch(endpoint, { credentials: "include", cache: "no-store" });
    const payload = await response.json() as PassportPayload;
    if (!response.ok) throw new Error(payload.error || "Impossible de recharger les données badminton.");
    setBadmintonTournaments(payload.badmintonTournaments ?? []);
    setBadmintonData(payload.badmintonData ?? {
      rankings: [],
      interclubs: [],
      documentedHonours: [],
    });
  };

  const reloadFootballData = async () => {
    const response = await fetch(endpoint, { credentials: "include", cache: "no-store" });
    const payload = await response.json() as PassportPayload;
    if (!response.ok) throw new Error(payload.error || "Impossible de recharger les données football.");
    setFootballData(payload.footballData ?? emptyFootballData);
  };

  const isBasketball = /\bbasket(?:ball)?\b/i.test(data.sport);
  const isBadminton = /\bbadminton\b/i.test(data.sport);
  const normalizedSport = data.sport.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const isFootball = /\bfootball\b/.test(normalizedSport)
    && !/\b(?:americain|us|futsal)\b/.test(normalizedSport);

  return (
    <article className="crm-person-card-shell">
      <header style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", alignItems: "center" }}>
        <div>
          <h2>Player Passport</h2>
          <p style={{ margin: "0.25rem 0 0", color: "#6b7280", fontSize: "0.82rem" }}>
            Brouillon privé réservé au membre et à KLIQUE.
          </p>
        </div>
        <span style={{ borderRadius: "999px", background: "#f3f4f6", color: "#374151", padding: "0.3rem 0.65rem", fontSize: "0.75rem", fontWeight: 800 }}>
          Privé
        </span>
      </header>

      {loading ? <p style={{ color: "#6b7280" }}>Chargement du Player Passport…</p> : null}
      {!loading && error ? <p role="alert" style={{ color: "#b91c1c" }}>{error}</p> : null}

      {!loading && !error ? (
        <div style={{ display: "grid", gap: "0.85rem" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "0.75rem" }}>
            <label style={fieldStyle}>
              <span>Identité sportive</span>
              <input
                value={data.athleteName}
                onChange={(event) => update("athleteName", event.target.value)}
                maxLength={160}
                style={inputStyle}
              />
            </label>
            <label style={fieldStyle}>
              <span>Sport</span>
              <input
                value={data.sport}
                onChange={(event) => update("sport", event.target.value)}
                maxLength={160}
                style={inputStyle}
              />
            </label>
            <label style={fieldStyle}>
              <span>Club / équipe</span>
              <input
                value={data.clubTeam}
                onChange={(event) => update("clubTeam", event.target.value)}
                maxLength={200}
                style={inputStyle}
              />
            </label>
            <label style={fieldStyle}>
              <span>Poste ou discipline</span>
              <input
                value={data.positionDiscipline}
                onChange={(event) => update("positionDiscipline", event.target.value)}
                maxLength={200}
                style={inputStyle}
              />
            </label>
          </div>

          <label style={fieldStyle}>
            <span>Présentation courte</span>
            <textarea
              value={data.shortPresentation}
              onChange={(event) => update("shortPresentation", event.target.value)}
              maxLength={1200}
              rows={5}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </label>

          <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
            {data.portraitUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={data.portraitUrl} alt="" style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover" }} />
            ) : null}
            <span style={{ color: "#6b7280", fontSize: "0.8rem" }}>
              {data.portraitUrl ? "Portrait CRM référencé automatiquement." : "Aucun portrait CRM disponible."}
            </span>
          </div>

          {isBasketball || isBadminton || isFootball ? (
            <>
              <AthletePassportSportingProjectEditor
                project={data.sportingProject}
                wingspanCm={data.wingspanCm}
                standingReachCm={data.standingReachCm}
                crmReference={projectReference}
                onProjectChange={(sportingProject) => {
                  setSaved(false);
                  setData((current) => ({ ...current, sportingProject }));
                }}
                onMeasurementsChange={(measurements) => {
                  setSaved(false);
                  setData((current) => ({ ...current, ...measurements }));
                }}
                showBasketballMeasurements={isBasketball}
              />
              {passport && isBasketball ? (
                <AthletePassportBasketballHistoricalImport
                  athleteId={athleteId}
                  onImported={reloadBasketballStats}
                />
              ) : null}
              {passport && isBadminton ? (
                <AthletePassportBadmintonImport
                  athleteId={athleteId}
                  onImported={reloadBadmintonData}
                />
              ) : null}
              {passport && isFootball ? (
                <AthletePassportFootballImport
                  athleteId={athleteId}
                  onImported={reloadFootballData}
                />
              ) : null}
              {passport && (isBasketball || isBadminton) ? (
                <AthletePassportAutomaticRefreshCard athleteId={athleteId} />
              ) : null}
              <AthletePassportHonoursEditor
                honours={data.honours}
                existingDistinctions={existingDistinctions}
                existingPalmares={existingPalmares}
                onChange={(honours) => {
                  setSaved(false);
                  setData((current) => ({ ...current, honours }));
                }}
              />
              <AthletePassportGalleryEditor
                gallery={data.gallery}
                availableVisuals={availableVisuals}
                onChange={(gallery) => {
                  setSaved(false);
                  setData((current) => ({ ...current, gallery }));
                }}
              />
            </>
          ) : null}

          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              style={{
                border: "none",
                borderRadius: "999px",
                padding: "0.65rem 1rem",
                background: "#111827",
                color: "#fff",
                fontWeight: 800,
                cursor: saving ? "not-allowed" : "pointer",
                opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? "Sauvegarde…" : passport ? "Sauvegarder les modifications" : "Créer le brouillon privé"}
            </button>
            {saved ? <span role="status" style={{ color: "#166534", fontWeight: 700 }}>Player Passport sauvegardé.</span> : null}
            {passport ? <span style={{ color: "#6b7280", fontSize: "0.78rem" }}>Version {passport.version}</span> : null}
            {(passport && isBasketball) || isBadminton || isFootball ? (
              <button
                type="button"
                onClick={() => setPreviewOpen((current) => !current)}
                aria-expanded={previewOpen}
                style={{
                  border: "1px solid #111827",
                  borderRadius: "999px",
                  padding: "0.65rem 1rem",
                  background: previewOpen ? "#f2d13d" : "#fff",
                  color: "#111827",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {previewOpen
                  ? "Fermer l’aperçu"
                  : passport
                    ? "Aperçu du Passport"
                    : "Prévisualiser le brouillon"}
              </button>
            ) : null}
          </div>

          {passport && previewOpen && isBasketball ? (
            <AthletePassportBasketballPreview
              data={passport.data}
              statistics={basketballStats}
              crmReference={projectReference}
              onClose={() => setPreviewOpen(false)}
            />
          ) : null}
          {previewOpen && isBadminton ? (
            <AthletePassportBadmintonPreview
              data={data}
              tournaments={badmintonTournaments}
              badmintonData={badmintonData}
              crmReference={projectReference}
              onClose={() => setPreviewOpen(false)}
            />
          ) : null}
          {previewOpen && isFootball ? (
            <AthletePassportFootballPreview
              data={data}
              footballData={footballData}
              crmReference={projectReference}
              onClose={() => setPreviewOpen(false)}
            />
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
