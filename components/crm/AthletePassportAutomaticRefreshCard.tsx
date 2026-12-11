"use client";

import { useEffect, useState } from "react";
import type { AthletePassportRefreshState } from "@/types/athlete-passport";

type Payload = {
  states?: AthletePassportRefreshState[];
  error?: string;
};

const dateLabel = (value: string | null): string =>
  value
    ? new Intl.DateTimeFormat("fr-CH", { dateStyle: "medium", timeStyle: "short" })
        .format(new Date(value))
    : "Aucune actualisation réussie";

const coverageLabel = (value: AthletePassportRefreshState["coverage"]): string =>
  value === "complete"
    ? "complète"
    : value === "partial"
      ? "partielle"
      : "non vérifiée";

export function AthletePassportAutomaticRefreshCard({ athleteId }: { athleteId: string }) {
  const endpoint = `/api/admin/athletes/${encodeURIComponent(athleteId)}/passport/refresh`;
  const [states, setStates] = useState<AthletePassportRefreshState[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(endpoint, { credentials: "include", cache: "no-store" });
        const payload = await response.json() as Payload;
        if (!response.ok) {
          throw new Error(payload.error || "Impossible de lire l’état d’actualisation.");
        }
        if (active) setStates(payload.states ?? []);
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "État indisponible.");
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [endpoint]);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "La relance a échoué.");
      setStates(payload.states ?? []);
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "La relance a échoué.");
    } finally {
      setLoading(false);
    }
  };

  const state = states[0] ?? null;
  return (
    <section style={{ border: "1px solid #e5e7eb", borderRadius: 14, padding: "1rem", display: "grid", gap: "0.55rem" }}>
      <div>
        <h3 style={{ margin: 0, fontSize: "1rem" }}>Actualisation des résultats officiels</h3>
        <p style={{ margin: "0.3rem 0 0", color: "#6b7280", fontSize: "0.8rem" }}>
          Lecture quotidienne et relecture glissante des 30 derniers jours via Sports Watch.
        </p>
      </div>
      <p style={{ margin: 0, fontSize: "0.82rem" }}>
        <strong>Dernière réussite :</strong> {dateLabel(state?.lastSuccessfulAt ?? null)}
        {state?.lastSuccessfulAt ? ` · couverture ${coverageLabel(state.coverage)}` : ""}
      </p>
      {state?.lastSuccessfulAt ? (
        <p style={{ margin: 0, color: "#4b5563", fontSize: "0.78rem" }}>
          Dernier bilan : {state.createdCount} nouveauté(s), {state.correctedCount} correction(s).
        </p>
      ) : null}
      {state?.error ? (
        <p role="alert" style={{ margin: 0, color: "#b91c1c", fontSize: "0.8rem" }}>
          Dernier incident : {state.error}. Les données précédentes ont été conservées.
        </p>
      ) : null}
      {error ? <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{error}</p> : null}
      <div>
        <button type="button" onClick={() => void refresh()} disabled={loading}>
          {loading ? "Actualisation…" : "Relancer maintenant"}
        </button>
      </div>
    </section>
  );
}
