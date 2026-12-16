"use client";

import { useEffect, useState } from "react";
import type {
  AgentAgency,
  AgentMandate,
  AgentMandatePermission,
} from "@/lib/agents/domain";

const permissionLabels: Record<AgentMandatePermission, string> = {
  profile: "Profil sportif",
  statistics: "Statistiques",
  media: "Médias",
  contact: "Coordonnées",
  availability: "Disponibilité",
  documents: "Documents",
  exports: "Exports",
  third_party_presentation: "Présentation à des tiers",
};

export function AthleteAgentRelations() {
  const [mandates, setMandates] = useState<AgentMandate[]>([]);
  const [agencies, setAgencies] = useState<Pick<AgentAgency, "id" | "displayName" | "sports" | "countries">[]>([]);
  const [acceptedNotice, setAcceptedNotice] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState("");

  const load = async () => {
    const [relationsResponse, agenciesResponse] = await Promise.all([
      fetch("/api/athlete/agent", { credentials: "include", cache: "no-store" }),
      fetch("/api/athlete/agent/agencies", { credentials: "include", cache: "no-store" }),
    ]);
    const relations = await relationsResponse.json();
    const agencyPayload = await agenciesResponse.json();
    if (!relationsResponse.ok) throw new Error(relations?.message || "Relations indisponibles.");
    if (!agenciesResponse.ok) throw new Error(agencyPayload?.message || "Agences indisponibles.");
    setMandates(relations.mandates ?? []);
    setAgencies(agencyPayload.agencies ?? []);
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/athlete/agent", { credentials: "include", cache: "no-store" }),
      fetch("/api/athlete/agent/agencies", { credentials: "include", cache: "no-store" }),
    ])
      .then(async ([relationsResponse, agenciesResponse]) => {
        const relations = await relationsResponse.json();
        const agencyPayload = await agenciesResponse.json();
        if (!relationsResponse.ok) throw new Error(relations?.message || "Relations indisponibles.");
        if (!agenciesResponse.ok) throw new Error(agencyPayload?.message || "Agences indisponibles.");
        return { relations, agencyPayload };
      })
      .then(({ relations, agencyPayload }) => {
        if (!active) return;
        setMandates(relations.mandates ?? []);
        setAgencies(agencyPayload.agencies ?? []);
      })
      .catch((error) => {
        if (active) setMessage(error instanceof Error ? error.message : "Chargement impossible.");
      });
    return () => {
      active = false;
    };
  }, []);

  const respond = async (
    mandate: AgentMandate,
    decision: "accept" | "refuse" | "revoke",
  ) => {
    setMessage("");
    try {
      const response = await fetch("/api/athlete/agent", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mandateId: mandate.id,
          decision,
          permissions: decision === "accept" ? mandate.permissions : [],
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Action impossible.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Action impossible.");
    }
  };

  const requestAgency = async (
    agency: Pick<AgentAgency, "id" | "displayName" | "sports" | "countries">,
  ) => {
    setMessage("");
    try {
      const response = await fetch("/api/athlete/agent", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          agencyId: agency.id,
          sportScope: [agency.sports[0] ?? "Multisport"],
          territoryScope: [agency.countries[0] ?? "Suisse"],
          permissions: ["profile", "availability", "contact"],
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Demande impossible.");
      setMessage(`Demande transmise à ${agency.displayName}.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Demande impossible.");
    }
  };

  return (
    <section style={{ display: "grid", gap: 20, maxWidth: 1120, margin: "0 auto" }}>
      <header style={{ padding: 28, borderRadius: 24, color: "#fff", background: "#111" }}>
        <p style={{ color: "#ffd500", fontWeight: 900, textTransform: "uppercase" }}>Espace Athlète</p>
        <h1 style={{ margin: 0, fontSize: "clamp(2rem, 5vw, 4rem)" }}>Mon agent</h1>
        <p style={{ color: "#cfcfcf", maxWidth: 760 }}>
          Consulte et contrôle les permissions accordées. Une acceptation sur KLIQUE crée une
          connexion numérique, pas automatiquement un contrat professionnel.
        </p>
      </header>
      {message ? <p role="status" style={{ color: "#9b2c1d" }}>{message}</p> : null}
      {mandates.map((mandate) => (
        <article key={mandate.id} style={{ padding: 24, border: "1px solid #e4e0d7", borderRadius: 20, background: "#fffdf7" }}>
          <h2 style={{ marginTop: 0 }}>{mandate.athleteName}</h2>
          <p>Statut : <strong>{mandate.status}</strong></p>
          <p>{mandate.sportScope.join(", ")} · {mandate.territoryScope.join(", ")}</p>
          <ul>{mandate.permissions.map((permission) => <li key={permission}>{permissionLabels[permission]}</li>)}</ul>
          {mandate.status === "requested" ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={acceptedNotice[mandate.id] ?? false}
                  onChange={(event) => setAcceptedNotice((current) => ({ ...current, [mandate.id]: event.target.checked }))}
                /> Je confirme avoir lu le périmètre et distinguer cette connexion numérique de tout contrat juridique.
              </label>
              <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                <button type="button" disabled={!acceptedNotice[mandate.id]} onClick={() => void respond(mandate, "accept")}>Accepter</button>
                <button type="button" onClick={() => void respond(mandate, "refuse")}>Refuser</button>
              </div>
            </>
          ) : null}
          {mandate.status === "active" || mandate.status === "suspended" ? (
            <button type="button" onClick={() => void respond(mandate, "revoke")}>Révoquer l’accès futur</button>
          ) : null}
        </article>
      ))}
      <article style={{ padding: 24, border: "1px solid #e4e0d7", borderRadius: 20, background: "#fff" }}>
        <h2>Agences disponibles</h2>
        <p>Une demande initiée par l’athlète reste soumise à l’acceptation de l’agence.</p>
        <ul>
          {agencies.map((agency) => (
            <li key={agency.id} style={{ marginBottom: 10 }}>
              <strong>{agency.displayName}</strong> · {agency.sports.join(", ")}{" "}
              <button type="button" onClick={() => void requestAgency(agency)}>Demander une représentation</button>
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
}
