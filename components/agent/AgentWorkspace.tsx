"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  CalendarClock,
  FileText,
  UserPlus,
  UsersRound,
} from "lucide-react";
import {
  nationalityFlagSvg,
  parseConfirmedNationalities,
} from "@/lib/athlete-passports/nationalities";
import type {
  AgentAgency,
  AgentCollaborator,
  AgentDashboard,
  AgentPortfolioAthlete,
} from "@/lib/agents/domain";
import { formatAgentSwissDate } from "@/lib/agents/dates";
import styles from "./AgentWorkspace.module.css";
import { AgentPassportCard } from "./AgentPassportCard";
import { AgentAthleteOperations } from "./AgentAthleteOperations";
import { AgentNotificationCenter } from "./AgentNotificationCenter";
import { AgentPortfolioActions } from "./AgentPortfolioActions";
import { AgentStatusMessage } from "./AgentStatusMessage";
import { agentFeedback, agentPublicMessage } from "@/lib/agents/feedback";

type AgentWorkspaceMode = "dashboard" | "portfolio" | "team" | "profile" | "athlete";

type AgentWorkspaceProps = {
  mode: AgentWorkspaceMode;
  athleteIdentityId?: string;
};

const initialPortfolioFilters = () => {
  if (typeof window === "undefined") {
    return { search: "", sport: "", availability: "", mandateStatus: "", passportCompleteness: "" };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    search: params.get("q") ?? "",
    sport: params.get("sport") ?? "",
    availability: params.get("availability") ?? "",
    mandateStatus: params.get("mandate") ?? "",
    passportCompleteness: params.get("passport") ?? "",
  };
};

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");

const pluralize = (count: number, singular: string, pluralForm = `${singular}s`) =>
  count === 1 ? singular : pluralForm;

const ageFromBirthDate = (birthDate?: string | null): number | null => {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (
    today.getMonth() < birth.getMonth()
    || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())
  ) age -= 1;
  return age >= 0 ? age : null;
};

function AthleteRow({ athlete, compact = false }: { athlete: AgentPortfolioAthlete; compact?: boolean }) {
  const cardClassName = compact
    ? `${styles.athleteCard} ${styles.athleteCardCompact}`
    : styles.athleteCard;
  const nationality = parseConfirmedNationalities(athlete.country)[0];
  const flagSvg = nationalityFlagSvg(nationality?.countryCode ?? null);
  const age = ageFromBirthDate(athlete.birthDate);
  return (
    <Link className={cardClassName} href={`/agent/portfolio/${athlete.athleteIdentityId}`}>
      <div
        className={styles.portrait}
        style={athlete.portraitUrl ? { backgroundImage: `url("${athlete.portraitUrl}")` } : undefined}
        role="img"
        aria-label={`Portrait de ${athlete.displayName}`}
      >
        {!athlete.portraitUrl ? initials(athlete.displayName) : null}
      </div>
      <div className={styles.athleteIdentity}>
        <p className={styles.athleteName}>{athlete.displayName}</p>
        <p className={styles.athleteRole}>{athlete.positionDiscipline || athlete.sport}</p>
        <p className={styles.muted}>{athlete.clubTeam || "Club à confirmer"}</p>
      </div>
      <div className={styles.badges}>
        <span className={`${styles.badge} ${athlete.identityKind === "klique" ? styles.badgeDark : ""}`}>
          {athlete.identityKind === "klique" ? "KLIQUE" : "Externe"}
        </span>
        <span className={styles.badge}>
          {athlete.status === "represented" ? "Représenté"
            : athlete.status === "pending_mandate" ? "Mandat à finaliser"
              : athlete.status === "former" ? "Ancien mandat" : "Prospect"}
        </span>
      </div>
      {!compact ? (
        <>
          <div className={styles.athleteFacts}>
            {athlete.country ? (
              <span>
                {flagSvg ? <span className={styles.countryFlag} dangerouslySetInnerHTML={{ __html: flagSvg }} aria-hidden /> : null}
                {nationality?.countryName ?? athlete.country}
              </span>
            ) : null}
            {age !== null ? <span>{age} {pluralize(age, "an")}</span> : null}
            {athlete.heightCm ? <span>{athlete.heightCm} cm</span> : null}
            {athlete.availability ? <span className={styles.availabilityFact}>{athlete.availability}</span> : null}
          </div>
          {athlete.keyStatistics?.length ? (
            <div className={styles.statChips}>
              {athlete.keyStatistics.map((statistic) => (
                <span key={statistic.label}><strong>{statistic.value}</strong>{statistic.label}</span>
              ))}
            </div>
          ) : null}
          <div className={styles.cardFooter}>
            <span>{athlete.passportComplete ? "Passport complet" : "Passport à compléter"}</span>
            <span>{athlete.nextDeadline ? `Suivi sportif ${formatAgentSwissDate(athlete.nextDeadline)}` : "Aucun suivi daté"}</span>
            <ArrowUpRight aria-hidden />
          </div>
        </>
      ) : null}
    </Link>
  );
}

