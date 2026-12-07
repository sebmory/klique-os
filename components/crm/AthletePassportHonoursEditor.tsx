"use client";

import type {
  AthletePassportExistingDistinction,
  AthletePassportHonour,
  AthletePassportHonourKind,
} from "@/types/athlete-passport";

const kindLabels: Record<AthletePassportHonourKind, string> = {
  selection: "Sélection",
  team_title: "Titre collectif",
  individual_distinction: "Distinction individuelle",
};

const fieldStyle = {
  display: "grid",
  gap: "0.35rem",
  color: "#374151",
  fontSize: "0.78rem",
  fontWeight: 750,
} as const;

const inputStyle = {
  width: "100%",
  border: "1px solid #d1d5db",
  borderRadius: "9px",
  padding: "0.6rem 0.7rem",
  background: "#fff",
  color: "#111827",
  font: "inherit",
} as const;

const blankHonour = (
  kind: AthletePassportHonourKind,
): AthletePassportHonour => ({
  id: globalThis.crypto.randomUUID(),
  kind,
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

const distinctionPeriod = (
  distinction: AthletePassportExistingDistinction,
): string =>
  `${String(distinction.awardMonth).padStart(2, "0")}/${distinction.awardYear}`;

export function AthletePassportHonoursEditor({
  honours,
  existingDistinctions,
  existingPalmares,
  onChange,
}: {
  honours: AthletePassportHonour[];
  existingDistinctions: AthletePassportExistingDistinction[];
  existingPalmares: string;
  onChange: (honours: AthletePassportHonour[]) => void;
}) {
  const updateHonour = (
    id: string,
    update: Partial<AthletePassportHonour>,
  ) => {
    onChange(honours.map((honour) =>
      honour.id === id ? { ...honour, ...update } : honour));
  };

  const addExistingDistinction = (
    distinction: AthletePassportExistingDistinction,
  ) => {
    const fact = [distinction.type, distinction.description]
      .filter((value): value is string => Boolean(value?.trim()))
      .join(" — ");
    onChange([
      ...honours,
      {
        ...blankHonour("individual_distinction"),
        period: distinctionPeriod(distinction),
        fact,
        source: "Distinction KLIQUE existante",
        sourceDistinctionId: distinction.id,
      },
    ]);
  };

  return (
    <section
      style={{
        display: "grid",
        gap: "1rem",
        padding: "1rem",
        border: "1px solid #e5e7eb",
        borderRadius: "16px",
        background: "#f9fafb",
      }}
    >
      <header>
        <h3 style={{ margin: 0, color: "#111827", fontSize: "1rem" }}>
          Fiche 3 · Sélections et palmarès
        </h3>
        <p style={{ margin: "0.35rem 0 0", color: "#6b7280", fontSize: "0.78rem" }}>
          Les brouillons restent masqués dans l’aperçu. Validez uniquement les faits complets et sourcés.
        </p>
      </header>

      {existingPalmares ? (
        <div
          style={{
            padding: "0.75rem",
            borderRadius: "10px",
            background: "#fff",
            color: "#374151",
            fontSize: "0.8rem",
          }}
        >
          <strong>Palmarès CRM existant — référence uniquement</strong>
          <p style={{ margin: "0.35rem 0 0", whiteSpace: "pre-wrap" }}>{existingPalmares}</p>
        </div>
      ) : null}

      {existingDistinctions.length > 0 ? (
        <div style={{ display: "grid", gap: "0.55rem" }}>
          <strong style={{ color: "#374151", fontSize: "0.8rem" }}>
            Distinctions existantes réutilisables
          </strong>
          {existingDistinctions.map((distinction) => {
            const alreadyUsed = honours.some(
              (honour) => honour.sourceDistinctionId === distinction.id,
            );
            return (
              <div
                key={distinction.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                  padding: "0.65rem 0.75rem",
                  border: "1px solid #e5e7eb",
                  borderRadius: "10px",
                  background: "#fff",
                }}
              >
                <span style={{ color: "#374151", fontSize: "0.78rem" }}>
                  <strong>{distinction.type}</strong>
                  {" · "}
                  {distinctionPeriod(distinction)}
                  {distinction.description ? ` · ${distinction.description}` : ""}
                </span>
                <button
                  type="button"
                  disabled={alreadyUsed}
                  onClick={() => addExistingDistinction(distinction)}
                  style={{
                    flex: "0 0 auto",
                    border: "1px solid #111827",
                    borderRadius: "999px",
                    padding: "0.45rem 0.7rem",
                    background: alreadyUsed ? "#f3f4f6" : "#fff",
                    color: "#111827",
                    cursor: alreadyUsed ? "not-allowed" : "pointer",
                    fontSize: "0.72rem",
                    fontWeight: 800,
                  }}
                >
                  {alreadyUsed ? "Déjà ajoutée" : "Réutiliser"}
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {honours.length === 0 ? (
        <p style={{ margin: 0, color: "#6b7280", fontSize: "0.82rem", fontWeight: 700 }}>
          Aucune sélection ou distinction renseignée. Ajoutez une entrée pour préparer la fiche 3.
        </p>
      ) : null}

      {honours.map((honour, index) => (
        <article
          key={honour.id}
          style={{
            display: "grid",
            gap: "0.75rem",
            padding: "0.85rem",
            border: "1px solid #d1d5db",
            borderRadius: "12px",
            background: "#fff",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              flexWrap: "wrap",
            }}
          >
            <strong style={{ color: "#111827" }}>Entrée {index + 1}</strong>
            <button
              type="button"
              onClick={() => onChange(honours.filter((item) => item.id !== honour.id))}
              style={{
                border: "none",
                background: "transparent",
                color: "#b91c1c",
                cursor: "pointer",
                fontSize: "0.75rem",
                fontWeight: 800,
              }}
            >
              Retirer
            </button>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "0.7rem",
            }}
          >
            <label style={fieldStyle}>
              <span>Type</span>
              <select
                value={honour.kind}
                onChange={(event) => {
                  const kind = event.target.value as AthletePassportHonourKind;
                  updateHonour(honour.id, {
                    kind,
                    selectionParticipation: kind === "selection"
                      ? honour.selectionParticipation
                      : null,
                    confirmedSelectionCount: kind === "selection"
                      ? honour.confirmedSelectionCount
                      : null,
                  });
                }}
                style={inputStyle}
              >
                {Object.entries(kindLabels).map(([value, label]) => (
                  <option value={value} key={value}>{label}</option>
                ))}
              </select>
            </label>
            <label style={fieldStyle}>
              <span>Statut</span>
              <select
                value={honour.status}
                onChange={(event) => updateHonour(honour.id, {
                  status: event.target.value as AthletePassportHonour["status"],
                })}
                style={inputStyle}
              >
                <option value="draft">Brouillon</option>
                <option value="validated">Validée</option>
              </select>
            </label>
            <label style={fieldStyle}>
              <span>Année ou saison</span>
              <input
                value={honour.period}
                onChange={(event) => updateHonour(honour.id, { period: event.target.value })}
                maxLength={40}
                style={inputStyle}
              />
            </label>
            <label style={fieldStyle}>
              <span>Équipe ou sélection</span>
              <input
                value={honour.teamSelection}
                onChange={(event) => updateHonour(honour.id, {
                  teamSelection: event.target.value,
                })}
                maxLength={200}
                style={inputStyle}
              />
            </label>
            <label style={fieldStyle}>
              <span>Catégorie</span>
              <input
                value={honour.category}
                onChange={(event) => updateHonour(honour.id, { category: event.target.value })}
                placeholder="U16, U18, senior…"
                maxLength={80}
                style={inputStyle}
              />
            </label>
            <label style={fieldStyle}>
              <span>Compétition</span>
              <input
                value={honour.competition}
                onChange={(event) => updateHonour(honour.id, {
                  competition: event.target.value,
                })}
                maxLength={200}
                style={inputStyle}
              />
            </label>
          </div>

          {honour.kind === "selection" ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "0.7rem",
              }}
            >
              <label style={fieldStyle}>
                <span>Preuve sportive</span>
                <select
                  value={honour.selectionParticipation ?? ""}
                  onChange={(event) => {
                    const selectionParticipation = event.target.value === ""
                      ? null
                      : event.target.value as AthletePassportHonour["selectionParticipation"];
                    updateHonour(honour.id, {
                      selectionParticipation,
                      confirmedSelectionCount: selectionParticipation === "participated"
                        ? honour.confirmedSelectionCount
                        : null,
                    });
                  }}
                  style={inputStyle}
                >
                  <option value="">À préciser</option>
                  <option value="callup">Convocation</option>
                  <option value="participated">Participation effective</option>
                </select>
              </label>
              {honour.selectionParticipation === "participated" ? (
                <label style={fieldStyle}>
                  <span>Nombre de sélections confirmées (facultatif)</span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={honour.confirmedSelectionCount ?? ""}
                    onChange={(event) => updateHonour(honour.id, {
                      confirmedSelectionCount: event.target.value
                        ? Number(event.target.value)
                        : null,
                    })}
                    style={inputStyle}
                  />
                </label>
              ) : null}
            </div>
          ) : null}

          <label style={fieldStyle}>
            <span>Fait précis</span>
            <textarea
              value={honour.fact}
              onChange={(event) => updateHonour(honour.id, { fact: event.target.value })}
              maxLength={600}
              rows={3}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </label>
          <label style={fieldStyle}>
            <span>Source</span>
            <input
              value={honour.source}
              onChange={(event) => updateHonour(honour.id, { source: event.target.value })}
              maxLength={500}
              style={inputStyle}
            />
          </label>
        </article>
      ))}

      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
        {(Object.keys(kindLabels) as AthletePassportHonourKind[]).map((kind) => (
          <button
            type="button"
            key={kind}
            onClick={() => onChange([...honours, blankHonour(kind)])}
            style={{
              border: "1px solid #111827",
              borderRadius: "999px",
              padding: "0.55rem 0.8rem",
              background: "#fff",
              color: "#111827",
              cursor: "pointer",
              fontSize: "0.75rem",
              fontWeight: 800,
            }}
          >
            Ajouter · {kindLabels[kind]}
          </button>
        ))}
      </div>
    </section>
  );
}
