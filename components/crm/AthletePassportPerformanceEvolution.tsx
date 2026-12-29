"use client";

import { useMemo, useState } from "react";
import {
  buildDeclaredPerformanceSeries,
  summarizeDeclaredProgress,
  type DeclaredPerformancePoint,
  type DeclaredPerformanceSeries,
} from "@/lib/athlete-passports/declared-performance";
import type { AthletePassportDeclaredSeason } from "@/types/athlete-passport";
import { formatStatisticNumber, formatStatisticValue } from "@/lib/athlete-passports/statistic-format";
import styles from "./AthletePassportPerformanceEvolution.module.css";

const width = 720;
const height = 300;
const padding = { top: 38, right: 60, bottom: 68, left: 60 };

const pointCoordinates = (
  points: DeclaredPerformancePoint[],
): Array<{ x: number; y: number | null; point: DeclaredPerformancePoint }> => {
  const values = points.flatMap((point) => point.value === null ? [] : [point.value]);
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const spread = maximum - minimum;
  const chartMinimum = spread === 0 ? minimum - Math.max(1, Math.abs(minimum) * 0.1) : minimum;
  const chartMaximum = spread === 0 ? maximum + Math.max(1, Math.abs(maximum) * 0.1) : maximum;
  return points.map((point, index) => ({
    point,
    x: padding.left + (
      points.length === 1
        ? (width - padding.left - padding.right) / 2
        : index * (width - padding.left - padding.right) / (points.length - 1)
    ),
    y: point.value === null
      ? null
      : padding.top + (chartMaximum - point.value)
        * (height - padding.top - padding.bottom) / (chartMaximum - chartMinimum),
  }));
};

function EvolutionChart({ series }: { series: DeclaredPerformanceSeries }) {
  const coordinates = pointCoordinates(series.points);
  return (
    <div className={styles.chart}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Évolution de ${series.metric.label}`}>
        {[0, 1, 2, 3].map((line) => {
          const y = padding.top + line * (height - padding.top - padding.bottom) / 3;
          return <line key={line} x1={padding.left} x2={width - padding.right} y1={y} y2={y} className={styles.gridLine} />;
        })}
        {coordinates.slice(1).map((coordinate, index) => {
          const previous = coordinates[index];
          return previous.y !== null && coordinate.y !== null ? (
            <line
              key={`${previous.point.seasonId}-${coordinate.point.seasonId}`}
              x1={previous.x}
              y1={previous.y}
              x2={coordinate.x}
              y2={coordinate.y}
              className={styles.seriesLine}
            />
          ) : null;
        })}
        {coordinates.map(({ point, x, y }) => (
          <g key={point.seasonId}>
            {y !== null ? (
              <>
                <circle cx={x} cy={y} r="8" className={styles.pointHalo} />
                <circle cx={x} cy={y} r="4.5" className={styles.point} />
                <text x={x} y={Math.max(20, y - 14)} textAnchor="middle" className={styles.value}>
                  {point.displayValue ? formatStatisticValue(point.displayValue, series.metric.measure) : ""}
                </text>
              </>
            ) : (
              <text x={x} y={height - padding.bottom - 8} textAnchor="middle" className={styles.missing}>—</text>
            )}
            <text x={x} y={height - 35} textAnchor="middle" className={styles.season}>
              {point.season}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function AthletePassportPerformanceEvolution({
  seasons,
  sport,
}: {
  seasons: AthletePassportDeclaredSeason[];
  sport?: string;
}) {
  const series = useMemo(
    () => buildDeclaredPerformanceSeries(seasons, sport),
    [seasons, sport],
  );
  const featured = series.filter((item, index, all) => (
    ["points", "assists", "rebounds", "minutes"].includes(item.metric.baseId)
    && all.findIndex((candidate) => candidate.metric.baseId === item.metric.baseId) === index
  ));
  const [selectedId, setSelectedId] = useState(series[0]?.id ?? "");
  const selected = series.find((item) => item.id === selectedId) ?? series[0];
  if (!selected) return null;
  const progress = summarizeDeclaredProgress(selected);
  const signed = (value: number): string => formatStatisticNumber(value, { signed: true });

  return (
    <div className={styles.evolution}>
      {featured.length > 0 ? (
        <div className={styles.featured} aria-label="Indicateurs principaux">
          {featured.map((item) => (
            <button
              type="button"
              key={item.id}
              data-active={item.id === selected.id}
              onClick={() => setSelectedId(item.id)}
            >
              {item.metric.label}
            </button>
          ))}
        </div>
      ) : null}
      <label className={styles.selector}>
        <span>Indicateur comparé</span>
        <select value={selected.id} onChange={(event) => setSelectedId(event.target.value)}>
          {series.map((item) => (
            <option key={item.id} value={item.id}>
              {item.metric.label} · {item.competition}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.heading}>
        <div>
          <span>{selected.metric.measureLabel}</span>
          <strong>{selected.metric.label}</strong>
        </div>
        <small>{selected.competition}</small>
      </div>
      <EvolutionChart series={selected} />
      {progress ? (
        <section className={styles.progress} aria-label="Synthèse de la progression">
          <header>
            <span>Progression</span>
            <strong>{progress.first.season} → {progress.last.season}</strong>
          </header>
          <dl>
            <div>
              <dt>Écart absolu</dt>
              <dd>
                {signed(progress.absoluteChange)}
                {selected.metric.measure === "percentage" ? " points de pourcentage" : ""}
              </dd>
            </div>
            <div>
              <dt>Écart relatif</dt>
              <dd>
                {progress.relativeChangePercent === null
                  ? "Base initiale nulle"
                  : `${signed(progress.relativeChangePercent)} %`}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}
    </div>
  );
}
