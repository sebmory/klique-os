"use client";

import { useState, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";
import styles from "./AthletePassportPhotoGallery.module.css";

export type PassportPhoto = {
  id: string;
  url: string;
  caption: string;
  credit?: string;
};

type PhotoOrientation = "portrait" | "landscape" | "square";

export function AthletePassportPhotoGallery({
  photos,
  athleteName,
}: {
  photos: PassportPhoto[];
  athleteName: string;
}) {
  const [expanded, setExpanded] = useState<PassportPhoto | null>(null);
  const [orientations, setOrientations] = useState<Record<string, PhotoOrientation>>({});
  const orientationValues = Object.values(orientations);
  const hasMixedOrientations = new Set(orientationValues).size > 1;
  const rememberOrientation = (
    photoId: string,
    event: SyntheticEvent<HTMLImageElement>,
  ) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    const ratio = naturalWidth / naturalHeight;
    const orientation: PhotoOrientation = ratio > 1.12
      ? "landscape"
      : ratio < 0.88
        ? "portrait"
        : "square";
    setOrientations((current) => current[photoId] === orientation
      ? current
      : { ...current, [photoId]: orientation });
  };
  return (
    <>
      <div
        className={styles.gallery}
        data-count={photos.length}
        data-mixed={hasMixedOrientations}
      >
        {photos.map((photo, index) => (
          <figure key={photo.id} data-orientation={orientations[photo.id] ?? "unknown"}>
            <button
              type="button"
              onClick={() => setExpanded(photo)}
              aria-label={`Agrandir la photo ${index + 1}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={styles.backdrop} src={photo.url} alt="" aria-hidden />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={styles.photo}
                src={photo.url}
                alt={photo.caption || `${athleteName} en images`}
                onLoad={(event) => rememberOrientation(photo.id, event)}
              />
              <Maximize2 aria-hidden />
            </button>
            {photo.caption || photo.credit ? (
              <figcaption>
                {photo.caption ? <span>{photo.caption}</span> : null}
                {photo.credit ? <small>Crédit · {photo.credit}</small> : null}
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
      {expanded && typeof document !== "undefined" ? createPortal((
        <div className={styles.lightbox} role="dialog" aria-modal="true" aria-label="Photo agrandie">
          <button type="button" onClick={() => setExpanded(null)} aria-label="Fermer la photo">
            <X aria-hidden />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={expanded.url} alt={expanded.caption || `${athleteName} en images`} />
          {expanded.caption || expanded.credit ? (
            <p>{[expanded.caption, expanded.credit ? `Crédit · ${expanded.credit}` : ""].filter(Boolean).join(" · ")}</p>
          ) : null}
        </div>
      ), document.body) : null}
    </>
  );
}
