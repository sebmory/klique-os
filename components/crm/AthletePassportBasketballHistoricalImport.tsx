"use client";

import { useEffect, useState } from "react";
import type {
  AthletePassportBasketballHistoricalPreview,
  AthletePassportBasketballOfficialBinding,
} from "@/types/athlete-passport";

type Payload = {
  binding?: AthletePassportBasketballOfficialBinding | null;
  preview?: AthletePassportBasketballHistoricalPreview;
  saved?: boolean;
  error?: string;
};

const formatMetric = (value: number | null): string =>
  value === null
    ? "Non publié"
    : new Intl.NumberFormat("fr-CH", { maximumFractionDigits: 1 }).format(value);

const coverageLabel = (
  summary: AthletePassportBasketballHistoricalPreview["summaries"][number],
): string => summary.sourceCoverage === "verified"
  ? "Recoupée"
  : summary.sourceCoverage === "partial"
    ? summary.sourceScopeGameCount === null || summary.sourceScopeGameCount === undefined
      ? "Partielle"
      : `Partielle (index ${summary.sourceScopeGameCount} / détail ${summary.officialGameCount})`
    : "Non recoupée";

export function AthletePassportBasketballHistoricalImport({
  athleteId,
  onImported,
}: {
  athleteId: string;
  onImported: () => Promise<void>;
}) {
  const endpoint = `/api/admin/athletes/${encodeURIComponent(athleteId)}/passport/historical-import`;
  const [personId, setPersonId] = useState("");
  const [binding, setBinding] = useState<AthletePassportBasketballOfficialBinding | null>(null);
  const [preview, setPreview] = useState<AthletePassportBasketballHistoricalPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const response = await fetch(endpoint, { credentials: "include", cache: "no-store" });
      const payload = await response.json() as Payload;
      if (!active) return;
      if (!response.ok) {
        setError(payload.error || "Aucun rattachement officiel confirmé n’est disponible.");
        return;
      }
      const loaded = payload.binding ?? null;
      setBinding(loaded);
      if (loaded) setPersonId(loaded.officialPersonId);
    };
    void load();
    return () => {
      active = false;
    };
  }, [endpoint]);

  const run = async (action: "preview" | "save") => {
    setLoading(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          officialPersonId: personId,
          confirmedOfficialPersonId: action === "save" ? preview?.officialPersonId : undefined,
          confirmedOfficialName: action === "save" ? preview?.officialName : undefined,
        }),
      });
      const payload = await response.json() as Payload;
      if (!response.ok || !payload.preview) {
        throw new Error(payload.error || "Impossible de relire l’historique officiel.");
      }
      setPreview(payload.preview);
      if (action === "save") {
        setBinding({
          officialPersonId: payload.preview.officialPersonId,
          officialName: payload.preview.officialName,
          confirmedAt: payload.preview.collectedAt,
        });
        await onImported();
        setSaved(true);
      }
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : "Impossible de relire l’historique officiel.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section style={{ border: "1px solid #e5e7eb", borderRadius: 14, padding: "1rem", display: "grid", gap: "0.75rem" }}>
      <div>
        <h3 style={{ margin: 0, fontSize: "1rem" }}>Historique Swiss Basketball</h3>
        <p style={{ margin: "0.3rem 0 0", color: "#6b7280", fontSize: "0.8rem" }}>
          Prévisualisation privée des bilans officiels non amicaux depuis 2021–2022,
          indépendante de Sports Watch.
        </p>
      </div>
      {binding ? (
        <p style={{ margin: 0, color: "#166534", fontSize: "0.8rem", fontWeight: 700 }}>
          Rattachement confirmé : {binding.officialName} · personne {binding.officialPersonId}
        </p>
      ) : null}
      <div style={{ display: "flex", gap: "0.6rem", alignItems: "end", flexWrap: "wrap" }}>
        <label style={{ display: "grid", gap: "0.3rem", fontSize: "0.8rem", fontWeight: 700 }}>
          Identifiant personne officiel
          <input
            value={personId}
            onChange={(event) => {
              setPersonId(event.target.value);
              setPreview(null);
              setSaved(false);
            }}
            inputMode="numeric"
            readOnly={binding !== null}
            style={{ border: "1px solid #d1d5db", borderRadius: 10, padding: "0.6rem 0.7rem" }}
          />
        </label>
        <button type="button" onClick={() => void run("preview")} disabled={loading || !personId.trim()}>
          {loading ? "Lecture…" : "Prévisualiser"}
        </button>
      </div>
      {error ? <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p> : null}
      {preview ? (
        <div style={{ display: "grid", gap: "0.65rem" }}>
          <p style={{ margin: 0, fontWeight: 800 }}>
            {preview.officialName} · personne {preview.officialPersonId}
            {preview.birthYear ? ` · née en ${preview.birthYear}` : ""}
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.78rem" }}>
              <thead>
                <tr>
                  <th align="left">Saison</th>
                  <th align="left">Équipe / compétition</th>
                  <th align="right">Bilan officiel</th>
                  <th align="right">Calendrier trouvé</th>
                  <th align="right">Feuilles nominatives</th>
                  <th align="left">Couverture</th>
                  <th align="right">Pts/match</th>
                </tr>
              </thead>
              <tbody>
                {preview.summaries.map((summary) => (
                  <tr key={`${summary.seasonId}-${summary.leagueId}-${summary.teamId}`}>
                    <td>{summary.season}</td>
                    <td>{summary.team} · {summary.competition}</td>
                    <td align="right">{summary.officialGameCount}</td>
                    <td align="right">{summary.scheduledGameCount ?? "—"}</td>
                    <td align="right">{summary.namedSheetCount}</td>
                    <td>{coverageLabel(summary)}</td>
                    <td align="right">{formatMetric(summary.metrics.points.average)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ margin: 0, fontSize: "0.8rem", color: "#374151" }}>
            L’enregistrement est autorisé uniquement par le rattachement officiel déjà confirmé
            pour cet athlète et ce workspace.
          </p>
          <div>
            <button
              type="button"
              onClick={() => void run("save")}
              disabled={loading}
            >
              {loading ? "Enregistrement…" : "Enregistrer explicitement"}
            </button>
            {saved ? (
              <span role="status" style={{ marginLeft: "0.6rem", color: "#166534", fontWeight: 700 }}>
                Historique enregistré sans doublon.
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
