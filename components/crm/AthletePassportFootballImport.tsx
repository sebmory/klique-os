"use client";

import { useMemo, useState } from "react";
import type {
  AthletePassportFootballImportPayload,
  AthletePassportFootballImportPreview,
} from "@/types/athlete-passport";

type ImportResponse = {
  preview?: AthletePassportFootballImportPreview;
  saved?: boolean;
  result?: { duplicateImport: boolean; version: number };
  error?: string;
};

const emptyTotals = {
  appearances: 18,
  starts: 14,
  minutes: 1320,
  goals: 6,
  assists: 5,
  yellowCards: 3,
  redCards: 0,
  goalsConceded: null,
  cleanSheets: null,
  saves: null,
  penaltiesSaved: null,
};

const examplePayload: AthletePassportFootballImportPayload = {
  source: {
    sourceKind: "manual",
    sourceName: "Relevé vérifié par un Admin",
    sourceUrl: "https://example.test/preuve-football",
    observedAt: "2026-12-16T12:00:00.000Z",
    evidenceLevel: "declared",
    coverage: "partial",
    coverageNote: "Exemple local à remplacer par la provenance réelle.",
  },
  profile: {
    birthDate: null,
    nationalities: [],
    heightCm: null,
    weightKg: null,
    shirtNumber: null,
    club: "",
    team: "",
    division: "",
    strongFoot: null,
    primaryPosition: null,
    secondaryPositions: [],
    sportingPresentation: "",
    qualities: [],
    project: "",
    languages: [],
    education: "",
    videoLinks: [],
  },
  availability: null,
  career: [],
  seasons: [{
    id: "saison-2025-2026-championnat",
    season: "2025–2026",
    club: "Club à renseigner",
    team: "Équipe à renseigner",
    division: "Division à renseigner",
    competition: "Championnat à renseigner",
    competitionKind: "league",
    totals: emptyTotals,
    totalsCoverage: "partial",
    minutesCoverage: "partial",
  }],
  matches: [],
  documentedHonours: [],
  highlights: [],
};

const buttonStyle = {
  border: "none",
  borderRadius: "999px",
  padding: "0.55rem 0.85rem",
  background: "#111827",
  color: "#fff",
  cursor: "pointer",
  fontWeight: 800,
} as const;

export function AthletePassportFootballImport({
  athleteId,
  onImported,
}: {
  athleteId: string;
  onImported: () => Promise<void>;
}) {
  const [rawPayload, setRawPayload] = useState("");
  const [preview, setPreview] = useState<AthletePassportFootballImportPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "confirm" | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResponse["result"] | null>(null);
  const endpoint = useMemo(
    () => `/api/admin/athletes/${encodeURIComponent(athleteId)}/passport/football-import`,
    [athleteId],
  );

  const submit = async (action: "preview" | "confirm") => {
    setBusy(action);
    setError("");
    setResult(null);
    try {
      let payload: unknown;
      try {
        payload = JSON.parse(rawPayload) as unknown;
      } catch {
        throw new Error("Le lot JSON n’est pas valide.");
      }
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          payload,
          ...(action === "confirm"
            ? { confirmedFingerprint: preview?.fingerprint ?? "" }
            : {}),
        }),
      });
      const body = await response.json() as ImportResponse;
      if (!response.ok || !body.preview) {
        throw new Error(body.error || "Impossible de traiter le lot football.");
      }
      setPreview(body.preview);
      if (body.saved) {
        setResult(body.result ?? null);
        await onImported();
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Impossible de traiter le lot football.",
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <section style={{ display: "grid", gap: "0.75rem", padding: "1rem", border: "1px solid #d1d5db", borderRadius: "16px", background: "#f9fafb" }}>
      <header>
        <p style={{ margin: 0, color: "#6b7280", fontSize: "0.72rem", fontWeight: 850, textTransform: "uppercase" }}>
          Import manuel · sans connecteur réseau
        </p>
        <h3 style={{ margin: "0.25rem 0 0" }}>Données football structurées</h3>
        <p style={{ margin: "0.35rem 0 0", color: "#4b5563", fontSize: "0.82rem", lineHeight: 1.45 }}>
          Les bilans saisonniers et les matchs restent séparés. Une présence dans un effectif
          ou sur une feuille ne devient jamais une participation.
        </p>
      </header>
      <textarea
        aria-label="Lot JSON football"
        value={rawPayload}
        onChange={(event) => {
          setRawPayload(event.target.value);
          setPreview(null);
          setResult(null);
        }}
        rows={14}
        spellCheck={false}
        placeholder={JSON.stringify(examplePayload, null, 2)}
        style={{ width: "100%", boxSizing: "border-box", resize: "vertical", border: "1px solid #9ca3af", borderRadius: "10px", padding: "0.75rem", background: "#fff", color: "#111827", font: "0.75rem/1.45 ui-monospace, SFMono-Regular, Consolas, monospace" }}
      />
      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
        <button type="button" onClick={() => setRawPayload(JSON.stringify(examplePayload, null, 2))} style={{ ...buttonStyle, background: "#fff", color: "#111827", border: "1px solid #111827" }}>
          Charger l’exemple local
        </button>
        <button type="button" disabled={!rawPayload.trim() || busy !== null} onClick={() => void submit("preview")} style={{ ...buttonStyle, opacity: !rawPayload.trim() || busy !== null ? 0.55 : 1 }}>
          {busy === "preview" ? "Prévisualisation…" : "Prévisualiser"}
        </button>
        {preview ? (
          <button type="button" disabled={busy !== null} onClick={() => void submit("confirm")} style={{ ...buttonStyle, background: "#f2d13d", color: "#111827" }}>
            {busy === "confirm" ? "Confirmation…" : "Confirmer l’import"}
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" style={{ margin: 0, color: "#b91c1c", fontWeight: 750 }}>{error}</p> : null}
      {preview ? (
        <div style={{ display: "grid", gap: "0.45rem", padding: "0.75rem", borderRadius: "10px", background: "#fff" }}>
          <strong>Prévisualisation confirmable</strong>
          <span style={{ fontSize: "0.8rem", color: "#4b5563" }}>
            {preview.counts.careerPeriods} période(s) · {preview.counts.seasons} saison(s)
            · {preview.counts.matches} match(s) · {preview.counts.documentedHonours} repère(s)
          </span>
          <span style={{ fontSize: "0.76rem", color: "#6b7280" }}>
            Source : {preview.payload.source.sourceName} · preuve{" "}
            {preview.payload.source.evidenceLevel} · couverture{" "}
            {preview.payload.source.coverage}
          </span>
          {preview.warnings.length > 0 ? (
            <ul style={{ margin: 0, paddingLeft: "1.1rem", color: "#92400e", fontSize: "0.76rem" }}>
              {preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
      {result ? (
        <p role="status" style={{ margin: 0, color: "#166534", fontWeight: 800 }}>
          {result.duplicateImport
            ? `Ce lot correspond déjà à la version ${result.version}.`
            : `Version ${result.version} enregistrée.`}
        </p>
      ) : null}
    </section>
  );
}
