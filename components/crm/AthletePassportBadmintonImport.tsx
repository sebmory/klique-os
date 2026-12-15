"use client";

import { useMemo, useState } from "react";
import type {
  AthletePassportBadmintonImportPayload,
  AthletePassportBadmintonImportPreview,
} from "@/types/athlete-passport";

type ImportResponse = {
  ok?: boolean;
  preview?: AthletePassportBadmintonImportPreview;
  saved?: boolean;
  result?: {
    duplicateImport: boolean;
    createdCount: number;
    correctedCount: number;
    unchangedCount: number;
  };
  error?: string;
};

const examplePayload: AthletePassportBadmintonImportPayload = {
  source: {
    sourceKind: "manual",
    sourceName: "Relevé officiel vérifié par un Admin",
    sourceUrl: "https://example.test/preuve-officielle",
    observedAt: "2026-12-15T12:00:00.000Z",
    coverage: "partial",
    coverageNote: "Exemple local à remplacer par la provenance réelle.",
  },
  rankings: [{
    family: "national",
    discipline: "simple",
    publicationId: "51-2026",
    week: 51,
    year: 2026,
    rank: 154,
    points: 2502.44,
    level: "B",
    resultCount: 29,
  }],
  interclubs: [],
  documentedHonours: [],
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

export function AthletePassportBadmintonImport({
  athleteId,
  onImported,
}: {
  athleteId: string;
  onImported: () => Promise<void>;
}) {
  const [rawPayload, setRawPayload] = useState("");
  const [preview, setPreview] = useState<AthletePassportBadmintonImportPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "confirm" | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResponse["result"] | null>(null);
  const endpoint = useMemo(
    () => `/api/admin/athletes/${encodeURIComponent(athleteId)}/passport/badminton-import`,
    [athleteId],
  );

  const readPayload = (): unknown => {
    try {
      return JSON.parse(rawPayload) as unknown;
    } catch {
      throw new Error("Le lot JSON n’est pas valide.");
    }
  };

  const submit = async (action: "preview" | "confirm") => {
    setBusy(action);
    setError("");
    setResult(null);
    try {
      const payload = readPayload();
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
        throw new Error(body.error || "Impossible de traiter le lot badminton.");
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
          : "Impossible de traiter le lot badminton.",
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      style={{
        display: "grid",
        gap: "0.75rem",
        padding: "1rem",
        border: "1px solid #d1d5db",
        borderRadius: "16px",
        background: "#f9fafb",
      }}
    >
      <header>
        <p style={{ margin: 0, color: "#6b7280", fontSize: "0.72rem", fontWeight: 850, textTransform: "uppercase" }}>
          Import manuel · sans collecte réseau
        </p>
        <h3 style={{ margin: "0.25rem 0 0" }}>Données badminton structurées</h3>
        <p style={{ margin: "0.35rem 0 0", color: "#4b5563", fontSize: "0.82rem", lineHeight: 1.45 }}>
          Prévisualisez le lot JSON, contrôlez sa provenance et confirmez explicitement.
          Les doublons identiques sont ignorés et les corrections sont versionnées.
        </p>
      </header>
      <textarea
        aria-label="Lot JSON badminton"
        value={rawPayload}
        onChange={(event) => {
          setRawPayload(event.target.value);
          setPreview(null);
          setResult(null);
        }}
        rows={12}
        spellCheck={false}
        placeholder={JSON.stringify(examplePayload, null, 2)}
        style={{
          width: "100%",
          boxSizing: "border-box",
          resize: "vertical",
          border: "1px solid #9ca3af",
          borderRadius: "10px",
          padding: "0.75rem",
          background: "#fff",
          color: "#111827",
          font: "0.75rem/1.45 ui-monospace, SFMono-Regular, Consolas, monospace",
        }}
      />
      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => setRawPayload(JSON.stringify(examplePayload, null, 2))}
          style={{ ...buttonStyle, background: "#fff", color: "#111827", border: "1px solid #111827" }}
        >
          Charger l’exemple local
        </button>
        <button
          type="button"
          disabled={!rawPayload.trim() || busy !== null}
          onClick={() => void submit("preview")}
          style={{ ...buttonStyle, opacity: !rawPayload.trim() || busy !== null ? 0.55 : 1 }}
        >
          {busy === "preview" ? "Prévisualisation…" : "Prévisualiser"}
        </button>
        {preview ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void submit("confirm")}
            style={{ ...buttonStyle, background: "#f2d13d", color: "#111827" }}
          >
            {busy === "confirm" ? "Confirmation…" : "Confirmer l’import"}
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" style={{ margin: 0, color: "#b91c1c", fontWeight: 750 }}>{error}</p> : null}
      {preview ? (
        <div style={{ display: "grid", gap: "0.45rem", padding: "0.75rem", borderRadius: "10px", background: "#fff" }}>
          <strong>Prévisualisation confirmable</strong>
          <span style={{ fontSize: "0.8rem", color: "#4b5563" }}>
            {preview.counts.rankings} classement(s) · {preview.counts.interclubSeasons} saison(s)
            interclubs · {preview.counts.interclubMatches} match(s) ·{" "}
            {preview.counts.documentedHonours} repère(s) de palmarès
          </span>
          <span style={{ fontSize: "0.76rem", color: "#6b7280" }}>
            Source : {preview.payload.source.sourceName} · Couverture{" "}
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
            ? "Ce lot avait déjà été confirmé."
            : `${result.createdCount} création(s), ${result.correctedCount} correction(s), ${result.unchangedCount} donnée(s) inchangée(s).`}
        </p>
      ) : null}
    </section>
  );
}
