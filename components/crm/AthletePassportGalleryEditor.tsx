"use client";

import type {
  AthletePassportGalleryItem,
  AthletePassportVisualOption,
} from "@/types/athlete-passport";

const fieldStyle = {
  display: "grid",
  gap: "0.3rem",
  color: "#374151",
  fontSize: "0.76rem",
  fontWeight: 750,
} as const;

const inputStyle = {
  width: "100%",
  border: "1px solid #d1d5db",
  borderRadius: "9px",
  padding: "0.55rem 0.65rem",
  background: "#fff",
  color: "#111827",
  font: "inherit",
} as const;

export function AthletePassportGalleryEditor({
  gallery,
  availableVisuals,
  onChange,
}: {
  gallery: AthletePassportGalleryItem[];
  availableVisuals: AthletePassportVisualOption[];
  onChange: (gallery: AthletePassportGalleryItem[]) => void;
}) {
  const selectedIds = new Set(gallery.map((item) => item.visualId));
  const move = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= gallery.length) return;
    const next = [...gallery];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  const update = (
    index: number,
    field: "caption" | "credit",
    value: string,
  ) => {
    onChange(
      gallery.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    );
  };

  return (
    <section
      aria-labelledby="passport-gallery-editor-title"
      style={{ display: "grid", gap: "0.9rem", paddingTop: "0.35rem" }}
    >
      <div>
        <h3 id="passport-gallery-editor-title" style={{ margin: 0, fontSize: "1rem" }}>
          Fiche 4 · En images
        </h3>
        <p style={{ margin: "0.3rem 0 0", color: "#6b7280", fontSize: "0.8rem" }}>
          Sélectionne jusqu’à 6 visuels existants. La première photo sera la photo principale.
        </p>
      </div>

      {gallery.length > 0 ? (
        <div style={{ display: "grid", gap: "0.75rem" }}>
          {gallery.map((item, index) => {
            const option = availableVisuals.find((visual) => visual.id === item.visualId);
            return (
              <article
                key={item.visualId}
                style={{
                  display: "grid",
                  gridTemplateColumns: "96px minmax(0, 1fr)",
                  gap: "0.75rem",
                  padding: "0.75rem",
                  border: "1px solid #e5e7eb",
                  borderRadius: "12px",
                  background: "#fafafa",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={option?.url ?? item.url}
                  alt=""
                  style={{
                    width: 96,
                    height: 112,
                    borderRadius: "9px",
                    objectFit: "cover",
                  }}
                />
                <div style={{ display: "grid", gap: "0.55rem", minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.5rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <strong style={{ fontSize: "0.8rem" }}>
                      {index === 0 ? "Photo principale" : `Photo ${index + 1}`}
                    </strong>
                    <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                      <button type="button" onClick={() => move(index, -1)} disabled={index === 0}>
                        Monter
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, 1)}
                        disabled={index === gallery.length - 1}
                      >
                        Descendre
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChange(gallery.filter((galleryItem) => galleryItem.visualId !== item.visualId))
                        }
                      >
                        Retirer du Passport
                      </button>
                    </div>
                  </div>
                  <label style={fieldStyle}>
                    <span>Légende</span>
                    <input
                      value={item.caption}
                      onChange={(event) => update(index, "caption", event.target.value)}
                      maxLength={300}
                      style={inputStyle}
                    />
                  </label>
                  <label style={fieldStyle}>
                    <span>Crédit</span>
                    <input
                      value={item.credit}
                      onChange={(event) => update(index, "credit", event.target.value)}
                      maxLength={200}
                      style={inputStyle}
                    />
                  </label>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p style={{ margin: 0, color: "#6b7280", fontSize: "0.82rem" }}>
          Aucune photo sélectionnée. Ajoute des visuels ci-dessous pour créer la fiche.
        </p>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
          gap: "0.65rem",
        }}
      >
        {availableVisuals.map((visual) => {
          const selected = selectedIds.has(visual.id);
          return (
            <article
              key={visual.id}
              style={{
                display: "grid",
                gap: "0.45rem",
                padding: "0.55rem",
                border: "1px solid #e5e7eb",
                borderRadius: "10px",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={visual.url}
                alt={visual.label}
                style={{
                  width: "100%",
                  aspectRatio: "4 / 3",
                  borderRadius: "7px",
                  objectFit: "cover",
                }}
              />
              <span style={{ fontSize: "0.74rem", fontWeight: 750 }}>{visual.label}</span>
              <button
                type="button"
                disabled={selected || gallery.length >= 6}
                onClick={() =>
                  onChange([
                    ...gallery,
                    {
                      visualId: visual.id,
                      url: visual.url,
                      caption: "",
                      credit: "",
                    },
                  ])
                }
              >
                {selected ? "Sélectionnée" : "Ajouter au Passport"}
              </button>
            </article>
          );
        })}
      </div>

      {availableVisuals.length === 0 ? (
        <p style={{ margin: 0, color: "#6b7280", fontSize: "0.8rem" }}>
          Aucun visuel existant n’est rattaché à cet athlète.
        </p>
      ) : null}
    </section>
  );
}
