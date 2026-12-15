"use client";

import { useEffect, useState } from "react";
import { AthletePassportBasketballPreview } from "@/components/crm/AthletePassportBasketballPreview";
import { AthletePassportBadmintonPreview } from "@/components/crm/AthletePassportBadmintonPreview";
import { AthletePassportFootballPreview } from "@/components/crm/AthletePassportFootballPreview";
import type {
  AthletePassportBasketballStats,
  AthletePassportBadmintonData,
  AthletePassportBadmintonTournament,
  AthletePassportCrmProjectReference,
  AthletePassportFootballData,
  AthletePassportPrivateDto,
} from "@/types/athlete-passport";

type PassportPayload = {
  passport?: AthletePassportPrivateDto | null;
  basketballStats?: AthletePassportBasketballStats[];
  badmintonTournaments?: AthletePassportBadmintonTournament[];
  badmintonData?: AthletePassportBadmintonData;
  footballData?: AthletePassportFootballData | null;
  projectReference?: AthletePassportCrmProjectReference;
  error?: string;
};

const value = (text: string): string => text.trim() || "Non renseigné";

const emptyFootballData: AthletePassportFootballData = {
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

export function AthletePassportSelfCard() {
  const [passport, setPassport] = useState<AthletePassportPrivateDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [basketballStats, setBasketballStats] = useState<AthletePassportBasketballStats[]>([]);
  const [badmintonTournaments, setBadmintonTournaments] = useState<
    AthletePassportBadmintonTournament[]
  >([]);
  const [badmintonData, setBadmintonData] = useState<AthletePassportBadmintonData>({
    rankings: [],
    interclubs: [],
    documentedHonours: [],
  });
  const [footballData, setFootballData] = useState(emptyFootballData);
  const [projectReference, setProjectReference] = useState<AthletePassportCrmProjectReference>({
    objective: "",
    longTerm: "",
    desiredAreas: "",
    heightWeight: "",
    birthDate: "",
  });
  const [viewerOpen, setViewerOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch("/api/athlete/passport", {
          credentials: "include",
          cache: "no-store",
        });
        const payload = await response.json() as PassportPayload;
        if (!response.ok) throw new Error(payload.error || "Impossible de charger ton Player Passport.");
        if (active) {
          setPassport(payload.passport ?? null);
          setBasketballStats(payload.basketballStats ?? []);
          setBadmintonTournaments(payload.badmintonTournaments ?? []);
          setBadmintonData(payload.badmintonData ?? {
            rankings: [],
            interclubs: [],
            documentedHonours: [],
          });
          setFootballData(payload.footballData ?? emptyFootballData);
          if (payload.projectReference) setProjectReference(payload.projectReference);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger ton Player Passport.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <section style={{ maxWidth: "1180px", margin: "1rem auto 0", padding: "1.25rem", borderRadius: "20px", border: "1px solid #e5e7eb", background: "#fff", display: "grid", gap: "1rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", alignItems: "center" }}>
        <div>
          <p style={{ margin: 0, color: "#6b7280", fontSize: "0.76rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em" }}>Player Passport</p>
          <h2 style={{ margin: "0.25rem 0 0", color: "#111827" }}>Mon Player Passport</h2>
        </div>
        <span style={{ borderRadius: "999px", background: "#f3f4f6", color: "#374151", padding: "0.35rem 0.7rem", fontSize: "0.78rem", fontWeight: 800 }}>
          Privé
        </span>
      </header>

      {loading ? <p style={{ margin: 0, color: "#6b7280" }}>Chargement…</p> : null}
      {!loading && error ? <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{error}</p> : null}
      {!loading && !error && !passport ? (
        <p style={{ margin: 0, color: "#4b5563", fontWeight: 700 }}>Ton Passport est en préparation.</p>
      ) : null}
      {!loading && !error && passport ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 120px) minmax(0, 1fr)", gap: "1rem", alignItems: "start" }}>
          {passport.data.portraitUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={passport.data.portraitUrl} alt="" style={{ width: 120, height: 120, borderRadius: "18px", objectFit: "cover" }} />
          ) : <div aria-hidden style={{ width: 120, height: 120, borderRadius: "18px", background: "#f3f4f6" }} />}
          <div style={{ display: "grid", gap: "0.7rem" }}>
            <div>
              <h3 style={{ margin: 0, color: "#111827", fontSize: "1.25rem" }}>{passport.data.athleteName}</h3>
              <p style={{ margin: "0.2rem 0 0", color: "#4b5563" }}>
                {[passport.data.sport, passport.data.positionDiscipline].filter((item) => item.trim()).join(" · ") || "Identité sportive en préparation"}
              </p>
            </div>
            <dl style={{ margin: 0, display: "grid", gap: "0.55rem" }}>
              <div><dt style={{ color: "#6b7280", fontSize: "0.76rem", fontWeight: 800 }}>Club / équipe</dt><dd style={{ margin: "0.1rem 0 0", color: "#111827" }}>{value(passport.data.clubTeam)}</dd></div>
              <div><dt style={{ color: "#6b7280", fontSize: "0.76rem", fontWeight: 800 }}>Présentation</dt><dd style={{ margin: "0.1rem 0 0", color: "#111827", whiteSpace: "pre-wrap" }}>{value(passport.data.shortPresentation)}</dd></div>
            </dl>
            {/\b(?:basket(?:ball)?|badminton|football)\b/i.test(passport.data.sport)
              && !/\b(?:football\s+am[eé]ricain|foot\s+us|futsal)\b/i.test(passport.data.sport) ? (
              <button
                type="button"
                onClick={() => setViewerOpen(true)}
                style={{ justifySelf: "start" }}
              >
                Ouvrir mon Player Passport
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {passport && viewerOpen && /\bbasket(?:ball)?\b/i.test(passport.data.sport) ? (
        <AthletePassportBasketballPreview
          data={passport.data}
          statistics={basketballStats}
          crmReference={projectReference}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
      {passport && viewerOpen && /\bbadminton\b/i.test(passport.data.sport) ? (
        <AthletePassportBadmintonPreview
          data={passport.data}
          tournaments={badmintonTournaments}
          badmintonData={badmintonData}
          crmReference={projectReference}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
      {passport
        && viewerOpen
        && /\bfootball\b/i.test(passport.data.sport)
        && !/\b(?:football\s+am[eé]ricain|foot\s+us|futsal)\b/i.test(passport.data.sport) ? (
          <AthletePassportFootballPreview
            data={passport.data}
            footballData={footballData}
            crmReference={projectReference}
            onClose={() => setViewerOpen(false)}
          />
        ) : null}
    </section>
  );
}