export function AgentWorkspace({ mode, athleteIdentityId }: AgentWorkspaceProps) {
  const [initialFilters] = useState(initialPortfolioFilters);
  const [agency, setAgency] = useState<AgentAgency | null>(null);
  const [dashboard, setDashboard] = useState<AgentDashboard | null>(null);
  const [athletes, setAthletes] = useState<AgentPortfolioAthlete[]>([]);
  const [collaborators, setCollaborators] = useState<AgentCollaborator[]>([]);
  const [search, setSearch] = useState(initialFilters.search);
  const [sport, setSport] = useState(initialFilters.sport);
  const [position, setPosition] = useState("");
  const [club, setClub] = useState("");
  const [country, setCountry] = useState("");
  const [availability, setAvailability] = useState(initialFilters.availability);
  const [mandateStatus, setMandateStatus] = useState(initialFilters.mandateStatus);
  const [passportCompleteness, setPassportCompleteness] = useState(initialFilters.passportCompleteness);
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const endpoint = mode === "team"
      ? "/api/agent/collaborators"
      : mode === "dashboard" || mode === "profile"
        ? "/api/agent/dashboard"
        : "/api/agent/portfolio";
    fetch(endpoint, { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || "Impossible de charger l’espace Agent.");
        return payload;
      })
      .then((payload) => {
        if (!active) return;
        setAgency(payload.agency ?? null);
        setDashboard(payload.dashboard ?? null);
        setAthletes(payload.athletes ?? []);
        setCollaborators(payload.collaborators ?? []);
        setError(null);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger l’espace Agent.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  const visibleAthletes = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("fr");
    const sportFilter = sport.trim().toLocaleLowerCase("fr");
    const positionFilter = position.trim().toLocaleLowerCase("fr");
    const clubFilter = club.trim().toLocaleLowerCase("fr");
    const countryFilter = country.trim().toLocaleLowerCase("fr");
    const availabilityFilter = availability.trim().toLocaleLowerCase("fr");
    return athletes.filter((athlete) =>
      (!needle || athlete.displayName.toLocaleLowerCase("fr").includes(needle))
      && (!sportFilter || athlete.sport.toLocaleLowerCase("fr") === sportFilter),
    ).filter((athlete) =>
      (!positionFilter || athlete.positionDiscipline.toLocaleLowerCase("fr").includes(positionFilter))
      && (!clubFilter || athlete.clubTeam.toLocaleLowerCase("fr").includes(clubFilter))
      && (!countryFilter || athlete.country.toLocaleLowerCase("fr") === countryFilter)
      && (!availabilityFilter || athlete.availability.toLocaleLowerCase("fr").includes(availabilityFilter))
      && (!mandateStatus || athlete.mandateStatus === mandateStatus)
      && (!passportCompleteness
        || (passportCompleteness === "complete" ? athlete.passportComplete : !athlete.passportComplete)),
    );
  }, [
    athletes,
    availability,
    club,
    country,
    mandateStatus,
    passportCompleteness,
    position,
    search,
    sport,
  ]);
  const selectedAthlete = athletes.find((athlete) => athlete.athleteIdentityId === athleteIdentityId);

  if (loading) return <div className={styles.loading}>Chargement de l’espace Agent…</div>;
  if (error) return <AgentStatusMessage feedback={agentFeedback(agentPublicMessage(error, "Impossible de charger l’espace Agent."), "error")} />;
  if (!agency) return <AgentStatusMessage feedback={agentFeedback("Agence indisponible.", "error")} />;
  const sportLabel = agency.sports.length === 1 ? agency.sports[0] : "Multisport";
  const agencyInitials = initials(agency.displayName);

  if (mode === "athlete") {
    if (!selectedAthlete) return <AgentStatusMessage feedback={agentFeedback("Athlète introuvable dans ce portefeuille.", "warning")} />;
    return (
      <section className={styles.shell}>
        <div className={`${styles.hero} ${styles.athleteHero}`}>
          <div
            className={styles.heroPortrait}
            style={selectedAthlete.portraitUrl ? { backgroundImage: `url("${selectedAthlete.portraitUrl}")` } : undefined}
            role="img"
            aria-label={`Portrait de ${selectedAthlete.displayName}`}
          >
            {!selectedAthlete.portraitUrl ? initials(selectedAthlete.displayName) : null}
          </div>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>{selectedAthlete.identityKind === "klique" ? "Athlète KLIQUE" : "Athlète externe"}</p>
            <h1 className={styles.title}>{selectedAthlete.displayName}</h1>
            <p className={styles.heroMeta}>{[selectedAthlete.positionDiscipline, selectedAthlete.clubTeam, selectedAthlete.country].filter(Boolean).join(" · ")}</p>
            <p className={styles.subtitle}>{selectedAthlete.availability || "Disponibilité à préciser"}</p>
          </div>
          <div className={styles.heroStatus}>
            <span className={styles.badge}>{selectedAthlete.mandateStatus === "active" ? "Mandat actif" : "Mandat à suivre"}</span>
            <strong>{selectedAthlete.passportComplete ? "Dossier complet" : "Dossier à compléter"}</strong>
          </div>
        </div>
        <div className={styles.grid}>
          <article className={styles.panel}>
            <div className={styles.panelHeader}><h2>Situation sportive</h2></div>
            <div className={styles.profileGrid}>
              <div className={styles.profileItem}><span>Sport</span><strong>{selectedAthlete.sport}</strong></div>
              <div className={styles.profileItem}><span>Club / équipe</span><strong>{selectedAthlete.clubTeam || "À compléter"}</strong></div>
              <div className={styles.profileItem}><span>Poste / discipline</span><strong>{selectedAthlete.positionDiscipline || "À compléter"}</strong></div>
              <div className={styles.profileItem}><span>Échéance sportive / suivi</span><strong>{formatAgentSwissDate(selectedAthlete.nextDeadline)}</strong></div>
              <div className={styles.profileItem}><span>Fin du mandat</span><strong>{formatAgentSwissDate(selectedAthlete.mandateEndsOn ?? null)}</strong></div>
            </div>
          </article>
          <AgentPassportCard
            athleteIdentityId={selectedAthlete.athleteIdentityId}
            athleteName={selectedAthlete.displayName}
            sport={selectedAthlete.sport}
            clubTeam={selectedAthlete.clubTeam}
            positionDiscipline={selectedAthlete.positionDiscipline}
            availability={selectedAthlete.availability}
          />
        </div>
        <AgentAthleteOperations
          athleteIdentityId={selectedAthlete.athleteIdentityId}
          external={selectedAthlete.identityKind === "external"}
          clubTeam={selectedAthlete.clubTeam}
          positionDiscipline={selectedAthlete.positionDiscipline}
          availability={selectedAthlete.availability}
          shortPresentation={selectedAthlete.shortPresentation ?? ""}
        />
      </section>
    );
  }

  return (
    <section className={styles.shell}>
      <div className={styles.hero}>
        <div
          className={`${styles.agencyHeroMark} ${agency.logoUrl ? styles.agencyHeroMarkImage : ""}`}
          style={agency.logoUrl ? { backgroundImage: `url("${agency.logoUrl}")` } : undefined}
          aria-label={`Logo de ${agency.displayName}`}
          role="img"
        >
          {!agency.logoUrl ? agencyInitials : null}
        </div>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>{agency.agencyKind === "independent" ? `Agent indépendant · ${sportLabel}` : `Agence · ${sportLabel}`}</p>
          <h1 className={styles.title}>{agency.displayName}</h1>
          <p className={styles.subtitle}>{agency.presentation}</p>
        </div>
      </div>

      {mode === "dashboard" && dashboard ? (
        <>
          <div className={styles.metrics}>
            <Link href="/agent/portfolio?mandate=active" className={`${styles.metric} ${styles.metricAccent}`}><strong>{dashboard.representedCount}</strong><span>{pluralize(dashboard.representedCount, "Athlète représenté", "Athlètes représentés")}</span></Link>
            <Link href="/agent/portfolio?mandate=requested" className={styles.metric}><strong>{dashboard.pendingMandateCount}</strong><span>{pluralize(dashboard.pendingMandateCount, "Mandat à finaliser", "Mandats à finaliser")}</span></Link>
            <Link href="/agent/portfolio?availability=disponible" className={styles.metric}><strong>{dashboard.availableCount}</strong><span>{pluralize(dashboard.availableCount, "Athlète disponible", "Athlètes disponibles")} prochainement</span></Link>
            <Link href="/agent/portfolio?passport=incomplete" className={styles.metric}><strong>{dashboard.incompleteCount}</strong><span>{pluralize(dashboard.incompleteCount, "Dossier incomplet", "Dossiers incomplets")}</span></Link>
          </div>
          <div className={styles.dashboardUtility}>
            <article className={styles.quotaCard}>
              <div>
                <span>Capacité du portefeuille</span>
                <strong>{dashboard.athleteQuotaUsed} / {agency.athleteQuota ?? "∞"}</strong>
                <small>{dashboard.athleteQuotaAvailable === null ? "Capacité illimitée" : `${dashboard.athleteQuotaAvailable} ${pluralize(dashboard.athleteQuotaAvailable, "place disponible")}`}</small>
              </div>
              <div
                className={styles.quotaGauge}
                style={{ "--quota-value": `${agency.athleteQuota ? Math.min(100, dashboard.athleteQuotaUsed / agency.athleteQuota * 100) : 0}%` } as CSSProperties}
                aria-label={`${dashboard.athleteQuotaUsed} places utilisées`}
              />
            </article>
            <nav className={styles.quickActions} aria-label="Actions rapides">
              <Link href="/agent/portfolio#ajouter-athlete"><UserPlus aria-hidden /><span>Ajouter un athlète</span></Link>
              <Link href="/agent/mandates"><FileText aria-hidden /><span>Nouvelle demande</span></Link>
              <Link href="/agent/portfolio"><UsersRound aria-hidden /><span>Voir le portefeuille</span></Link>
            </nav>
          </div>
          <div className={styles.grid}>
            <article className={styles.panel}>
              <div className={styles.panelHeader}><div><p className={styles.sectionEyebrow}>À traiter</p><h2>Échéances prioritaires</h2></div><Link href="/agent/portfolio">Tout voir</Link></div>
              <div className={styles.deadlineList}>
                {dashboard.upcomingDeadlines.map((deadline) => (
                  <div className={styles.deadlineRow} key={`${deadline.athlete.athleteIdentityId}-${deadline.nature}-${deadline.date}`}>
                    <CalendarClock aria-hidden />
                    <div className={styles.deadlineMeta}>
                      <time>{formatAgentSwissDate(deadline.date)}</time>
                      <span>{deadline.nature === "mandate_end" ? "Fin du mandat" : "Suivi sportif"}</span>
                    </div>
                    <AthleteRow athlete={deadline.athlete} compact />
                  </div>
                ))}
              </div>
            </article>
            <aside className={styles.panel}>
              <div className={styles.panelHeader}><div><p className={styles.sectionEyebrow}>Terrain</p><h2>Performances récentes</h2></div></div>
              {dashboard.recentPerformances.map((performance) => (
                <div className={styles.performanceItem} key={`${performance.athleteIdentityId}-${performance.occurredOn}`}>
                  <time>{formatAgentSwissDate(performance.occurredOn)}</time>
                  <div><strong>{performance.athleteName}</strong><span>{performance.source}</span></div>
                  <p className={styles.muted}>{performance.summary}</p>
                </div>
              ))}
              {dashboard.recentPerformances.length === 0 ? <p className={styles.muted}>Aucune performance vérifiée récemment.</p> : null}
            </aside>
          </div>
          <AgentNotificationCenter />
        </>
      ) : null}

      {mode === "portfolio" ? (
        <>
        <AgentPortfolioActions />
        <article className={styles.panel}>
          <div className={styles.portfolioSearch}>
            <input className={styles.input} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un athlète" aria-label="Rechercher un athlète" />
            <div className={styles.viewToggle}>
              <button type="button" aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")}>Grille</button>
              <button type="button" aria-pressed={viewMode === "table"} onClick={() => setViewMode("table")}>Tableau</button>
            </div>
          </div>
          <details className={styles.filterDisclosure}>
            <summary>
              <span>Filtres avancés</span>
              <span className={styles.filterCount}>
                {[sport, position, club, country, availability, mandateStatus, passportCompleteness].filter(Boolean).length || "Aucun"}
              </span>
            </summary>
            <div className={styles.filterGrid}>
              <select className={styles.select} value={sport} onChange={(event) => setSport(event.target.value)} aria-label="Filtrer par sport">
                <option value="">Tous les sports</option>
                {[...new Set(athletes.map((athlete) => athlete.sport))].map((item) => <option key={item}>{item}</option>)}
              </select>
              <input className={styles.input} value={position} onChange={(event) => setPosition(event.target.value)} placeholder="Poste" aria-label="Filtrer par poste" />
              <input className={styles.input} value={club} onChange={(event) => setClub(event.target.value)} placeholder="Club" aria-label="Filtrer par club" />
              <select className={styles.select} value={country} onChange={(event) => setCountry(event.target.value)} aria-label="Filtrer par pays">
                <option value="">Tous les pays</option>
                {[...new Set(athletes.map((athlete) => athlete.country).filter(Boolean))].map((item) => <option key={item}>{item}</option>)}
              </select>
              <input className={styles.input} value={availability} onChange={(event) => setAvailability(event.target.value)} placeholder="Disponibilité" aria-label="Filtrer par disponibilité" />
              <select className={styles.select} value={mandateStatus} onChange={(event) => setMandateStatus(event.target.value)} aria-label="Filtrer par mandat">
                <option value="">Tous les mandats</option>
                <option value="requested">En attente</option>
                <option value="active">Actif</option>
                <option value="suspended">Suspendu</option>
                <option value="expired">Expiré</option>
                <option value="revoked">Révoqué</option>
              </select>
              <select className={styles.select} value={passportCompleteness} onChange={(event) => setPassportCompleteness(event.target.value)} aria-label="Filtrer par complétude du Passport">
                <option value="">Tous les Passports</option>
                <option value="complete">Complets</option>
                <option value="incomplete">Incomplets</option>
              </select>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setSport("");
                  setPosition("");
                  setClub("");
                  setCountry("");
                  setAvailability("");
                  setMandateStatus("");
                  setPassportCompleteness("");
                }}
              >
                Effacer les filtres
              </button>
            </div>
          </details>
          {viewMode === "grid" ? (
            <div className={styles.athleteGrid}>
              {visibleAthletes.map((athlete) => <AthleteRow key={athlete.athleteIdentityId} athlete={athlete} />)}
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Athlète</th><th>Sport</th><th>Poste</th><th>Club</th><th>Pays</th><th>Mandat</th><th>Passport</th></tr></thead>
                <tbody>
                  {visibleAthletes.map((athlete) => (
                    <tr key={athlete.athleteIdentityId}>
                      <td><Link href={`/agent/portfolio/${athlete.athleteIdentityId}`}>{athlete.displayName}</Link></td>
                      <td>{athlete.sport}</td>
                      <td>{athlete.positionDiscipline || "—"}</td>
                      <td>{athlete.clubTeam || "—"}</td>
                      <td>{athlete.country || "—"}</td>
                      <td>{athlete.mandateStatus || "Aucun"}</td>
                      <td>{athlete.passportComplete ? "Complet" : "Incomplet"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
        </>
      ) : null}

      {mode === "team" ? (
        <article className={styles.panel}>
          <div className={styles.panelHeader}><h2>Collaborateurs</h2><span className={styles.muted}>Permissions composées par agence</span></div>
          <div className={styles.collaboratorList}>
            {collaborators.map((collaborator) => (
              <div className={styles.collaborator} key={collaborator.membershipId}>
                <div><p className={styles.athleteName}>{collaborator.displayName}</p><p className={styles.muted}>{collaborator.email}</p></div>
                <div><div className={styles.role}>{collaborator.role}</div><div className={collaborator.status === "suspended" ? styles.statusSuspended : styles.muted}>{collaborator.status}</div></div>
              </div>
            ))}
          </div>
        </article>
      ) : null}

      {mode === "profile" ? (
        <article className={styles.panel}>
          <div className={styles.panelHeader}><h2>Profil de l’agence</h2><span className={styles.muted}>Lecture du profil opérationnel</span></div>
          <div className={styles.profileGrid}>
            <div className={styles.profileItem}><span>Raison sociale</span><strong>{agency.legalName || agency.displayName}</strong></div>
            <div className={styles.profileItem}><span>Contact</span><strong>{agency.contactEmail}</strong></div>
            <div className={styles.profileItem}><span>Sports</span><strong>{agency.sports.join(", ") || "À compléter"}</strong></div>
            <div className={styles.profileItem}><span>Pays</span><strong>{agency.countries.join(", ") || "À compléter"}</strong></div>
            <div className={styles.profileItem}><span>Site</span><strong>{agency.website || "À compléter"}</strong></div>
            <div className={styles.profileItem}><span>Quota externe</span><strong>{agency.externalAthleteQuota ?? "Non plafonné"}</strong></div>
          </div>
        </article>
      ) : null}
    </section>
  );
}
