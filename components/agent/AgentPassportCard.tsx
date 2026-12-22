"use client";

import { useEffect, useState } from "react";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportBadmintonPreview } from "@/components/crm/AthletePassportBadmintonPreview";
import { AthletePassportFootballPreview } from "@/components/crm/AthletePassportFootballPreview";
import type { AgentPassportProjection } from "@/lib/agents/passports";
import { formatAgentSwissDate } from "@/lib/agents/dates";
import {
  agentErrorFeedback,
  agentFeedback,
  type AgentFeedback,
} from "@/lib/agents/feedback";
import type {
  AthletePassportData,
  AthletePassportFootballData,
} from "@/types/athlete-passport";
import styles from "./AgentWorkspace.module.css";
import { AgentStatusMessage } from "./AgentStatusMessage";

type Props = {
  athleteIdentityId: string;
  athleteName: string;
  sport: string;
  clubTeam: string;
  positionDiscipline: string;
  availability: string;
};

const emptyFootball: AthletePassportFootballData = {
  source: null,
  profile: null,
  availability: null,
  career: [],
  seasons: [],
  matches: [],
  documentedHonours: [],
  highlights: [],
  version: null,
};

const emptyData = (props: Props): AthletePassportData => ({
  athleteName: props.athleteName,
  sport: props.sport,
  clubTeam: props.clubTeam,
  positionDiscipline: props.positionDiscipline,
  shortPresentation: "",
  portraitUrl: null,
  honours: [],
  gallery: [],
  sportingProject: {
    availability: props.availability,
    soughtProjects: "",
    education: "",
    diploma: "",
    languages: "",
    source: "Déclaration agence",
    confirmedAt: null,
  },
  wingspanCm: null,
  standingReachCm: null,
});

type PassportInsight = {
  season: string;
  statistics: Array<{ label: string; value: string }>;
  progressionLabel: string;
  progression: Array<{ label: string; value: number }>;
  performances: Array<{ date: string | null; title: string; detail: string }>;
};

const passportInsight = (projection: AgentPassportProjection): PassportInsight | null => {
  const basketball = projection.basketballStats[0];
  if (basketball) {
    const games = (basketball.gameDetails?.games ?? [])
      .filter((game) => game.date)
      .sort((left, right) => String(right.date).localeCompare(String(left.date)));
    return {
      season: `${basketball.season} · ${basketball.competition}`,
      statistics: basketball.stats.slice(0, 4),
      progressionLabel: "Points inscrits par rencontre",
      progression: games.slice(0, 8).reverse()
        .filter((game) => game.points !== null)
        .map((game) => ({ label: game.date ?? "", value: game.points ?? 0 })),
      performances: games.slice(0, 3).map((game) => ({
        date: game.date,
        title: `Face à ${game.opponent}`,
        detail: [
          game.points === null ? null : `${game.points} pts`,
          game.rebounds === null || game.rebounds === undefined ? null : `${game.rebounds} reb`,
          game.assists === null || game.assists === undefined ? null : `${game.assists} ast`,
        ].filter(Boolean).join(" · ") || "Participation documentée",
      })),
    };
  }

  const footballSeason = projection.footballData?.seasons[0];
  if (footballSeason) {
    const matches = projection.footballData?.matches
      .filter((match) => match.eventDate)
      .sort((left, right) => String(right.eventDate).localeCompare(String(left.eventDate))) ?? [];
    const totals = footballSeason.totals;
    return {
      season: `${footballSeason.season} · ${footballSeason.competition}`,
      statistics: [
        { label: "Matchs", value: totals.appearances?.toString() ?? "" },
        { label: "Minutes", value: totals.minutes?.toString() ?? "" },
        { label: "Buts", value: totals.goals?.toString() ?? "" },
        { label: "Passes", value: totals.assists?.toString() ?? "" },
      ].filter((statistic) => statistic.value),
      progressionLabel: "Buts par match",
      progression: matches.slice(0, 8).reverse()
        .filter((match) => match.goals !== null)
        .map((match) => ({ label: match.eventDate ?? "", value: match.goals ?? 0 })),
      performances: matches.slice(0, 3).map((match) => ({
        date: match.eventDate,
        title: `Face à ${match.opponent}`,
        detail: [
          match.score || null,
          match.goals === null ? null : `${match.goals} but${match.goals === 1 ? "" : "s"}`,
          match.assists === null ? null : `${match.assists} passe${match.assists === 1 ? "" : "s"}`,
        ].filter(Boolean).join(" · "),
      })),
    };
  }

  const badmintonMatches = projection.badmintonTournaments
    .flatMap((tournament) => tournament.disciplines.flatMap((group) =>
      group.matches.map((match) => ({ ...match, tournament: tournament.title }))))
    .filter((match) => match.eventDate)
    .sort((left, right) => String(right.eventDate).localeCompare(String(left.eventDate)));
  const rankings = projection.badmintonData.rankings
    .filter((ranking) => ranking.rank !== null)
    .sort((left, right) => left.year - right.year || left.week - right.week);
  if (badmintonMatches.length || rankings.length) {
    const victories = badmintonMatches.filter((match) => match.outcome === "victory").length;
    const latestRanking = rankings.at(-1);
    return {
      season: latestRanking ? `Classement ${latestRanking.year} · semaine ${latestRanking.week}` : "Rencontres documentées",
      statistics: [
        { label: "Rencontres", value: badmintonMatches.length.toString() },
        { label: "Victoires", value: victories.toString() },
        ...(latestRanking?.rank === null || latestRanking?.rank === undefined
          ? []
          : [{ label: "Classement", value: latestRanking.rank.toString() }]),
      ],
      progressionLabel: "Évolution du classement",
      progression: rankings.slice(-8).map((ranking) => ({
        label: `S${ranking.week} ${ranking.year}`,
        value: ranking.rank ?? 0,
      })),
      performances: badmintonMatches.slice(0, 3).map((match) => ({
        date: match.eventDate,
        title: match.tournament,
        detail: `${match.outcomeLabel} · ${match.opponents}`,
      })),
    };
  }
  return null;
};

