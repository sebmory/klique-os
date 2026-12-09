"use client";

import type {
  AthletePassportCrmProjectReference,
  AthletePassportSportingProject,
} from "@/types/athlete-passport";

const fieldStyle = {
  display: "grid",
  gap: "0.35rem",
  color: "#374151",
  fontSize: "0.78rem",
  fontWeight: 700,
} as const;

const inputStyle = {
  width: "100%",
  border: "1px solid #d1d5db",
  borderRadius: "10px",
  padding: "0.6rem 0.7rem",
  background: "#fff",
  color: "#111827",
  font: "inherit",
} as const;

export function AthletePassportSportingProjectEditor({
  project,
  wingspanCm,
  standingReachCm,
  crmReference,
  onProjectChange,
  onMeasurementsChange,
  showBasketballMeasurements = true,
}: {
  project: AthletePassportSportingProject;
  wingspanCm: number | null;
  standingReachCm: number | null;
  crmReference: AthletePassportCrmProjectReference;
  onProjectChange: (project: AthletePassportSportingProject) => void;
  onMeasurementsChange: (
    measurements: { wingspanCm: number | null; standingReachCm: number | null },
  ) => void;
  showBasketballMeasurements?: boolean;
}) {
  const update = (
    field: keyof AthletePassportSportingProject,
    value: string | null,
  ) => onProjectChange({ ...project, [field]: value });
  const references = [
    { label: "Objectif CRM", value: crmReference.objective },
    { label: "Objectif long terme CRM", value: crmReference.longTerm },
    { label: "Domaines souhaités CRM", value: crmReference.desiredAreas },
  ].filter((reference) => reference.value);
  const reuseReference = (value: string) => {
    const currentValues = project.soughtProjects
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
    if (!currentValues.includes(value)) currentValues.push(value);
    onProjectChange({
      ...project,
      soughtProjects: currentValues.join("\n"),
      source: project.source || "Fiche CRM KLIQUE",
    });
  };
  const readMeasurement = (value: string): number | null =>
    value === "" ? null : Number(value);

  return (
    <section
      aria-labelledby="passport-sporting-project-title"
      style={{ display: "grid", gap: "0.85rem", paddingTop: "0.35rem" }}
    >
      <div>
        <h3 id="passport-sporting-project-title" style={{ margin: 0, fontSize: "1rem" }}>
          Fiche 1 · Projet sportif
        </h3>
        <p style={{ margin: "0.3rem 0 0", color: "#6b7280", fontSize: "0.8rem" }}>
          Bloc facultatif. Seuls les champs renseignés apparaîtront dans l’aperçu.
        </p>
      </div>

      {references.length > 0 || crmReference.heightWeight ? (
        <div
          style={{
            display: "grid",
            gap: "0.55rem",
            padding: "0.75rem",
            border: "1px solid #e5e7eb",
            borderRadius: "11px",
            background: "#fafafa",
          }}
        >
          <strong style={{ fontSize: "0.78rem" }}>Références CRM existantes</strong>
          {references.map((reference) => (
            <div
              key={reference.label}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.65rem",
                flexWrap: "wrap",
              }}
            >
              <span style={{ color: "#4b5563", fontSize: "0.76rem" }}>
                <strong>{reference.label}</strong> · {reference.value}
              </span>
              <button type="button" onClick={() => reuseReference(reference.value)}>
                Reprendre
              </button>
            </div>
          ))}
          {crmReference.heightWeight && showBasketballMeasurements ? (
            <p style={{ margin: 0, color: "#6b7280", fontSize: "0.74rem" }}>
              <strong>Repère taille / poids CRM</strong> · {crmReference.heightWeight}.
              L’envergure et la portée debout restent à mesurer séparément.
            </p>
          ) : null}
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gap: "0.3rem",
          padding: "0.7rem 0.75rem",
          borderLeft: "4px solid #f2d13d",
          background: "#fffbeb",
          color: "#4b5563",
          fontSize: "0.74rem",
        }}
      >
        <strong style={{ color: "#111827" }}>Identité affichée dans le Passport</strong>
        <span>
          {crmReference.birthDate
            ? "L’âge est calculé depuis la date de naissance du CRM."
            : "Date de naissance manquante : compléter le champ « Date de naissance » de la fiche CRM."}
        </span>
        <span>
          {crmReference.heightWeight
            ? "La taille est reprise du champ « Taille / Poids » du CRM."
            : "Taille manquante : compléter le champ « Taille / Poids » de la fiche CRM."}
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: "0.7rem",
        }}
      >
        <label style={fieldStyle}>
          <span>Disponibilité</span>
          <input
            value={project.availability}
            onChange={(event) => update("availability", event.target.value)}
            placeholder="Ex. automne 2027"
            maxLength={200}
            style={inputStyle}
          />
        </label>
        <label style={fieldStyle}>
          <span>Formation</span>
          <input
            value={project.education}
            onChange={(event) => update("education", event.target.value)}
            maxLength={500}
            style={inputStyle}
          />
        </label>
        <label style={fieldStyle}>
          <span>Diplôme obtenu ou prévu</span>
          <input
            value={project.diploma}
            onChange={(event) => update("diploma", event.target.value)}
            maxLength={500}
            style={inputStyle}
          />
        </label>
        <label style={fieldStyle}>
          <span>Langues</span>
          <input
            value={project.languages}
            onChange={(event) => update("languages", event.target.value)}
            maxLength={500}
            style={inputStyle}
          />
        </label>
        <label style={fieldStyle}>
          <span>Source</span>
          <input
            value={project.source}
            onChange={(event) => update("source", event.target.value)}
            maxLength={500}
            style={inputStyle}
          />
        </label>
        <label style={fieldStyle}>
          <span>Date de confirmation</span>
          <input
            type="date"
            value={project.confirmedAt ?? ""}
            onChange={(event) => update("confirmedAt", event.target.value || null)}
            style={inputStyle}
          />
        </label>
      </div>

      <label style={fieldStyle}>
        <span>Projets recherchés</span>
        <textarea
          value={project.soughtProjects}
          onChange={(event) => update("soughtProjects", event.target.value)}
          maxLength={1500}
          rows={4}
          style={{ ...inputStyle, resize: "vertical" }}
        />
      </label>

      {showBasketballMeasurements ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "0.7rem",
          }}
        >
          <label style={fieldStyle}>
            <span>Envergure (cm)</span>
            <input
              type="number"
              min={50}
              max={400}
              step={1}
              value={wingspanCm ?? ""}
              onChange={(event) =>
                onMeasurementsChange({
                  wingspanCm: readMeasurement(event.target.value),
                  standingReachCm,
                })
              }
              style={inputStyle}
            />
          </label>
          <label style={fieldStyle}>
            <span>Portée debout (cm)</span>
            <input
              type="number"
              min={50}
              max={400}
              step={1}
              value={standingReachCm ?? ""}
              onChange={(event) =>
                onMeasurementsChange({
                  wingspanCm,
                  standingReachCm: readMeasurement(event.target.value),
                })
              }
              style={inputStyle}
            />
          </label>
        </div>
      ) : null}
    </section>
  );
}