function CompactProgression({ insight }: { insight: PassportInsight }) {
  if (insight.progression.length < 2) return null;
  const values = insight.progression.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = Math.max(1, max - min);
  const points = insight.progression.map((point, index) => {
    const x = insight.progression.length === 1 ? 0 : index / (insight.progression.length - 1) * 100;
    const y = 42 - ((point.value - min) / spread) * 34;
    return `${x},${y}`;
  }).join(" ");
  return (
    <div className={styles.progressionCard}>
      <div><span>{insight.progressionLabel}</span><strong>{values.at(-1)}</strong></div>
      <svg viewBox="0 0 100 48" role="img" aria-label={insight.progressionLabel}>
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

export function AgentPassportCard(props: Props) {
  const [projection, setProjection] = useState<AgentPassportProjection | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<AthletePassportData>(() => emptyData(props));
  const [message, setMessage] = useState<AgentFeedback | null>(null);

  const load = async () => {
    const response = await fetch(
      `/api/agent/portfolio/${encodeURIComponent(props.athleteIdentityId)}/passport`,
      { credentials: "include", cache: "no-store" },
    );
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.message || "Passport indisponible.");
    setProjection(payload);
    if (payload.passport?.data) setDraft(payload.passport.data);
  };

  useEffect(() => {
    let active = true;
    fetch(
      `/api/agent/portfolio/${encodeURIComponent(props.athleteIdentityId)}/passport`,
      { credentials: "include", cache: "no-store" },
    )
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Passport indisponible.");
        return payload as AgentPassportProjection;
      })
      .then((payload) => {
        if (!active) return;
        setProjection(payload);
        if (payload.passport?.data) setDraft(payload.passport.data);
      })
      .catch((error) => {
        if (active) setMessage(agentErrorFeedback(error, "Le Player Passport est indisponible."));
      });
    return () => {
      active = false;
    };
  }, [props.athleteIdentityId]);

  const save = async () => {
    setMessage(null);
    try {
      const response = await fetch(
        `/api/agent/portfolio/${encodeURIComponent(props.athleteIdentityId)}/passport`,
        {
          method: "PUT",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            data: draft,
            expectedVersion: projection?.passport?.version ?? null,
          }),
        },
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message || "Enregistrement impossible.");
      setEditing(false);
      setMessage(agentFeedback("Player Passport enregistré.", "success"));
      await load();
    } catch (error) {
      setMessage(agentErrorFeedback(error, "Le Player Passport n’a pas pu être enregistré."));
    }
  };

  if (!projection) {
    return <aside className={styles.panel}><h3>Player Passport</h3><p className={styles.muted}>{message?.text || "Chargement…"}</p></aside>;
  }
  const passport = projection.passport;
  const football = projection.footballData ?? emptyFootball;
  const insight = passportInsight(projection);

  return (
    <aside className={`${styles.panel} ${styles.passportPanel}`}>
      <div className={styles.panelHeader}>
        <h3>Player Passport</h3>
        <span className={styles.badge}>{projection.source === "agency_funded" ? "Financé par l’agence" : "Passport KLIQUE"}</span>
      </div>
      <AgentStatusMessage feedback={message} />
      {!passport ? <p className={styles.muted}>Le Passport autorisé n’est pas encore créé.</p> : null}
      {passport ? (
        <>
          <div className={styles.passportThumbnail}>
            <div
              className={styles.passportThumbnailPortrait}
              style={passport.data.portraitUrl ? { backgroundImage: `url("${passport.data.portraitUrl}")` } : undefined}
            >
              {!passport.data.portraitUrl ? passport.data.athleteName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("") : null}
            </div>
            <div><span>Player Passport</span><strong>{passport.data.athleteName}</strong><small>{passport.data.clubTeam || passport.data.sport}</small></div>
          </div>
          <p className={styles.muted}>
            Version {passport.version} · actualisé le{" "}
            {new Intl.DateTimeFormat("fr-CH").format(new Date(passport.updatedAt))}
          </p>
          <button type="button" onClick={() => setViewerOpen(true)}>Consulter le Player Passport</button>
        </>
      ) : null}
      {insight ? (
        <div className={styles.passportInsights}>
          <div>
            <p className={styles.sectionEyebrow}>Saison</p>
            <strong>{insight.season}</strong>
          </div>
          <div className={styles.insightStats}>
            {insight.statistics.map((statistic) => (
              <span key={statistic.label}><strong>{statistic.value}</strong>{statistic.label}</span>
            ))}
          </div>
          <CompactProgression insight={insight} />
          {insight.performances.length ? (
            <div className={styles.latestPerformances}>
              <p className={styles.sectionEyebrow}>Trois dernières performances</p>
              {insight.performances.map((performance, index) => (
                <div key={`${performance.date}-${performance.title}-${index}`}>
                  <time>{performance.date ? formatAgentSwissDate(performance.date) : "Date inconnue"}</time>
                  <strong>{performance.title}</strong>
                  <span>{performance.detail}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {projection.source === "agency_funded" ? (
        <button type="button" onClick={() => setEditing((current) => !current)}>
          {editing ? "Fermer l’édition" : passport ? "Enrichir les données déclaratives" : "Créer le Passport financé"}
        </button>
      ) : null}
      {editing ? (
        <div className={styles.athleteList}>
          <input className={styles.input} value={draft.clubTeam} onChange={(event) => setDraft((current) => ({ ...current, clubTeam: event.target.value }))} placeholder="Club / équipe" />
          <input className={styles.input} value={draft.positionDiscipline} onChange={(event) => setDraft((current) => ({ ...current, positionDiscipline: event.target.value }))} placeholder="Poste / discipline" />
          <textarea className={styles.input} value={draft.shortPresentation} onChange={(event) => setDraft((current) => ({ ...current, shortPresentation: event.target.value }))} placeholder="Présentation déclarative" />
          <input
            className={styles.input}
            value={draft.sportingProject.availability}
            onChange={(event) => setDraft((current) => ({
              ...current,
              sportingProject: { ...current.sportingProject, availability: event.target.value },
            }))}
            placeholder="Disponibilité"
          />
          <button type="button" onClick={() => void save()}>Enregistrer une nouvelle version</button>
          <p className={styles.muted}>Les statistiques officielles ne sont pas modifiables depuis ce formulaire.</p>
        </div>
      ) : null}
      {passport && viewerOpen && /\bbasket(?:ball)?\b/i.test(passport.data.sport) ? (
        <AthletePassportBasketballPreview
          data={passport.data}
          statistics={projection.basketballStats}
          crmReference={projection.projectReference}
          allowExport={projection.canExport}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
      {passport && viewerOpen && /\bbadminton\b/i.test(passport.data.sport) ? (
        <AthletePassportBadmintonPreview
          data={passport.data}
          tournaments={projection.badmintonTournaments}
          badmintonData={projection.badmintonData}
          crmReference={projection.projectReference}
          allowExport={projection.canExport}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
      {passport && viewerOpen && isAssociationFootball(passport.data.sport) ? (
        <AthletePassportFootballPreview
          data={passport.data}
          footballData={football}
          crmReference={projection.projectReference}
          allowExport={projection.canExport}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
    </aside>
  );
}

const isAssociationFootball = (sport: string): boolean =>
  /\bfootball\b/i.test(sport)
  && !/\b(?:football\s+am[eé]ricain|foot\s+us|futsal)\b/i.test(sport);
