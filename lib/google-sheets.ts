import { randomUUID } from "crypto";
import { google } from "googleapis";
import path from "path";
import type { Athlete, AthleteUpdate, PublicAthleteDirectoryEntry, PublicAthleteProfile } from "@/types/athlete";
import type { EditorialAthleteProjection } from "@/types/editorial-athlete";
import { isAthleteVisibleToExternalRoles, isPublicDirectoryAthleteStatus, normalizePublicSportLabel } from "@/lib/public-athletes";
import type { NewShooting, Shooting, ShootingUpdate } from "@/types/shooting";
import type { NewMediaLot, MediaLot } from "@/types/media";
import type { CalendarEvent, NewCalendarEvent } from "@/types/calendar";
import type { NewShootingPlanning, PlanningUpdate, ShootingPlanning } from "@/types/planning";
import type { NewShotListItem, ShotListItem, ShotListUpdate } from "@/types/shotlist";
import type { NewPartner, Partner, PartnerUpdate } from "@/types/partner";

const normalize = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");


const stableKey = (value: string) =>
  normalize(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const partnerUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isPartnerUuid = (value: unknown): value is string =>
  typeof value === "string" && partnerUuidPattern.test(value.trim());

export const resolvePartnerReference = (partners: Partner[], value: unknown): Partner | null => {
  const reference = String(value ?? "").trim();
  if (!reference) return null;
  const rowMatch = /^(?:row-)?(\d+)$/.exec(reference);
  const row = rowMatch ? Number(rowMatch[1]) : null;
  const normalizedReference = normalize(reference);
  return partners.find((partner) =>
    partner.id === reference
    || (row !== null && partner.row === row)
    || normalize(partner.name) === normalizedReference
  ) ?? null;
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

const numberValue = (value: unknown, fallback = 0) => {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
};

const boolValue = (value: unknown) =>
  ["oui", "yes", "true", "1", "x", "✓"].includes(normalize(value));

const GHOST_DATE_VALUES = new Set(["30.12.1899", "1899-12-30"]);

const cleanAthleteDateValue = (value: unknown): string => {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "";
  if (GHOST_DATE_VALUES.has(trimmed)) return "";
  return trimmed;
};

const normalizeAdhesionDate = (value: unknown): string => {
  const cleaned = cleanAthleteDateValue(value);
  if (!cleaned) return "";
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(cleaned);
  const europeanMatch = /^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s+.*)?$/.exec(cleaned);
  const parts = isoMatch
    ? { year: Number(isoMatch[1]), month: Number(isoMatch[2]), day: Number(isoMatch[3]) }
    : europeanMatch
      ? { year: Number(europeanMatch[3]), month: Number(europeanMatch[2]), day: Number(europeanMatch[1]) }
      : null;
  if (!parts) return "";
  const parsed = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (parsed.getUTCFullYear() !== parts.year
    || parsed.getUTCMonth() !== parts.month - 1
    || parsed.getUTCDate() !== parts.day) {
    return "";
  }
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
};

const ageFromBirthDate = (value: unknown, today = new Date()): number | undefined => {
  const cleaned = cleanAthleteDateValue(value);
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(cleaned);
  const europeanMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+.*)?$/.exec(cleaned);
  const parts = isoMatch
    ? { year: Number(isoMatch[1]), month: Number(isoMatch[2]), day: Number(isoMatch[3]) }
    : europeanMatch
      ? { year: Number(europeanMatch[3]), month: Number(europeanMatch[2]), day: Number(europeanMatch[1]) }
      : null;
  if (!parts) return undefined;

  const parsed = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (parsed.getUTCFullYear() !== parts.year
    || parsed.getUTCMonth() !== parts.month - 1
    || parsed.getUTCDate() !== parts.day) {
    return undefined;
  }

  const currentYear = today.getUTCFullYear();
  const currentMonth = today.getUTCMonth() + 1;
  const currentDay = today.getUTCDate();
  let age = currentYear - parts.year;
  if (currentMonth < parts.month || (currentMonth === parts.month && currentDay < parts.day)) {
    age -= 1;
  }
  return age >= 0 ? age : undefined;
};

const toneFromCoverage = (coverage: number): Athlete["tone"] => {
  if (coverage >= 75) return "solid";
  if (coverage >= 55) return "correct";
  if (coverage >= 35) return "fragile";
  return "critical";
};

const findColumn = (
  headers: string[],
  candidates: string[],
  fallback: number
) => {
  const normalizedHeaders = headers.map(normalize);
  const index = normalizedHeaders.findIndex((header) =>
    candidates.some((candidate) => header.includes(normalize(candidate)))
  );
  return index >= 0 ? index : fallback;
};

const findColumnExact = (headers: string[], candidate: string, fallback = -1): number => {
  const normalizedCandidate = normalize(candidate);
  const index = headers.map(normalize).findIndex((header) => header === normalizedCandidate);
  return index >= 0 ? index : fallback;
};

type FormEnrichment = {
  name: string;
  rawEmail: string;
  sport: string;
  club: string;
  instagram: string;
  palmares: string;
  objective: string;
  longTerm: string;
  desiredAreas: string;
  heightWeight: string;
  birthDate: string;
  nationality: string;
  position: string;
  competitionPhoto: boolean;
  adhesionDate: string;
};

export type AthleteAdhesionSyncResult = {
  created: number;
  skipped: number;
  errors: Array<{ sourceRow: number; message: string }>;
};

type WeeklyResponseValue = {
  timestamp: string;
  competitionParticipation: string;
  competition: string;
  result: string;
  notableEvent: string;
  notableEventExplanation: string;
  media: string;
  mediaLink: string;
  appointment: string;
  quickContact: string;
  quickContactReason: string;
  contactRequested: boolean;
  firstAppointmentDate: string;
  secondAppointmentDate: string;
  thirdAppointmentDate: string;
};

type MonthlyResponseValue = {
  timestamp: string;
  importantDates: string;
  mainObjective: string;
  plannedNews: string;
  opportunityOrNeed: string;
  momentToCover: string;
  additionalNote: string;
};

type PartnerFormEntry = {
  name: string;
  contact: string;
  email: string;
  phone: string;
  website: string;
  instagram: string;
  description: string;
  benefitType: string;
  benefits: string;
  collaboration: string;
  communicationConsent: string;
  logoUrl: string;
  relationType: string;
  expertKlique: boolean;
  sourceRow: number;
  moderationStatus: "pending" | "approved" | "rejected";
  approvedPartnerRow: number | null;
  moderatedAt: string;
  moderatedBy: string;
  moderationNotes: string;
};

type PartnerFormEntryCore = Omit<
  PartnerFormEntry,
  "sourceRow" | "moderationStatus" | "approvedPartnerRow" | "moderatedAt" | "moderatedBy" | "moderationNotes"
>;

const partnerFormEntryToPartner = (entry: PartnerFormEntryCore): Partner => ({
  row: 0,
  id: stableKey(`${entry.name}-${entry.contact || entry.email || "partner"}`),
  name: entry.name,
  relationType: entry.relationType,
  type: entry.relationType,
  category: "Non renseigne",
  expertKlique: entry.expertKlique,
  contact: entry.contact,
  contactRole: "",
  email: entry.email,
  phone: entry.phone,
  website: entry.website,
  instagram: entry.instagram,
  description: entry.description,
  benefitType: entry.benefitType || undefined,
  benefits: entry.benefits,
  benefitDetails: entry.benefits || undefined,
  collaboration: entry.collaboration || undefined,
  communicationConsent: entry.communicationConsent || undefined,
  logoUrl: entry.logoUrl || undefined,
  notes: "",
  status: "À valider",
  athletes: "",
});

const parseTimestampValue = (value: unknown): number | null => {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;

  const europeanMatch = trimmed.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (europeanMatch) {
    const [, day, month, year, hour = "0", minute = "0", second = "0"] = europeanMatch;
    const parsed = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second)
    );
    return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
  }

  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (isoMatch) {
    const [, year, month, day, hour = "0", minute = "0", second = "0"] = isoMatch;
    const parsed = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second)
    );
    return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
  }

  const parsed = Date.parse(trimmed.replace(" ", "T"));
  return Number.isNaN(parsed) ? null : parsed;
};

const normalizeNameKey = (value: unknown): string =>
  normalize(value)
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(" ");

const isMeaningfulWeeklyAppointment = (value: unknown): boolean => {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) return false;
  if (["non", "aucun", "aucune", "rien", "nothing", "none"].includes(normalized)) return false;
  if (/^(non|aucun|aucune|rien|nothing|none)(\s*[:\-].*)?$/.test(normalized)) return false;
  return true;
};

const normalizeBusinessRelationType = (value: string): "Partenaire" | "Expert" | "Média" => {
  const normalized = normalize(value);
  if (normalized.includes("expert")) return "Expert";
  if (normalized.includes("media")) return "Média";
  if (normalized.includes("partenaire")) return "Partenaire";
  return "Partenaire";
};

const pickRicherText = (current: string, incoming: string): string => {
  const currentText = current.trim();
  const incomingText = incoming.trim();
  if (!currentText) return incomingText;
  if (!incomingText) return currentText;
  return incomingText.length > currentText.length ? incomingText : currentText;
};

const mergePartnerFormEntries = (
  current: PartnerFormEntryCore,
  incoming: PartnerFormEntryCore,
): PartnerFormEntryCore => {
  const currentRelationType = current.relationType.trim();
  const incomingRelationType = incoming.relationType.trim();
  const keepIncomingRelation =
    Boolean(incomingRelationType)
    && (!currentRelationType || normalize(currentRelationType) === "partenaire");

  return {
    name: pickRicherText(current.name, incoming.name),
    contact: pickRicherText(current.contact, incoming.contact),
    email: pickRicherText(current.email, incoming.email),
    phone: pickRicherText(current.phone, incoming.phone),
    website: pickRicherText(current.website, incoming.website),
    instagram: pickRicherText(current.instagram, incoming.instagram),
    description: pickRicherText(current.description, incoming.description),
    benefitType: pickRicherText(current.benefitType, incoming.benefitType),
    benefits: pickRicherText(current.benefits, incoming.benefits),
    collaboration: pickRicherText(current.collaboration, incoming.collaboration),
    communicationConsent: pickRicherText(current.communicationConsent, incoming.communicationConsent),
    logoUrl: pickRicherText(current.logoUrl, incoming.logoUrl),
    relationType: keepIncomingRelation ? incomingRelationType : currentRelationType || incomingRelationType,
    expertKlique: current.expertKlique || incoming.expertKlique,
  };
};

const partnerModerationHeaderNames = {
  moderationStatus: "moderation_status",
  moderatedAt: "moderated_at",
  moderatedBy: "moderated_by",
  moderationNotes: "moderation_notes",
  approvedPartnerRow: "approved_partner_row",
} as const;

const resolvePartnerModerationMap = (headers: string[]) => {
  const normalizedHeaders = headers.map((value) => String(value ?? "").trim());

  const findIndex = (candidate: string): number =>
    normalizedHeaders.findIndex((header) => normalize(header) === normalize(candidate));

  return {
    moderationStatus: findIndex(partnerModerationHeaderNames.moderationStatus),
    moderatedAt: findIndex(partnerModerationHeaderNames.moderatedAt),
    moderatedBy: findIndex(partnerModerationHeaderNames.moderatedBy),
    moderationNotes: findIndex(partnerModerationHeaderNames.moderationNotes),
    approvedPartnerRow: findIndex(partnerModerationHeaderNames.approvedPartnerRow),
  };
};

const ensurePartnerModerationColumns = async (
  sheets: ReturnType<typeof google.sheets>,
  spreadsheetId: string,
): Promise<{ columnMap: ReturnType<typeof resolvePartnerModerationMap> }> => {
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "'Forms_Partenaires_Responses'!A1:Z1",
  });

  const headers = ((response.data.values ?? [])[0] ?? []).map((value) => String(value ?? ""));
  const missingHeaders = Object.values(partnerModerationHeaderNames).filter(
    (header) => !headers.some((entry) => normalize(entry) === normalize(header)),
  );

  if (missingHeaders.length === 0) {
    return { columnMap: resolvePartnerModerationMap(headers) };
  }

  const nextHeaders = [...headers, ...missingHeaders];
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: "'Forms_Partenaires_Responses'!A1:Z1",
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [nextHeaders] },
  });

  return { columnMap: resolvePartnerModerationMap(nextHeaders) };
};

const toLetters = (columnNumber: number): string => {
  let result = "";
  let current = columnNumber;

  while (current > 0) {
    const remainder = (current - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    current = Math.floor((current - 1) / 26);
  }

  return result;
};

export async function getPartnerVisibilityBuckets(): Promise<{
  approved: Partner[];
  pending: Partner[];
  rejected: Partner[];
  hidden: Partner[];
}> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();

  const approved = await getEcosystemPartnersFrom06Partenaires();
  const formEntries = await buildPartnerFormEntries(sheets, spreadsheetId);

  const approvedKeys = new Set<string>();
  for (const partner of approved) {
    const emailKey = normalize(partner.email);
    if (emailKey) approvedKeys.add(`email:${emailKey}`);
    const identityKey = normalizeNameKey([partner.name, partner.contact].filter(Boolean).join(" "));
    if (identityKey) approvedKeys.add(`identity:${identityKey}`);
  }

  const pending: Partner[] = [];
  for (const entry of formEntries) {
    const emailKey = normalize(entry.email);
    const identityKey = normalizeNameKey([entry.name, entry.contact].filter(Boolean).join(" "));
    const duplicateByEmail = emailKey && approvedKeys.has(`email:${emailKey}`);
    const duplicateByIdentity = identityKey && approvedKeys.has(`identity:${identityKey}`);

    if (duplicateByEmail || duplicateByIdentity) {
      continue;
    }

    pending.push({
      row: 0,
      id: stableKey(`${entry.name}-${entry.contact || entry.email || "partner"}`),
      name: entry.name,
      relationType: entry.relationType,
      type: entry.relationType,
      category: "Non renseigne",
      expertKlique: entry.expertKlique,
      contact: entry.contact,
      contactRole: "",
      email: entry.email,
      phone: entry.phone,
      website: entry.website,
      instagram: entry.instagram,
      description: entry.description,
      benefitType: entry.benefitType || undefined,
      benefits: entry.benefits,
      benefitDetails: entry.benefits || undefined,
      collaboration: entry.collaboration || undefined,
      communicationConsent: entry.communicationConsent || undefined,
      logoUrl: entry.logoUrl || undefined,
      notes: "",
      status: "À valider",
      athletes: "",
      sourceRow: entry.sourceRow,
      moderationStatus: entry.moderationStatus || "pending",
    } as Partner & { sourceRow: number; moderationStatus: string });
  }

  return {
    approved,
    pending,
    rejected: [],
    hidden: [],
  };
}

async function buildPartnerFormEntries(
  sheets: ReturnType<typeof google.sheets>,
  spreadsheetId: string
): Promise<PartnerFormEntry[]> {
  const byKey = new Map<string, PartnerFormEntryCore>();

  const exactHeader = (headers: string[], candidates: string[]): number => {
    const normalizedHeaders = headers.map(normalize);
    for (const candidate of candidates) {
      const normalizedCandidate = normalize(candidate);
      const index = normalizedHeaders.findIndex((header) => header === normalizedCandidate);
      if (index >= 0) return index;
    }
    return -1;
  };

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "'Forms_Partenaires_Responses'!A1:Z500",
    });

    const rows = (res.data.values ?? []) as string[][];
    if (rows.length < 2) return [];

    const headers = rows[0].map(String);
    const moderationColumns = resolvePartnerModerationMap(headers);
    const col = {
      structureName: exactHeader(headers, ["Nom de l'entreprise"]),
      contactName: exactHeader(headers, ["Personne de contact"]),
      email: exactHeader(headers, ["E-mail de contact"]),
      phone: exactHeader(headers, ["Téléphone"]),
      website: exactHeader(headers, ["Site internet"]),
      instagram: exactHeader(headers, ["Instagram"]),
      description: exactHeader(headers, ["Présentez votre activité en quelques mots / lignes"]),
      benefitType: exactHeader(headers, ["Quels avantages souhaiteriez-vous proposer aux membres Klique (la liste est évolutive) ?"]),
      benefits: exactHeader(headers, ["Merci de préciser les détails des avantages sélectionnés (% de réduction, nature de l'offre / cadeau /produits à tester / etc.)"]),
      collaboration: exactHeader(headers, ["Quels types de collaborations vous intéressent pour votre entreprise (la liste est évolutive) ?"]),
      communicationConsent: exactHeader(headers, ["Communication - Acceptez-vous que Klique utilise votre logo et vos visuels pour présenter le partenariat ?"]),
      logoUrl: exactHeader(headers, ["Logo - Disposez-vous d'un logo HD pour la communication de Klique ?"]),
    } as const;

    if (Object.values(col).some((index) => index < 0)) {
      return [];
    }

    const rowValue = (row: unknown[], index: number): string => String(row[index] ?? "").trim();

    for (const [index, row] of rows.slice(1).entries()) {
      const structureName = rowValue(row, col.structureName);
      const contactName = rowValue(row, col.contactName);
      const rawEmail = rowValue(row, col.email);

      const normalizedEmail = normalize(rawEmail);
      const normalizedIdentity = normalizeNameKey([structureName, contactName].filter(Boolean).join(" "));
      const key = normalizedEmail || normalizedIdentity;
      if (!key) continue;

      const sourceRow = index + 2;
      const rawModerationStatus = rowValue(row, moderationColumns.moderationStatus);
      const moderationStatus = rawModerationStatus || "pending";
      const normalizedApprovedPartnerRow = rowValue(row, moderationColumns.approvedPartnerRow);
      const candidate = {
        name: structureName || contactName || rawEmail || "Nouvelle structure",
        contact: contactName,
        email: rawEmail,
        phone: rowValue(row, col.phone),
        website: rowValue(row, col.website),
        instagram: rowValue(row, col.instagram),
        description: rowValue(row, col.description),
        benefitType: rowValue(row, col.benefitType),
        benefits: rowValue(row, col.benefits),
        collaboration: rowValue(row, col.collaboration),
        communicationConsent: rowValue(row, col.communicationConsent),
        logoUrl: rowValue(row, col.logoUrl),
        relationType: "Partenaire",
        expertKlique: false,
        moderationStatus,
        sourceRow,
        approvedPartnerRow: normalizedApprovedPartnerRow ? Number(normalizedApprovedPartnerRow) || null : null,
        moderatedAt: rowValue(row, moderationColumns.moderatedAt),
        moderatedBy: rowValue(row, moderationColumns.moderatedBy),
        moderationNotes: rowValue(row, moderationColumns.moderationNotes),
      } as PartnerFormEntry & { moderationStatus: string; sourceRow: number; approvedPartnerRow?: number | null; moderatedAt?: string; moderatedBy?: string; moderationNotes?: string };

      const existing = byKey.get(key);
      byKey.set(key, existing ? mergePartnerFormEntries(existing, candidate) : candidate);
    }

    const mergedEntries = Array.from(byKey.values()) as Array<PartnerFormEntry & { moderationStatus: string; sourceRow: number; approvedPartnerRow?: number | null; moderatedAt?: string; moderatedBy?: string; moderationNotes?: string }>;
    return mergedEntries.map((entry) => ({
      ...entry,
      moderationStatus: entry.moderationStatus || "pending",
      sourceRow: entry.sourceRow,
    }));
  } catch (error) {
    console.error("Erreur lecture formulaires partenaires :", error);
    return [];
  }
}

const shouldReplaceWeeklyResponse = (current: string | undefined, candidate: string): boolean => {
  if (!current) return true;
  const currentTime = parseTimestampValue(current);
  const candidateTime = parseTimestampValue(candidate);
  if (currentTime == null || candidateTime == null) {
    return candidate.localeCompare(current) > 0;
  }
  return candidateTime >= currentTime;
};

const formAdhesionColumns = (headers: string[]) => ({
  email:            findColumn(headers, ["email", "adresse e-mail", "adresse mail"], 1),
  name:             findColumn(headers, ["nom complet", "prénom et nom", "nom et prénom", "name", "nom"], -1),
  phone:            findColumn(headers, ["numéro de téléphone", "numero de telephone", "téléphone", "telephone", "tel"], -1),
  instagram:        findColumn(headers, ["compte instagram", "instagram"], -1),
  sport:            findColumn(headers, ["sport pratiqué", "sport pratique", "sport", "discipline"], -1),
  club:             findColumn(headers, ["club actuel", "club", "équipe", "equipe"], -1),
  palmares:         findColumn(headers, ["palmares", "palmarès (si disponible)", "palmares (si disponible)"], -1),
  objective:        findColumn(headers, ["court terme"], -1),
  longTerm:         findColumn(headers, ["long terme"], -1),
  desiredAreas:     findColumn(headers, ["domaine", "klique développe", "klique developpe"], -1),
  heightWeight:     findColumn(headers, ["taille", "poids", "taille / poids"], -1),
  birthDate:        findColumn(headers, ["naissance", "date de naissance"], -1),
  nationality:      findColumn(headers, ["nationalite", "nationalité"], -1),
  position:         findColumn(headers, ["position", "specialite", "spécialité", "specialité"], -1),
  competitionPhoto: findColumn(headers, ["photo de competition", "photo de compétition", "photo disponible"], -1),
  adhesionDate:     findColumn(headers, ["horodateur", "timestamp", "date d'envoi"], 0),
});

async function buildFormAdhesionMap(
  sheets: ReturnType<typeof google.sheets>,
  spreadsheetId: string
): Promise<Map<string, FormEnrichment>> {
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "'Forms_Adhesion_Responses'!A1:Z500",
    });
    const rows = res.data.values ?? [];
    if (rows.length < 2) return new Map();
    const col = formAdhesionColumns(rows[0].map(String));
    const map = new Map<string, FormEnrichment>();
    for (const row of rows.slice(1)) {
      const rawEmail = String(row[col.email] ?? "").trim();
      const rawName = col.name >= 0 ? String(row[col.name] ?? "").trim() : "";
      const normalizedEmail = normalize(rawEmail);
      const normalizedName = normalizeNameKey(rawName);
      if (!normalizedEmail && !normalizedName) continue;

      const entry: FormEnrichment = {
        name: rawName,
        rawEmail,
        sport:            col.sport            >= 0 ? String(row[col.sport]            ?? "") : "",
        club:             col.club             >= 0 ? String(row[col.club]             ?? "") : "",
        instagram:        col.instagram        >= 0 ? String(row[col.instagram]        ?? "") : "",
        palmares:         col.palmares         >= 0 ? String(row[col.palmares]         ?? "") : "",
        objective:        col.objective        >= 0 ? String(row[col.objective]        ?? "") : "",
        longTerm:         col.longTerm         >= 0 ? String(row[col.longTerm]         ?? "") : "",
        desiredAreas:     col.desiredAreas     >= 0 ? String(row[col.desiredAreas]     ?? "") : "",
        heightWeight:     col.heightWeight     >= 0 ? String(row[col.heightWeight]     ?? "") : "",
        birthDate:        col.birthDate        >= 0 ? String(row[col.birthDate]        ?? "") : "",
        nationality:      col.nationality      >= 0 ? String(row[col.nationality]      ?? "") : "",
        position:         col.position         >= 0 ? String(row[col.position]         ?? "") : "",
        competitionPhoto: col.competitionPhoto >= 0 ? boolValue(row[col.competitionPhoto]) : false,
        adhesionDate:     col.adhesionDate     >= 0 ? normalizeAdhesionDate(row[col.adhesionDate]) : "",
      };

      const existingEntry = [normalizedEmail, normalizedName]
        .filter(Boolean)
        .map((key) => map.get(key))
        .find(Boolean);
      if (existingEntry) {
        continue;
      }

      if (normalizedEmail) {
        map.set(normalizedEmail, entry);
      }
      if (normalizedName) {
        map.set(normalizedName, entry);
      }
    }
    return map;
  } catch (error) {
    console.error("Erreur lecture Form adhésion :", error);
    return new Map();
  }
}

async function buildWeeklyResponsesMap(
  sheets: ReturnType<typeof google.sheets>,
  spreadsheetId: string,
  days?: number,
): Promise<Map<string, WeeklyResponseValue>> {
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "'Forms_Hebdo_Responses'!A:Z",
    });
    const rows = res.data.values ?? [];
    if (rows.length < 2) return new Map();
    const now = Date.now();
    const oldestAcceptedTimestamp = days === undefined ? null : now - days * 24 * 60 * 60 * 1000;

    const headers = rows[0].map(String);
    const timestampColumn = findColumn(headers, ["horodateur", "timestamp", "date"], 0);
    const emailColumn = findColumn(headers, ["email", "adresse e-mail", "adresse mail"], -1);
    const nameColumn = findColumn(headers, ["nom et prénom", "nom et prenom", "name", "nom"], 2);
    const competitionParticipationColumn = findColumnExact(
      headers,
      "As-tu participé cette semaine à une compétition, un match ou un tournoi?",
    );
    const competitionColumn = findColumn(
      headers,
      ["si oui, lequel?", "si oui, lequel ?", "quelle compétition", "quelle competition", "compétition cette semaine", "competition cette semaine"],
      -1,
    );
    const resultColumn = findColumn(
      headers,
      ["quel(s) résultat(s) as-tu obtenu(s) ?", "quel(s) resultat(s) as-tu obtenu(s) ?", "quel résultat", "quel resultat", "résultat obtenu", "resultat obtenu"],
      -1,
    );
    const notableEventColumn = findColumn(
      headers,
      ["as-tu vécu récemment l’un des événements", "as-tu vécu récemment l'un des événements", "as-tu vécu récemment", "événement ou actualité marquante", "evenement ou actualite marquante", "actualité marquante", "actualite marquante", "événement marquant", "evenement marquant"],
      5,
    );
    const notableEventExplanationColumn = findColumn(
      headers,
      ["explique-nous cette actualité en quelques mots", "explique-nous cette actualite en quelques mots", "cette actualité en quelques mots", "cette actualite en quelques mots", "expliquer cet événement", "expliquer cet evenement", "expliquer cette actualité", "expliquer cette actualite", "nous en dire plus"],
      6,
    );
    const mediaColumn = findColumn(
      headers,
      ["photos ou vidéos", "photos ou videos", "photos et vidéos", "photos et videos", "photos/vidéos", "photos/videos", "médias disponibles", "medias disponibles"],
      -1,
    );
    const mediaLinkColumn = findColumn(
      headers,
      ["lien vers les résultats, un article ou une publication", "lien vers les resultats, un article ou une publication", "lien vers les photos", "lien vers les vidéos", "lien vers les videos", "lien disponible", "lien média", "lien media"],
      -1,
    );
    const importantAppointmentsColumn = findColumn(
      headers,
      [
        "rendez-vous importants cette semaine",
        "rendez vous importants cette semaine",
        "rendez-vous important cette semaine",
        "rendez vous important cette semaine",
        "rendez-vous cette semaine",
      ],
      -1,
    );
    const quickContactColumn = findColumn(
      headers,
      ["besoin d'un contact rapide", "besoin d’un contact rapide", "contacte rapidement", "contacter rapidement", "contact rapide"],
      -1,
    );
    const quickContactReasonColumn = findColumn(
      headers,
      ["si oui, pourquoi ?", "si oui, pourquoi?", "raison du contact", "raison de ce contact", "pour quelle raison", "pourquoi souhaites-tu être contacté", "pourquoi souhaites-tu etre contacte"],
      -1,
    );
    const firstAppointmentDateColumn = findColumnExact(
      headers,
      "Date du premier rendez-vous important de la semaine",
    );
    const secondAppointmentDateColumn = findColumnExact(
      headers,
      "Date du deuxième (éventuel) rendez-vous important de la semaine",
    );
    const thirdAppointmentDateColumn = findColumnExact(
      headers,
      "Date du troisième (éventuel) rendez-vous important de la semaine",
    );

    const weeklyResponses = new Map<string, WeeklyResponseValue>();
    for (const row of rows.slice(1)) {
      const timestamp = String(row[timestampColumn] ?? "").trim();
      if (!timestamp) continue;
      const timestampValue = parseTimestampValue(timestamp);
      if (oldestAcceptedTimestamp !== null && (timestampValue === null || timestampValue < oldestAcceptedTimestamp || timestampValue > now)) continue;

      const readResponse = (column: number): string => column >= 0 ? String(row[column] ?? "").trim() : "";
      const rawAppointment = readResponse(importantAppointmentsColumn);
      const appointment = isMeaningfulWeeklyAppointment(rawAppointment) ? rawAppointment : "";
      const quickContact = readResponse(quickContactColumn);
      const email = emailColumn >= 0 ? normalize(String(row[emailColumn] ?? "")) : "";
      const name = nameColumn >= 0 ? normalizeNameKey(String(row[nameColumn] ?? "")) : "";
      const keys = email ? [email, name].filter(Boolean) : [name].filter(Boolean);
      if (!keys.length) continue;

      const weeklyResponse: WeeklyResponseValue = {
        timestamp,
        competitionParticipation: readResponse(competitionParticipationColumn),
        competition: readResponse(competitionColumn),
        result: readResponse(resultColumn),
        notableEvent: readResponse(notableEventColumn),
        notableEventExplanation: readResponse(notableEventExplanationColumn),
        media: readResponse(mediaColumn),
        mediaLink: readResponse(mediaLinkColumn),
        appointment,
        quickContact,
        quickContactReason: readResponse(quickContactReasonColumn),
        contactRequested: boolValue(quickContact) || normalize(quickContact).startsWith("oui"),
        firstAppointmentDate: readResponse(firstAppointmentDateColumn),
        secondAppointmentDate: readResponse(secondAppointmentDateColumn),
        thirdAppointmentDate: readResponse(thirdAppointmentDateColumn),
      };

      for (const key of keys) {
        const current = weeklyResponses.get(key);
        if (!current || shouldReplaceWeeklyResponse(current.timestamp, timestamp)) {
          weeklyResponses.set(key, weeklyResponse);
        }
      }
    }

    return weeklyResponses;
  } catch (error) {
    console.error("Erreur lecture Forms_Hebdo_Responses :", error);
    return new Map();
  }
}

async function buildMonthlyResponsesMap(
  sheets: ReturnType<typeof google.sheets>,
  spreadsheetId: string,
  days?: number,
): Promise<Map<string, MonthlyResponseValue>> {
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "'Forms_Mensuel_Responses'!A:H",
    });
    const rows = res.data.values ?? [];
    if (rows.length < 2) return new Map();
    const now = Date.now();
    const oldestAcceptedTimestamp = days === undefined ? null : now - days * 24 * 60 * 60 * 1000;

    const timestampColumn = 0;
    const nameColumn = 1;
    const importantDatesColumn = 2;
    const mainObjectiveColumn = 3;
    const plannedNewsColumn = 4;
    const opportunityOrNeedColumn = 5;
    const momentToCoverColumn = 6;
    const additionalNoteColumn = 7;

    const monthlyResponses = new Map<string, MonthlyResponseValue>();
    for (const row of rows.slice(1)) {
      const timestamp = String(row[timestampColumn] ?? "").trim();
      if (!timestamp) continue;
      const timestampValue = parseTimestampValue(timestamp);
      if (oldestAcceptedTimestamp !== null && (timestampValue === null || timestampValue < oldestAcceptedTimestamp || timestampValue > now)) continue;

      const name = nameColumn >= 0 ? normalizeNameKey(String(row[nameColumn] ?? "")) : "";
      if (!name) continue;

      const readResponse = (column: number): string => column >= 0 ? String(row[column] ?? "").trim() : "";
      const monthlyResponse: MonthlyResponseValue = {
        timestamp,
        importantDates: readResponse(importantDatesColumn),
        mainObjective: readResponse(mainObjectiveColumn),
        plannedNews: readResponse(plannedNewsColumn),
        opportunityOrNeed: readResponse(opportunityOrNeedColumn),
        momentToCover: readResponse(momentToCoverColumn),
        additionalNote: readResponse(additionalNoteColumn),
      };

      const current = monthlyResponses.get(name);
      if (!current || shouldReplaceWeeklyResponse(current.timestamp, timestamp)) {
        monthlyResponses.set(name, monthlyResponse);
      }
    }

    return monthlyResponses;
  } catch (error) {
    console.error("Erreur lecture Forms_Mensuel_Responses :", error);
    return new Map();
  }
}

const athleteColumns = (headers: string[]) => ({
  athleteId: findColumn(headers, ["athleteid", "athlete id", "id athlete", "id athlète", "identifiant athlete", "identifiant athlète"], -1),
  profilePortraitUrl: findColumn(headers, ["profileportraiturl", "profile portrait url", "portrait url", "photo profil url", "photo de profil url"], -1),
  kliqueArrivalVisualUrl: findColumn(headers, ["kliquearrivalvisualurl", "klique arrival visual url", "arrival visual url", "visuel arrivee klique url", "visuel arrivée klique url"], -1),
  profilePortraitScale: findColumn(headers, ["profileportraitscale", "profile portrait scale", "portrait scale"], -1),
  profilePortraitX: findColumn(headers, ["profileportraitx", "profile portrait x", "portrait x"], -1),
  profilePortraitY: findColumn(headers, ["profileportraity", "profile portrait y", "portrait y"], -1),
  name: findColumn(headers, ["nom", "athlete"], 0),
  sport: findColumn(headers, ["sport"], 1),
  club: findColumn(headers, ["club"], 2),
  instagram: findColumn(headers, ["instagram"], 3),
  phone: findColumn(headers, ["telephone", "tel"], 4),
  email: findColumn(headers, ["email", "e-mail"], 5),
  status: findColumn(headers, ["statut"], 6),
  nextContact: findColumn(headers, ["prochain contact"], 7),
  notes: findColumn(headers, ["notes"], 8),
  palmares: findColumn(headers, ["palmarès", "palmares"], 9),
  objective: findColumn(headers, ["objectif court", "objectif actuel"], 10),
  longTerm: findColumn(headers, ["objectif long"], 11),
  desiredAreas: findColumn(headers, ["domaines souhaités", "domaines desires"], 12),
  lastContact: findColumn(headers, ["dernier contact"], 13),
  nextAction: findColumn(headers, ["prochaine action"], 14),
  followUpNotes: findColumn(headers, ["notes de suivi", "suivi"], 15),
  lastResponseMonthly: findColumn(headers, ["derniere réponse mensuelle", "derniere reponse mensuelle"], 16),
  lastResponseWeekly: findColumn(headers, ["derniere réponse hebdo", "derniere reponse hebdo"], 17),
  lastPublication: findColumn(headers, ["dernière publication", "derniere publication"], 18),
  titlesOfMonth: findColumn(headers, ["titres Athlète du mois", "titres athlete du mois"], 19),
  analysisItems: findColumn(headers, ["éléments à analyser", "elements a analyser"], 20),
  plannedContents: findColumn(headers, ["contenus planifiés", "contenus planifies"], 21),
  lastPost: findColumn(headers, ["dernier post"], 22),
  lastStory: findColumn(headers, ["dernière story", "derniere story"], 23),
  daysWithoutVisibility: findColumn(headers, ["jours sans visibilité", "jours sans visibilite"], 24),
  lastShoot: findColumn(headers, ["dernier shooting", "derniere seance"], 25),
  media: findColumn(headers, ["medias", "photos", "fichiers"], 26),
  premium: findColumn(headers, ["premium"], 27),
  coverage: findColumn(headers, ["couverture", "score media"], 28),
});

const athleteSheetRange = "'02_Athlètes'!A3:AI200";
const athleteSheetHeaderRange = "'02_Athlètes'!A3:AI3";
const athleteSheetAppendRange = "'02_Athlètes'!A:AI";
const athleteAdhesionSyncAppendRange = "'02_Athlètes'!A:G";

export async function getPublicAthleteDirectoryFromGoogleSheets(): Promise<PublicAthleteDirectoryEntry[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: athleteSheetRange,
  });
  const rows = response.data.values ?? [];
  if (rows.length < 2) return [];

  const headers = rows[0].map(String);
  const column = athleteColumns(headers);
  const publicNameColumn = findColumn(headers, ["nom public", "nom affiche", "nom affiché"], column.name);
  const publicCityColumn = findColumn(headers, ["ville publique", "ville public"], -1);
  const publicCountryColumn = findColumn(headers, ["pays public", "pays publique"], -1);
  const publicPresentationColumn = findColumn(headers, ["presentation publique", "présentation publique", "bio publique"], -1);
  const read = (row: unknown[], index: number): string => index >= 0 ? String(row[index] ?? "").trim() : "";

  return rows
    .slice(1)
    .filter((row) => isPublicDirectoryAthleteStatus(row[column.status]))
    .map((row) => {
      const name = read(row, publicNameColumn);
      return {
        athleteId: resolveAthleteIdentifier(row[column.athleteId], name),
        name,
        sport: read(row, column.sport),
        club: read(row, column.club),
        city: read(row, publicCityColumn),
        country: read(row, publicCountryColumn),
        portraitUrl: read(row, column.profilePortraitUrl),
        presentation: read(row, publicPresentationColumn),
      };
    })
    .filter((athlete) => Boolean(athlete.athleteId && athlete.name) && isAthleteVisibleToExternalRoles(athlete.athleteId));
}

export async function getPublicAthleteProfileFromGoogleSheets(
  requestedAthleteId: string,
): Promise<Omit<PublicAthleteProfile, "distinctions"> | null> {
  const athleteId = requestedAthleteId.trim();
  if (!athleteId || !isAthleteVisibleToExternalRoles(athleteId)) return null;

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();
  const [response, formMap] = await Promise.all([
    sheets.spreadsheets.values.get({
      spreadsheetId,
      range: athleteSheetRange,
    }),
    buildFormAdhesionMap(sheets, spreadsheetId),
  ]);
  const rows = response.data.values ?? [];
  if (rows.length < 2) return null;

  const headers = rows[0].map(String);
  const normalizedHeaders = headers.map(normalize);
  const column = athleteColumns(headers);
  const publicColumn = (candidates: string[]): number => {
    const normalizedCandidates = candidates.map(normalize);
    return normalizedHeaders.findIndex((header) => normalizedCandidates.includes(header));
  };
  const publicNameColumn = publicColumn(["nom public", "nom affiche", "nom affiché"]);
  const publicCityColumn = publicColumn(["ville publique", "ville public"]);
  const publicCountryColumn = publicColumn(["pays public", "pays publique"]);
  const publicPresentationColumn = publicColumn(["presentation publique", "présentation publique", "bio publique"]);
  const publicJourneyColumn = publicColumn(["parcours sportif public", "parcours public"]);
  const publicGoalsColumn = publicColumn(["objectifs sportifs publics", "objectifs sportifs publics", "objectifs publics"]);
  const socialColumns = [
    { label: "Instagram", column: publicColumn(["instagram public", "lien instagram public"]) },
    { label: "TikTok", column: publicColumn(["tiktok public", "lien tiktok public"]) },
    { label: "YouTube", column: publicColumn(["youtube public", "lien youtube public"]) },
    { label: "Site web", column: publicColumn(["site public", "site web public"]) },
  ];
  const read = (row: unknown[], index: number): string => index >= 0 ? String(row[index] ?? "").trim() : "";

  const row = rows.slice(1).find((candidate) => {
    if (!isPublicDirectoryAthleteStatus(candidate[column.status])) return false;
    const sourceName = read(candidate, publicNameColumn >= 0 ? publicNameColumn : column.name);
    return resolveAthleteIdentifier(candidate[column.athleteId], sourceName) === athleteId;
  });
  if (!row) return null;

  const name = read(row, publicNameColumn >= 0 ? publicNameColumn : column.name);
  const sourceName = read(row, column.name);
  const athleteEmail = normalize(read(row, column.email));
  const form = formMap.get(athleteEmail) ?? formMap.get(normalizeNameKey(sourceName));
  const sport = read(row, column.sport) || form?.sport.trim() || "";
  const club = read(row, column.club) || form?.club.trim() || "";
  const publicSocialLinks = socialColumns
    .map(({ label, column: socialColumn }) => ({ label, url: read(row, socialColumn) }))
    .filter((link) => Boolean(link.url));
  const socialLinks = publicSocialLinks.some((link) => link.label === "Instagram") || !form?.instagram.trim()
    ? publicSocialLinks
    : [{ label: "Instagram", url: form.instagram.trim() }, ...publicSocialLinks];
  const age = ageFromBirthDate(form?.birthDate);
  const nationality = form?.nationality.trim() ?? "";
  const position = form?.position.trim() ?? "";
  const palmares = form?.palmares.trim() ?? "";
  const shortTermGoals = form?.objective.trim() ?? "";
  const longTermGoals = form?.longTerm.trim() ?? "";

  return {
    name,
    sport: normalizePublicSportLabel(sport),
    club,
    ...(age !== undefined ? { age } : {}),
    ...(nationality ? { nationality } : {}),
    ...(position ? { position } : {}),
    ...(palmares ? { palmares } : {}),
    ...(shortTermGoals ? { shortTermGoals } : {}),
    ...(longTermGoals ? { longTermGoals } : {}),
    city: read(row, publicCityColumn),
    country: read(row, publicCountryColumn),
    portraitUrl: read(row, column.profilePortraitUrl),
    presentation: read(row, publicPresentationColumn),
    journey: read(row, publicJourneyColumn),
    goals: read(row, publicGoalsColumn),
    socialLinks,
  };
}

const splitEditorialPublicValues = (value: string): string[] =>
  value
    .split(/\r?\n|;/)
    .map((item) => item.trim())
    .filter(Boolean);

export async function getEditorialAthleteProjectionFromGoogleSheets(
  requestedAthleteId: string,
  role: "admin" | "media",
): Promise<EditorialAthleteProjection | null> {
  const athleteId = requestedAthleteId.trim();
  if (!athleteId) return null;
  if (role === "media" && !isAthleteVisibleToExternalRoles(athleteId)) return null;

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: athleteSheetRange,
  });
  const rows = response.data.values ?? [];
  if (rows.length < 2) return null;

  const headers = rows[0].map(String);
  const normalizedHeaders = headers.map(normalize);
  const column = athleteColumns(headers);
  const publicColumn = (candidates: string[]): number => {
    const normalizedCandidates = candidates.map(normalize);
    return normalizedHeaders.findIndex((header) => normalizedCandidates.includes(header));
  };
  const publicNameColumn = publicColumn(["nom public", "nom affiche", "nom affiché"]);
  const publicPositionColumn = publicColumn(["poste public", "position publique", "discipline publique"]);
  const publicBiographyColumn = publicColumn(["presentation publique", "présentation publique", "bio publique"]);
  const publicPalmaresColumn = publicColumn(["palmares public", "palmarès public"]);
  const publicObjectivesColumn = publicColumn([
    "objectifs communication autorises",
    "objectifs communication autorisés",
    "objectifs publics",
  ]);
  const publishedFactsColumn = publicColumn([
    "faits medias valides",
    "faits médias validés",
    "faits publics",
  ]);
  const read = (row: unknown[], index: number): string =>
    index >= 0 ? String(row[index] ?? "").trim() : "";

  const row = rows.slice(1).find((candidate) => {
    const internalName = read(candidate, column.name);
    const publicName = read(candidate, publicNameColumn);
    const resolvedId = resolveAthleteIdentifier(candidate[column.athleteId], publicName || internalName);
    if (resolvedId !== athleteId) return false;
    return role === "admin" || isPublicDirectoryAthleteStatus(candidate[column.status]);
  });
  if (!row) return null;

  const internalName = read(row, column.name);
  const publicName = read(row, publicNameColumn);
  const displayName = publicName || internalName;
  if (!displayName) return null;

  const biography = read(row, publicBiographyColumn);
  const palmares = read(row, publicPalmaresColumn);
  const position = read(row, publicPositionColumn);

  return {
    id: athleteId,
    displayName,
    sport: read(row, column.sport) || undefined,
    club: read(row, column.club) || undefined,
    position: position || undefined,
    biography: biography || undefined,
    palmares: palmares || undefined,
    communicationObjectives: splitEditorialPublicValues(read(row, publicObjectivesColumn)),
    publishedFacts: splitEditorialPublicValues(read(row, publishedFactsColumn)),
  };
}

const getAthleteRowLength = (column: ReturnType<typeof athleteColumns>): number => {
  const maxIndex = Math.max(...Object.values(column));
  return Math.max(29, maxIndex + 1);
};

const resolveAthleteIdentifier = (explicitAthleteId: unknown, name: string): string => {
  const normalizedExplicit = normalize(explicitAthleteId);
  if (normalizedExplicit) {
    return normalizedExplicit;
  }
  return stableKey(name);
};

const readOptionalSheetValue = (row: unknown[], columnIndex: number): string | undefined => {
  if (columnIndex < 0) return undefined;
  const text = String(row[columnIndex] ?? "").trim();
  return text || undefined;
};

const readPortraitNumber = (row: unknown[], columnIndex: number, fallback: number): number => {
  const raw = readOptionalSheetValue(row, columnIndex);
  if (!raw) return fallback;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
};

type ServiceAccountCredentials = {
  client_email: string;
  private_key: string;
  project_id?: string;
};

const parseServiceAccountCredentials = (): ServiceAccountCredentials | null => {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON invalide: JSON non parsable.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON invalide: objet attendu.");
  }

  const typed = parsed as Record<string, unknown>;
  const clientEmail = String(typed.client_email ?? "").trim();
  const privateKeyRaw = String(typed.private_key ?? "").trim();
  const projectId = String(typed.project_id ?? "").trim() || undefined;
  const privateKey = privateKeyRaw.replace(/\\n/g, "\n");

  if (!clientEmail || !privateKey) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON invalide: client_email et private_key sont requis.");
  }

  return {
    client_email: clientEmail,
    private_key: privateKey,
    project_id: projectId,
  };
};

const getAuth = () => {
  const serviceAccount = parseServiceAccountCredentials();
  if (serviceAccount) {
    return new google.auth.GoogleAuth({
      credentials: serviceAccount,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
  }

  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!credentialsPath) {
    throw new Error(
      "Configuration Google Sheets manquante: definir GOOGLE_SERVICE_ACCOUNT_JSON ou GOOGLE_APPLICATION_CREDENTIALS."
    );
  }

  const absoluteCredentialsPath = path.resolve(/* turbopackIgnore: true */
    process.cwd(),
    credentialsPath.replace(/^\.\//, "")
  );

  return new google.auth.GoogleAuth({
    keyFile: absoluteCredentialsPath,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
};

const getSpreadsheetId = () => {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID;
  if (!spreadsheetId) throw new Error("GOOGLE_SHEET_ID manquant.");
  return spreadsheetId;
};

export type SportsWatchCrmAthlete = Pick<
  Athlete,
  "athleteId" | "key" | "name" | "sport" | "club" | "status"
>;

export async function getSportsWatchAthletesFromGoogleSheets(): Promise<SportsWatchCrmAthlete[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: athleteSheetRange,
  });
  const rows = response.data.values ?? [];
  if (rows.length < 2) return [];
  const column = athleteColumns(rows[0].map(String));

  return rows.slice(1).flatMap((row) => {
    const name = String(row[column.name] ?? "").trim();
    const status = String(row[column.status] ?? "");
    if (!name || status === "Refus\u00e9") return [];
    const resolvedAthleteId = resolveAthleteIdentifier(
      column.athleteId >= 0 ? row[column.athleteId] : "",
      name,
    );
    return [{
      athleteId: resolvedAthleteId,
      key: resolvedAthleteId,
      name,
      sport: String(row[column.sport] ?? ""),
      club: String(row[column.club] ?? ""),
      status: status || "Actif",
    }];
  });
}

export async function getAthletesFromGoogleSheets(options: { weeklyResponseDays?: number; monthlyResponseDays?: number } = {}): Promise<Athlete[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();

  const [response, formMap, weeklyResponses, monthlyResponses] = await Promise.all([
    sheets.spreadsheets.values.get({
      spreadsheetId,
      range: athleteSheetRange,
    }),
    buildFormAdhesionMap(sheets, spreadsheetId),
    buildWeeklyResponsesMap(sheets, spreadsheetId, options.weeklyResponseDays),
    buildMonthlyResponsesMap(sheets, spreadsheetId, options.monthlyResponseDays),
  ]);

  const rows = response.data.values ?? [];
  if (rows.length < 2) return [];
  const headers = rows[0].map(String);

  const column = athleteColumns(headers);

  const athletes = rows
    .slice(1)
    .map((row, index) => ({
      row,
      sheetRow: index + 4,
    }))
    .filter(({ row }) => {
      const name = String(row[column.name] ?? "").trim();
      const status = String(row[column.status] ?? "");
      return name && status !== "Refus\u00e9";
    })
    .map(({ row, sheetRow }) => {
      const name = String(row[column.name] ?? "").trim();
      const resolvedAthleteId = resolveAthleteIdentifier(
        column.athleteId >= 0 ? row[column.athleteId] : "",
        name,
      );
      const profilePortraitUrl = readOptionalSheetValue(row, column.profilePortraitUrl);
      const kliqueArrivalVisualUrl = readOptionalSheetValue(row, column.kliqueArrivalVisualUrl);
      const profilePortraitScale = readPortraitNumber(row, column.profilePortraitScale, 1);
      const profilePortraitX = readPortraitNumber(row, column.profilePortraitX, 0);
      const profilePortraitY = readPortraitNumber(row, column.profilePortraitY, 0);
      const coverage =
        column.coverage >= 0 ? numberValue(row[column.coverage]) : 0;
      const athleteEmail = normalize(String(row[column.email] ?? ""));
      const form = formMap.get(athleteEmail) ?? formMap.get(normalizeNameKey(name));
      const weeklyResponseEntry = weeklyResponses.get(athleteEmail) ?? weeklyResponses.get(normalizeNameKey(name));
      const weeklyResponse = weeklyResponseEntry?.timestamp ?? String(row[column.lastResponseWeekly] ?? "");
      const monthlyResponseEntry = monthlyResponses.get(athleteEmail) ?? monthlyResponses.get(normalizeNameKey(name));
      const monthlyResponse = monthlyResponseEntry?.timestamp ?? String(row[column.lastResponseMonthly] ?? "");
      const importantRendezVousThisWeek = weeklyResponseEntry?.appointment ?? "";

      return {
        row: sheetRow,
        athleteId: resolvedAthleteId,
        profilePortraitUrl,
        kliqueArrivalVisualUrl,
        profilePortraitScale,
        profilePortraitX,
        profilePortraitY,
        key: resolvedAthleteId,
        name,
        initials: initials(name),
        sport: String(row[column.sport] ?? ""),
        club: String(row[column.club] ?? ""),
        status: String(row[column.status] ?? "Actif") || "Actif",
        instagram: String(row[column.instagram] ?? ""),
        phone: String(row[column.phone] ?? ""),
        email: String(row[column.email] ?? ""),
        nextContact: cleanAthleteDateValue(row[column.nextContact]),
        notes: String(row[column.notes] ?? ""),
        palmares: form?.palmares || String(row[column.palmares] ?? ""),
        objective: form?.objective ||
          (column.objective >= 0 ? String(row[column.objective] ?? "") : "À définir"),
        longTerm: form?.longTerm ||
          (column.longTerm >= 0 ? String(row[column.longTerm] ?? "") : "À définir"),
        desiredAreas: form?.desiredAreas || String(row[column.desiredAreas] ?? ""),
        lastContact: cleanAthleteDateValue(row[column.lastContact]),
        nextAction:
          column.nextAction >= 0
            ? String(row[column.nextAction] ?? "")
            : "À définir",
        followUpNotes: String(row[column.followUpNotes] ?? ""),
        lastResponseMonthly: monthlyResponse,
        lastResponseWeekly: weeklyResponse,
        importantRendezVousThisWeek,
        weeklyFormResponse: weeklyResponseEntry,
        monthlyFormResponse: monthlyResponseEntry,
        lastPublication: cleanAthleteDateValue(row[column.lastPublication]),
        titlesOfMonth: String(row[column.titlesOfMonth] ?? ""),
        analysisItems: String(row[column.analysisItems] ?? ""),
        plannedContents: String(row[column.plannedContents] ?? ""),
        lastPost: cleanAthleteDateValue(row[column.lastPost]),
        lastStory: cleanAthleteDateValue(row[column.lastStory]),
        daysWithoutVisibility:
          column.daysWithoutVisibility >= 0
            ? numberValue(row[column.daysWithoutVisibility])
            : 0,
        lastShoot: cleanAthleteDateValue(row[column.lastShoot]),
        media: column.media >= 0 ? numberValue(row[column.media]) : 0,
        premium: column.premium >= 0 ? numberValue(row[column.premium]) : 0,
        coverage,
        tone: toneFromCoverage(coverage),
        heightWeight:     form?.heightWeight     ?? "",
        birthDate:        form?.birthDate        ?? "",
        nationality:      form?.nationality      ?? "",
        position:         form?.position         ?? "",
        competitionPhoto: form?.competitionPhoto ?? false,
        adhesionDate:     form?.adhesionDate ?? "",
      };
    });

  // Append form responses not yet matched to any athlete in 02_Athlètes
  const existingEmails = new Set(athletes.map((a) => normalize(a.email)));
  const existingNames = new Set(athletes.map((a) => normalizeNameKey(a.name)));
  const uniqueForms = Array.from(
    new Map(
      Array.from(formMap.values()).map((form) => [form.rawEmail || form.name, form])
    ).values()
  );

  for (const form of uniqueForms) {
    const normalizedEmail = normalize(form.rawEmail);
    const normalizedName = normalizeNameKey(form.name);
    const isDuplicateByEmail = normalizedEmail && existingEmails.has(normalizedEmail);
    const isDuplicateByName = normalizedName && existingNames.has(normalizedName);
    if (isDuplicateByEmail || isDuplicateByName) continue;
    const name = form.name || form.rawEmail || "Nouvel athlète";
    const generatedAthleteId = stableKey(name);
    athletes.push({
      row: 0,
      athleteId: generatedAthleteId,
      profilePortraitUrl: undefined,
      kliqueArrivalVisualUrl: undefined,
      profilePortraitScale: 1,
      profilePortraitX: 0,
      profilePortraitY: 0,
      key: generatedAthleteId,
      name,
      initials: initials(name),
      sport: "",
      club: "",
      status: "\u00c0 valider",
      instagram: "",
      phone: "",
      email: form.rawEmail,
      nextContact: "",
      notes: "",
      palmares: form.palmares,
      objective: form.objective,
      longTerm: form.longTerm,
      desiredAreas: form.desiredAreas,
      lastContact: "",
      nextAction: "",
      followUpNotes: "",
      lastResponseMonthly: "",
      lastResponseWeekly: "",
      importantRendezVousThisWeek: "",
      weeklyFormResponse: weeklyResponses.get(normalizedEmail) ?? weeklyResponses.get(normalizedName),
      monthlyFormResponse: monthlyResponses.get(normalizedEmail) ?? monthlyResponses.get(normalizedName),
      lastPublication: "",
      titlesOfMonth: "",
      analysisItems: "",
      plannedContents: "",
      lastPost: "",
      lastStory: "",
      daysWithoutVisibility: 0,
      lastShoot: "",
      media: 0,
      premium: 0,
      coverage: 0,
      tone: toneFromCoverage(0),
      heightWeight:     form.heightWeight,
      birthDate:        form.birthDate,
      nationality:      form.nationality,
      position:         form.position,
      competitionPhoto: form.competitionPhoto,
      adhesionDate:     form.adhesionDate,
    });

    if (normalizedEmail) {
      existingEmails.add(normalizedEmail);
    }
    if (normalizedName) {
      existingNames.add(normalizedName);
    }
  }

  return athletes;
}

export type PermanentAthleteResolution =
  | { status: "found"; athleteId: string; athlete: Athlete; athleteIndex: number }
  | { status: "not_found" }
  | { status: "missing_permanent_id" }
  | { status: "duplicate_permanent_id" };

export type PermanentAthleteIdAssignmentPlan = {
  status: "ready" | "already_assigned";
  athleteName: string;
  athleteId: string;
  sheetRow: number;
  columnIndex: number;
};

export class PermanentAthleteIdAssignmentError extends Error {
  constructor(
    public readonly code:
      | "invalid_input"
      | "athlete_not_found"
      | "duplicate_athlete_name"
      | "athlete_id_conflict"
      | "existing_athlete_id_conflict"
      | "athlete_id_column_missing"
      | "write_verification_failed",
    message: string,
  ) {
    super(message);
    this.name = "PermanentAthleteIdAssignmentError";
  }
}

export const planPermanentAthleteIdAssignment = (
  headers: string[],
  rows: unknown[][],
  athleteNameValue: string,
  athleteIdValue: string,
): PermanentAthleteIdAssignmentPlan => {
  const athleteName = String(athleteNameValue ?? "").trim();
  const athleteId = normalize(athleteIdValue);
  if (!athleteName || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(athleteId)) {
    throw new PermanentAthleteIdAssignmentError(
      "invalid_input",
      "Le nom exact et un athleteId permanent au format slug sont obligatoires.",
    );
  }
  const column = athleteColumns(headers);
  if (column.athleteId < 0) {
    throw new PermanentAthleteIdAssignmentError(
      "athlete_id_column_missing",
      "La colonne athleteId permanente est introuvable dans Sheets.",
    );
  }
  const normalizedName = normalize(athleteName);
  const indexedRows = rows.map((row, index) => ({ row, sheetRow: index + 4 }));
  const athleteRows = indexedRows.filter(({ row }) =>
    normalize(row[column.name]) === normalizedName);
  if (athleteRows.length === 0) {
    throw new PermanentAthleteIdAssignmentError(
      "athlete_not_found",
      `Aucune ligne Sheets ne correspond exactement à ${athleteName}.`,
    );
  }
  if (athleteRows.length > 1) {
    throw new PermanentAthleteIdAssignmentError(
      "duplicate_athlete_name",
      `Plusieurs lignes Sheets correspondent exactement à ${athleteName}.`,
    );
  }
  const target = athleteRows[0];
  const currentAthleteId = normalize(target.row[column.athleteId]);
  if (currentAthleteId && currentAthleteId !== athleteId) {
    throw new PermanentAthleteIdAssignmentError(
      "existing_athlete_id_conflict",
      `La ligne de ${athleteName} possède déjà l’athleteId ${currentAthleteId}.`,
    );
  }
  const idOwners = indexedRows.filter(({ row }) =>
    normalize(row[column.athleteId]) === athleteId);
  if (idOwners.some(({ sheetRow }) => sheetRow !== target.sheetRow)) {
    throw new PermanentAthleteIdAssignmentError(
      "athlete_id_conflict",
      `L’athleteId ${athleteId} appartient déjà à une autre ligne Sheets.`,
    );
  }
  return {
    status: currentAthleteId === athleteId ? "already_assigned" : "ready",
    athleteName,
    athleteId,
    sheetRow: target.sheetRow,
    columnIndex: column.athleteId,
  };
};

const sheetColumnLetter = (columnIndex: number): string => {
  let value = columnIndex + 1;
  let label = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }
  return label;
};

export async function inspectPermanentAthleteIdAssignment(
  athleteName: string,
  athleteId: string,
): Promise<PermanentAthleteIdAssignmentPlan> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: athleteSheetRange,
  });
  const rows = response.data.values ?? [];
  if (rows.length === 0) {
    throw new PermanentAthleteIdAssignmentError(
      "athlete_not_found",
      "La feuille Athlètes est vide.",
    );
  }
  return planPermanentAthleteIdAssignment(
    rows[0].map(String),
    rows.slice(1),
    athleteName,
    athleteId,
  );
}

export async function assignPermanentAthleteIdInGoogleSheets(
  athleteName: string,
  athleteId: string,
): Promise<
  Omit<PermanentAthleteIdAssignmentPlan, "status">
  & { status: "assigned" | "already_assigned" }
> {
  const plan = await inspectPermanentAthleteIdAssignment(athleteName, athleteId);
  if (plan.status === "already_assigned") {
    return { ...plan, status: "already_assigned" };
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const range = `'02_Athlètes'!${sheetColumnLetter(plan.columnIndex)}${plan.sheetRow}`;
  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range,
    valueInputOption: "RAW",
    requestBody: { values: [[plan.athleteId]] },
  });
  const verification = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range,
  });
  const writtenValue = normalize(verification.data.values?.[0]?.[0]);
  if (writtenValue !== plan.athleteId) {
    throw new PermanentAthleteIdAssignmentError(
      "write_verification_failed",
      "La cellule athleteId écrite n’a pas pu être revérifiée.",
    );
  }
  return { ...plan, status: "assigned" };
}

export async function resolvePermanentAthleteFromGoogleSheets(
  requestedAthleteId: string,
): Promise<PermanentAthleteResolution> {
  const athleteId = normalize(requestedAthleteId);
  if (!athleteId) return { status: "not_found" };

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: athleteSheetRange,
  });
  const rows = response.data.values ?? [];
  if (rows.length < 1) return { status: "not_found" };

  const column = athleteColumns(rows[0].map(String));
  if (column.athleteId < 0) return { status: "missing_permanent_id" };

  const matchingRows = rows
    .slice(1)
    .map((row, index) => ({ row, sheetRow: index + 4 }))
    .filter(({ row }) => normalize(row[column.athleteId]) === athleteId);

  if (matchingRows.length === 0) return { status: "not_found" };
  if (matchingRows.length > 1) return { status: "duplicate_permanent_id" };

  const athletes = await getAthletesFromGoogleSheets();
  const athleteIndex = athletes.findIndex((athlete) => athlete.row === matchingRows[0].sheetRow);
  if (athleteIndex < 0) return { status: "not_found" };

  const athlete = athletes[athleteIndex];
  if (!athlete.athleteId || normalize(athlete.athleteId) !== athleteId) {
    return { status: "missing_permanent_id" };
  }
  return {
    status: "found",
    athleteId: athlete.athleteId,
    athlete,
    athleteIndex,
  };
}

export async function rejectFormEntry(email: string): Promise<void> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();

  const sheetData = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: athleteSheetRange,
  });
  const rows = sheetData.data.values ?? [];
  if (rows.length < 1) throw new Error("Impossible de lire 02_Athl\u00e8tes.");
  const headers = rows[0].map(String);
  const column = athleteColumns(headers);

  const normalizedEmail = normalize(email);
  const isDuplicate = rows.slice(1).some(
    (row) => normalize(String(row[column.email] ?? "")) === normalizedEmail
  );
  if (isDuplicate) return;

  const rowLength = getAthleteRowLength(column);
  const newRow = Array.from({ length: rowLength }, () => "");
  newRow[column.email]  = email;
  newRow[column.status] = "Refus\u00e9";

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: athleteSheetAppendRange,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [newRow] },
  });
}

export async function addAthleteToGoogleSheets(athlete: Athlete): Promise<void> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();

  const sheetData = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: athleteSheetRange,
  });
  const rows = sheetData.data.values ?? [];
  if (rows.length < 1) throw new Error("Impossible de lire 02_Athl\u00e8tes.");
  const headers = rows[0].map(String);
  const column = athleteColumns(headers);

  const normalizedNew = normalize(athlete.email);
  const isDuplicate = rows.slice(1).some(
    (row) => normalize(String(row[column.email] ?? "")) === normalizedNew
  );
  if (isDuplicate) throw new Error("Cet e-mail est d\u00e9j\u00e0 enregistr\u00e9 dans 02_Athl\u00e8tes.");

  const rowLength = getAthleteRowLength(column);
  const newRow = Array.from({ length: rowLength }, () => "");
  const resolvedAthleteId = normalize(athlete.athleteId) || normalize(athlete.key) || stableKey(athlete.name);
  if (column.athleteId >= 0) {
    newRow[column.athleteId] = resolvedAthleteId;
  }
  newRow[column.name]    = athlete.name;
  newRow[column.sport]   = athlete.sport;
  newRow[column.club]    = athlete.club;
  newRow[column.instagram] = athlete.instagram;
  newRow[column.phone]   = athlete.phone;
  newRow[column.email]   = athlete.email;
  newRow[column.status]  = "Actif";
  newRow[column.nextContact]  = athlete.nextContact;
  newRow[column.notes]        = athlete.notes;
  newRow[column.palmares]     = athlete.palmares;
  newRow[column.objective]    = athlete.objective;
  newRow[column.longTerm]     = athlete.longTerm;
  newRow[column.desiredAreas] = athlete.desiredAreas;

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: athleteSheetAppendRange,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [newRow] },
  });
}

export async function syncAthleteAdhesionsToGoogleSheets(): Promise<AthleteAdhesionSyncResult> {
  const result: AthleteAdhesionSyncResult = { created: 0, skipped: 0, errors: [] };
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();

  const [athleteResponse, adhesionResponse] = await Promise.all([
    sheets.spreadsheets.values.get({ spreadsheetId, range: athleteSheetRange }),
    sheets.spreadsheets.values.get({ spreadsheetId, range: "'Forms_Adhesion_Responses'!A1:Z500" }),
  ]);

  const athleteRows = athleteResponse.data.values ?? [];
  if (athleteRows.length < 1) {
    throw new Error("Impossible de lire les en-têtes de 02_Athlètes.");
  }

  const adhesionRows = adhesionResponse.data.values ?? [];
  if (adhesionRows.length < 2) return result;

  const athleteColumn = athleteColumns(athleteRows[0].map(String));
  const adhesionColumn = formAdhesionColumns(adhesionRows[0].map(String));
  const existingEmails = new Set(
    athleteRows.slice(1).map((row) => normalize(row[athleteColumn.email])).filter(Boolean),
  );
  const existingNames = new Set(
    athleteRows.slice(1).map((row) => normalizeNameKey(row[athleteColumn.name])).filter(Boolean),
  );
  const read = (row: unknown[], columnIndex: number): string =>
    columnIndex >= 0 ? String(row[columnIndex] ?? "").trim() : "";

  for (const [index, adhesionRow] of adhesionRows.slice(1).entries()) {
    const sourceRow = index + 2;
    const name = read(adhesionRow, adhesionColumn.name);
    const email = read(adhesionRow, adhesionColumn.email);
    const normalizedEmail = normalize(email);
    const normalizedName = normalizeNameKey(name);

    if (!name) {
      result.errors.push({ sourceRow, message: "Nom athlète manquant." });
      continue;
    }

    if (normalizedEmail && existingEmails.has(normalizedEmail)) {
      result.skipped += 1;
      continue;
    }
    if (normalizedName && existingNames.has(normalizedName)) {
      result.skipped += 1;
      continue;
    }

    const newRow = [
      name,
      read(adhesionRow, adhesionColumn.sport),
      read(adhesionRow, adhesionColumn.club),
      read(adhesionRow, adhesionColumn.instagram),
      read(adhesionRow, adhesionColumn.phone),
      email,
      "Actif",
    ];

    try {
      const appendResponse = await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: athleteAdhesionSyncAppendRange,
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: [newRow] },
      });
      const updatedRange = appendResponse.data.updates?.updatedRange ?? "";
      const updatedCells = updatedRange.split("!").pop()?.replaceAll("$", "") ?? "";
      if (!/^A\d+(?::[A-Z]+\d+)?$/i.test(updatedCells)) {
        throw new Error("Google Sheets a renvoyé une destination d'ajout invalide.");
      }
      result.created += 1;
      if (normalizedEmail) existingEmails.add(normalizedEmail);
      if (normalizedName) existingNames.add(normalizedName);
    } catch (error) {
      result.errors.push({
        sourceRow,
        message: error instanceof Error ? error.message : "Impossible d'ajouter l'athlète.",
      });
    }
  }

  return result;
}

export async function updateAthleteInGoogleSheets(
  update: AthleteUpdate
): Promise<void> {
  if (!update.row || update.row < 4) {
    throw new Error("Ligne Google Sheets invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const headerResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: athleteSheetHeaderRange,
  });

  const headers = headerResponse.data.values?.[0]?.map(String) ?? [];
  if (!headers.length) {
    throw new Error("En-têtes Athlètes introuvables.");
  }

  const column = athleteColumns(headers);
  const currentResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: `'02_Athlètes'!A${update.row}:AI${update.row}`,
  });

  const current = currentResponse.data.values?.[0] ?? [];
  const rowLength = getAthleteRowLength(column);
  const next = Array.from({ length: rowLength }, (_, index) => current[index] ?? "");

  if (update.name !== undefined) next[column.name] = update.name;
  if (update.sport !== undefined) next[column.sport] = update.sport;
  if (update.club !== undefined) next[column.club] = update.club;
  if (update.instagram !== undefined) next[column.instagram] = update.instagram;
  if (update.phone !== undefined) next[column.phone] = update.phone;
  if (update.email !== undefined) next[column.email] = update.email;
  if (update.status !== undefined) next[column.status] = update.status;
  if (update.nextContact !== undefined) next[column.nextContact] = update.nextContact;
  if (update.notes !== undefined) next[column.notes] = update.notes;
  if (update.palmares !== undefined) next[column.palmares] = update.palmares;
  if (update.objective !== undefined) next[column.objective] = update.objective;
  if (update.longTerm !== undefined) next[column.longTerm] = update.longTerm;
  if (update.desiredAreas !== undefined) next[column.desiredAreas] = update.desiredAreas;
  if (update.lastContact !== undefined) next[column.lastContact] = update.lastContact;
  if (update.nextAction !== undefined) next[column.nextAction] = update.nextAction;
  if (update.followUpNotes !== undefined) next[column.followUpNotes] = update.followUpNotes;
  if (update.lastResponseMonthly !== undefined) next[column.lastResponseMonthly] = update.lastResponseMonthly;
  if (update.lastResponseWeekly !== undefined) next[column.lastResponseWeekly] = update.lastResponseWeekly;
  if (update.lastPublication !== undefined) next[column.lastPublication] = update.lastPublication;
  if (update.titlesOfMonth !== undefined) next[column.titlesOfMonth] = update.titlesOfMonth;
  if (update.analysisItems !== undefined) next[column.analysisItems] = update.analysisItems;
  if (update.plannedContents !== undefined) next[column.plannedContents] = update.plannedContents;
  if (update.lastPost !== undefined) next[column.lastPost] = update.lastPost;
  if (update.lastStory !== undefined) next[column.lastStory] = update.lastStory;
  if (update.daysWithoutVisibility !== undefined)
    next[column.daysWithoutVisibility] = String(update.daysWithoutVisibility);
  if (update.lastShoot !== undefined) next[column.lastShoot] = update.lastShoot;
  if (update.media !== undefined) next[column.media] = String(update.media);
  if (update.premium !== undefined) next[column.premium] = String(update.premium);
  if (update.coverage !== undefined) next[column.coverage] = String(update.coverage);

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range: `'02_Athlètes'!A${update.row}:AI${update.row}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [next] },
  });
}

export async function updateAthleteVisualUrlInGoogleSheets(
  athleteId: string,
  usage: "profilePortrait" | "kliqueArrivalVisual",
  url: string
): Promise<void> {
  const targetAthleteId = normalize(athleteId);
  if (!targetAthleteId) {
    throw new Error("athleteId est obligatoire.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const sheetData = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: athleteSheetRange,
  });

  const rows = sheetData.data.values ?? [];
  if (rows.length < 2) {
    throw new Error("Impossible de lire 02_Athlètes.");
  }

  const headers = rows[0].map(String);
  const column = athleteColumns(headers);
  const targetColumn = usage === "profilePortrait" ? column.profilePortraitUrl : column.kliqueArrivalVisualUrl;
  if (targetColumn < 0) {
    throw new Error(`Colonne ${usage === "profilePortrait" ? "profilePortraitUrl" : "kliqueArrivalVisualUrl"} introuvable dans 02_Athlètes.`);
  }

  const matchedIndex = rows.slice(1).findIndex((row) => {
    const name = String(row[column.name] ?? "").trim();
    const resolvedAthleteId = resolveAthleteIdentifier(
      column.athleteId >= 0 ? row[column.athleteId] : "",
      name,
    );
    return resolvedAthleteId === targetAthleteId;
  });

  if (matchedIndex < 0) {
    throw new Error("Athlète introuvable pour cet athleteId.");
  }

  const sheetRow = matchedIndex + 4;
  const current = rows[matchedIndex + 1] ?? [];
  const rowLength = getAthleteRowLength(column);
  const next = Array.from({ length: rowLength }, (_, index) => current[index] ?? "");
  next[targetColumn] = url;

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range: `'02_Athlètes'!A${sheetRow}:AI${sheetRow}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [next] },
  });
}

export async function updateAthletePortraitFramingInGoogleSheets(
  athleteId: string,
  framing: { scale: number; x: number; y: number }
): Promise<void> {
  const targetAthleteId = normalize(athleteId);
  if (!targetAthleteId) {
    throw new Error("athleteId est obligatoire.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const sheetData = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: athleteSheetRange,
  });

  const rows = sheetData.data.values ?? [];
  if (rows.length < 2) {
    throw new Error("Impossible de lire 02_Athlètes.");
  }

  const headers = rows[0].map(String);
  const column = athleteColumns(headers);
  if (column.profilePortraitScale < 0 || column.profilePortraitX < 0 || column.profilePortraitY < 0) {
    throw new Error("Colonnes profilePortraitScale / profilePortraitX / profilePortraitY introuvables dans 02_Athlètes.");
  }

  const matchedIndex = rows.slice(1).findIndex((row) => {
    const name = String(row[column.name] ?? "").trim();
    const resolvedAthleteId = resolveAthleteIdentifier(
      column.athleteId >= 0 ? row[column.athleteId] : "",
      name,
    );
    return resolvedAthleteId === targetAthleteId;
  });

  if (matchedIndex < 0) {
    throw new Error("Athlète introuvable pour cet athleteId.");
  }

  const sheetRow = matchedIndex + 4;
  const current = rows[matchedIndex + 1] ?? [];
  const rowLength = getAthleteRowLength(column);
  const next = Array.from({ length: rowLength }, (_, index) => current[index] ?? "");
  next[column.profilePortraitScale] = String(framing.scale);
  next[column.profilePortraitX] = String(framing.x);
  next[column.profilePortraitY] = String(framing.y);

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range: `'02_Athlètes'!A${sheetRow}:AI${sheetRow}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [next] },
  });
}

export async function getShootingsFromGoogleSheets(): Promise<Shooting[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();
  const ranges = ["'GESTION DES SHOOTINGS'!A3:AG300", "'16_Shootings'!A3:AG300"];

  let rows: string[][] = [];
  for (const range of ranges) {
    try {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range,
      });
      rows = (response.data.values ?? []) as string[][];
      if (rows.length >= 2) break;
    } catch {
      // Try next configured sheet alias.
    }
  }

  if (rows.length < 2) return [];

  return rows
    .slice(1)
    .map((row, index) => ({
      row: index + 4,
      date: String(row[0] ?? ""),
      athlete: String(row[1] ?? ""),
      sport: String(row[2] ?? ""),
      type: String(row[3] ?? ""),
      equipment: String(row[6] ?? ""),
      place: String(row[4] ?? ""),
      objective: String(row[5] ?? ""),
      photographer: String(row[7] ?? ""),
      status: String(row[8] ?? "Planifié") || "Planifié",
      photos: numberValue(row[9]),
      videos: numberValue(row[10]),
      importDone: boolValue(row[11]),
      sortDone: boolValue(row[12]),
      retouchDone: boolValue(row[13]),
      exportDone: boolValue(row[14]),
      driveDone: boolValue(row[15]),
      published: boolValue(row[16]),
      notes: String(row[17] ?? ""),
      lightroomLink: String(row[18] ?? ""),
      driveLink: String(row[19] ?? ""),
      clientGalleryLink: String(row[20] ?? ""),
      instagramLink: String(row[21] ?? ""),
      shootingDone: boolValue(row[22]),
      backupDone: boolValue(row[23]),
      publishedInstagram: boolValue(row[24]),
      publishedFacebook: boolValue(row[25]),
      publishedLinkedIn: boolValue(row[26]),
      deliverableClub: boolValue(row[27]),
      deliverableAthlete: boolValue(row[28]),
      deliverableSponsor: boolValue(row[29]),
      deliverableMedia: boolValue(row[30]),
      deliverableAgency: boolValue(row[31]),
      deliverableOther: boolValue(row[32]),
    }))
    .filter((shooting) => shooting.athlete || shooting.date || shooting.type);
}

export async function addShootingToGoogleSheets(
  shooting: NewShooting
): Promise<void> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });

  await sheets.spreadsheets.values.append({
    spreadsheetId: getSpreadsheetId(),
    range: "'16_Shootings'!A:AG",
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[
        shooting.date,
        shooting.athlete,
        shooting.sport,
        shooting.type,
        shooting.place,
        shooting.objective,
        shooting.equipment ?? "",
        shooting.photographer,
        "Planifié",
        shooting.photos,
        shooting.videos,
        shooting.importDone ? "Oui" : "Non",
        shooting.sortDone ? "Oui" : "Non",
        shooting.retouchDone ? "Oui" : "Non",
        shooting.exportDone ? "Oui" : "Non",
        shooting.driveDone ? "Oui" : "Non",
        shooting.published ? "Oui" : "Non",
        shooting.notes,
        shooting.lightroomLink,
        shooting.driveLink,
        shooting.clientGalleryLink,
        shooting.instagramLink,
        shooting.shootingDone ? "Oui" : "Non",
        shooting.backupDone ? "Oui" : "Non",
        shooting.publishedInstagram ? "Oui" : "Non",
        shooting.publishedFacebook ? "Oui" : "Non",
        shooting.publishedLinkedIn ? "Oui" : "Non",
        shooting.deliverableClub ? "Oui" : "Non",
        shooting.deliverableAthlete ? "Oui" : "Non",
        shooting.deliverableSponsor ? "Oui" : "Non",
        shooting.deliverableMedia ? "Oui" : "Non",
        shooting.deliverableAgency ? "Oui" : "Non",
        shooting.deliverableOther ? "Oui" : "Non",
      ]],
    },
  });
}
// Colonne X : plusieurs athletes possibles pour un meme lot, separes par des virgules.
const parseMediaAthleteIds = (value: unknown): string[] | undefined => {
  const entries = String(value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.length > 0 ? [...new Set(entries)] : undefined;
};

const formatMediaAthleteIds = (value: unknown): string => {
  if (!Array.isArray(value)) return "";
  const entries = value.map((entry) => String(entry ?? "").trim()).filter(Boolean);
  return [...new Set(entries)].join(", ");
};

export async function getMediaFromGoogleSheets(): Promise<MediaLot[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: "'13_Banque Médias'!A3:X300",
  });

  const rows = response.data.values ?? [];
  if (rows.length < 2) return [];

  return rows
    .slice(1)
    .map((row, index) => {
      const totalFiles = numberValue(row[6]);
      const filesUsed = numberValue(row[11]);
      const premiumTotal = numberValue(row[10]);
      const premiumUsed = numberValue(row[13]);

      return {
        row: index + 4,
        date: String(row[0] ?? ""),
        athlete: String(row[1] ?? ""),
        sport: String(row[2] ?? ""),
        mediaType: String(row[3] ?? ""),
        event: String(row[4] ?? ""),
        place: String(row[5] ?? ""),
        totalFiles,
        vertical: numberValue(row[7]),
        horizontal: numberValue(row[8]),
        square: numberValue(row[9]),
        premiumTotal,
        filesUsed,
        filesRemaining:
          row[12] !== undefined && row[12] !== ""
            ? numberValue(row[12])
            : Math.max(0, totalFiles - filesUsed),
        premiumUsed,
        premiumRemaining:
          row[14] !== undefined && row[14] !== ""
            ? numberValue(row[14])
            : Math.max(0, premiumTotal - premiumUsed),
        favorites: numberValue(row[15]),
        videos: numberValue(row[16]),
        source: String(row[17] ?? ""),
        driveLink: String(row[18] ?? ""),
        lastUse: String(row[19] ?? ""),
        associatedContent: String(row[20] ?? ""),
        rights: String(row[21] ?? ""),
        notes: String(row[22] ?? ""),
        athleteIds: parseMediaAthleteIds(row[23]),
      };
    })
    .filter((lot) => lot.athlete || lot.event || lot.totalFiles > 0);
}

export async function addMediaToGoogleSheets(
  media: NewMediaLot
): Promise<string | null> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });

  const appendResponse = await sheets.spreadsheets.values.append({
    spreadsheetId: getSpreadsheetId(),
    range: "'13_Banque Médias'!A:X",
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[
        media.date,
        media.athlete,
        media.sport,
        media.mediaType,
        media.event,
        media.place,
        media.totalFiles,
        media.vertical,
        media.horizontal,
        media.square,
        media.premiumTotal,
        media.filesUsed,
        Math.max(0, media.totalFiles - media.filesUsed),
        media.premiumUsed,
        Math.max(0, media.premiumTotal - media.premiumUsed),
        media.favorites,
        media.videos,
        media.source,
        media.driveLink,
        media.lastUse,
        media.associatedContent,
        media.rights,
        media.notes,
        formatMediaAthleteIds(media.athleteIds),
      ]],
    },
  });
  const updatedRange = appendResponse.data.updates?.updatedRange ?? "";
  const rowMatch = updatedRange.match(/(\d+)(?::[A-Z]+\d+)?$/i);
  const row = rowMatch ? Number(rowMatch[1]) : 0;
  return Number.isInteger(row) && row > 0 ? `lot-${row}` : null;
}
export async function updateShootingInGoogleSheets(
  update: ShootingUpdate
): Promise<void> {
  if (!update.row || update.row < 4) {
    throw new Error("Ligne Google Sheets invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const row = update.row;

  const currentResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: `'16_Shootings'!A${row}:AG${row}`,
  });

  const current = currentResponse.data.values?.[0] ?? [];
  const next = Array.from({ length: 33 }, (_, index) => current[index] ?? "");

  if (update.date !== undefined) next[0] = update.date;
  if (update.athlete !== undefined) next[1] = update.athlete;
  if (update.sport !== undefined) next[2] = update.sport;
  if (update.type !== undefined) next[3] = update.type;
  if (update.equipment !== undefined) next[6] = update.equipment;
  if (update.place !== undefined) next[4] = update.place;
  if (update.objective !== undefined) next[5] = update.objective;
  if (update.photographer !== undefined) next[7] = update.photographer;
  if (update.status !== undefined) next[8] = update.status;
  if (update.photos !== undefined) next[9] = update.photos;
  if (update.videos !== undefined) next[10] = update.videos;
  if (update.importDone !== undefined) next[11] = update.importDone ? "Oui" : "Non";
  if (update.sortDone !== undefined) next[12] = update.sortDone ? "Oui" : "Non";
  if (update.retouchDone !== undefined) next[13] = update.retouchDone ? "Oui" : "Non";
  if (update.exportDone !== undefined) next[14] = update.exportDone ? "Oui" : "Non";
  if (update.driveDone !== undefined) next[15] = update.driveDone ? "Oui" : "Non";
  if (update.published !== undefined) next[16] = update.published ? "Oui" : "Non";
  if (update.notes !== undefined) next[17] = update.notes;
  if (update.lightroomLink !== undefined) next[18] = update.lightroomLink;
  if (update.driveLink !== undefined) next[19] = update.driveLink;
  if (update.clientGalleryLink !== undefined) next[20] = update.clientGalleryLink;
  if (update.instagramLink !== undefined) next[21] = update.instagramLink;
  if (update.shootingDone !== undefined) next[22] = update.shootingDone ? "Oui" : "Non";
  if (update.backupDone !== undefined) next[23] = update.backupDone ? "Oui" : "Non";
  if (update.publishedInstagram !== undefined) next[24] = update.publishedInstagram ? "Oui" : "Non";
  if (update.publishedFacebook !== undefined) next[25] = update.publishedFacebook ? "Oui" : "Non";
  if (update.publishedLinkedIn !== undefined) next[26] = update.publishedLinkedIn ? "Oui" : "Non";
  if (update.deliverableClub !== undefined) next[27] = update.deliverableClub ? "Oui" : "Non";
  if (update.deliverableAthlete !== undefined) next[28] = update.deliverableAthlete ? "Oui" : "Non";
  if (update.deliverableSponsor !== undefined) next[29] = update.deliverableSponsor ? "Oui" : "Non";
  if (update.deliverableMedia !== undefined) next[30] = update.deliverableMedia ? "Oui" : "Non";
  if (update.deliverableAgency !== undefined) next[31] = update.deliverableAgency ? "Oui" : "Non";
  if (update.deliverableOther !== undefined) next[32] = update.deliverableOther ? "Oui" : "Non";

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range: `'16_Shootings'!A${row}:AG${row}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [next] },
  });
}


export async function deleteShootingFromGoogleSheets(row: number): Promise<void> {
  if (!row || row < 4) {
    throw new Error("Ligne shooting invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const metadata = await sheets.spreadsheets.get({
    spreadsheetId: getSpreadsheetId(),
    fields: "sheets.properties",
  });

  const sheet = metadata.data.sheets?.find(
    (item) => item.properties?.title === "16_Shootings"
  );
  const sheetId = sheet?.properties?.sheetId;

  if (sheetId === undefined) {
    throw new Error("Onglet 16_Shootings introuvable.");
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: getSpreadsheetId(),
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: "ROWS",
              startIndex: row - 1,
              endIndex: row,
            },
          },
        },
      ],
    },
  });
}

export async function getCalendarEventsFromGoogleSheets(): Promise<CalendarEvent[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: "'17_Calendrier'!A3:K300",
  });

  const rows = response.data.values ?? [];
  if (rows.length < 2) return [];

  return rows
    .slice(1)
    .map((row, index) => ({
      id: String(row[0] ?? `calendar-${index + 4}`),
      source: (String(row[1] ?? "task") || "task") as CalendarEvent["source"],
      title: String(row[2] ?? ""),
      athlete: String(row[3] ?? ""),
      date: String(row[4] ?? ""),
      time: String(row[5] ?? ""),
      place: String(row[6] ?? ""),
      status: String(row[7] ?? "Planifié"),
      priority: (String(row[8] ?? "Moyenne") || "Moyenne") as CalendarEvent["priority"],
      notes: String(row[9] ?? ""),
      shootingRow: numberValue(row[10]) || undefined,
    }))
    .filter((event) => event.title || event.date);
}

export async function addCalendarEventToGoogleSheets(
  event: NewCalendarEvent
): Promise<void> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const id = `evt-${Date.now()}`;

  await sheets.spreadsheets.values.append({
    spreadsheetId: getSpreadsheetId(),
    range: "'17_Calendrier'!A:K",
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[
        id,
        event.source,
        event.title,
        event.athlete,
        event.date,
        event.time,
        event.place,
        event.status,
        event.priority,
        event.notes,
        event.shootingRow ?? "",
      ]],
    },
  });
}
export async function getPlanningFromGoogleSheets(): Promise<ShootingPlanning[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: "'18_Planning'!A3:AA300",
  });

  const rows = response.data.values ?? [];
  if (rows.length < 2) return [];

  return rows
    .slice(1)
    .map((row, index) => ({
      row: index + 4,
      id: String(row[0] ?? `plan-${index + 4}`),
      shootingRow: numberValue(row[1]) || undefined,
      athlete: String(row[2] ?? ""),
      sport: String(row[3] ?? ""),
      title: String(row[4] ?? ""),
      date: String(row[5] ?? ""),
      shootingTime: String(row[6] ?? ""),
      place: String(row[7] ?? ""),
      travelMinutes: numberValue(row[8]),
      setupMinutes: numberValue(row[9]),
      shootingMinutes: numberValue(row[10]),
      selectionMinutes: numberValue(row[11]),
      editingMinutes: numberValue(row[12]),
      exportMinutes: numberValue(row[13]),
      uploadMinutes: numberValue(row[14]),
      publicationTime: String(row[15] ?? ""),
      status: String(row[16] ?? "Planifié"),
      notes: String(row[17] ?? ""),
      departureDone: boolValue(row[18]),
      arrivalDone: boolValue(row[19]),
      setupDone: boolValue(row[20]),
      shootingDone: boolValue(row[21]),
      selectionDone: boolValue(row[22]),
      editingDone: boolValue(row[23]),
      exportDone: boolValue(row[24]),
      uploadDone: boolValue(row[25]),
      publicationDone: boolValue(row[26]),
    }))
    .filter((planning) => planning.athlete || planning.title || planning.date);
}

export async function addPlanningToGoogleSheets(
  planning: NewShootingPlanning
): Promise<void> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });

  await sheets.spreadsheets.values.append({
    spreadsheetId: getSpreadsheetId(),
    range: "'18_Planning'!A:AA",
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[
        `plan-${Date.now()}`,
        planning.shootingRow ?? "",
        planning.athlete,
        planning.sport,
        planning.title,
        planning.date,
        planning.shootingTime,
        planning.place,
        planning.travelMinutes,
        planning.setupMinutes,
        planning.shootingMinutes,
        planning.selectionMinutes,
        planning.editingMinutes,
        planning.exportMinutes,
        planning.uploadMinutes,
        planning.publicationTime,
        planning.status,
        planning.notes,
        planning.departureDone ? "Oui" : "Non",
        planning.arrivalDone ? "Oui" : "Non",
        planning.setupDone ? "Oui" : "Non",
        planning.shootingDone ? "Oui" : "Non",
        planning.selectionDone ? "Oui" : "Non",
        planning.editingDone ? "Oui" : "Non",
        planning.exportDone ? "Oui" : "Non",
        planning.uploadDone ? "Oui" : "Non",
        planning.publicationDone ? "Oui" : "Non",
      ]],
    },
  });
}

export async function updatePlanningInGoogleSheets(
  update: PlanningUpdate
): Promise<void> {
  if (!update.row || update.row < 4) {
    throw new Error("Ligne Planning invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const row = update.row;

  const currentResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: `'18_Planning'!A${row}:AA${row}`,
  });

  const current = currentResponse.data.values?.[0] ?? [];
  const next = Array.from({ length: 27 }, (_, index) => current[index] ?? "");

  if (update.status !== undefined) next[16] = update.status;
  if (update.notes !== undefined) next[17] = update.notes;
  if (update.departureDone !== undefined) next[18] = update.departureDone ? "Oui" : "Non";
  if (update.arrivalDone !== undefined) next[19] = update.arrivalDone ? "Oui" : "Non";
  if (update.setupDone !== undefined) next[20] = update.setupDone ? "Oui" : "Non";
  if (update.shootingDone !== undefined) next[21] = update.shootingDone ? "Oui" : "Non";
  if (update.selectionDone !== undefined) next[22] = update.selectionDone ? "Oui" : "Non";
  if (update.editingDone !== undefined) next[23] = update.editingDone ? "Oui" : "Non";
  if (update.exportDone !== undefined) next[24] = update.exportDone ? "Oui" : "Non";
  if (update.uploadDone !== undefined) next[25] = update.uploadDone ? "Oui" : "Non";
  if (update.publicationDone !== undefined) next[26] = update.publicationDone ? "Oui" : "Non";

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range: `'18_Planning'!A${row}:AA${row}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [next] },
  });
}
export async function getShotListItemsFromGoogleSheets(): Promise<ShotListItem[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: "'19_ShotLists'!A3:L500",
  });

  const rows = response.data.values ?? [];
  if (rows.length < 2) return [];

  return rows
    .slice(1)
    .map((row, index) => ({
      row: index + 4,
      id: String(row[0] ?? `shot-${index + 4}`),
      shootingRow: numberValue(row[1]) || undefined,
      athlete: String(row[2] ?? ""),
      sport: String(row[3] ?? ""),
      shootingTitle: String(row[4] ?? ""),
      category: String(row[5] ?? "Autre"),
      title: String(row[6] ?? ""),
      priority: (String(row[7] ?? "Moyenne") || "Moyenne") as ShotListItem["priority"],
      done: boolValue(row[8]),
      notes: String(row[9] ?? ""),
      order: numberValue(row[10], index + 1),
    }))
    .filter((item) => item.title || item.athlete || item.shootingTitle);
}

export async function addShotListItemToGoogleSheets(
  item: NewShotListItem
): Promise<void> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });

  await sheets.spreadsheets.values.append({
    spreadsheetId: getSpreadsheetId(),
    range: "'19_ShotLists'!A:L",
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[
        `shot-${Date.now()}`,
        item.shootingRow ?? "",
        item.athlete,
        item.sport,
        item.shootingTitle,
        item.category,
        item.title,
        item.priority,
        item.done ? "Oui" : "Non",
        item.notes,
        item.order,
        "",
      ]],
    },
  });
}

export async function updateShotListItemInGoogleSheets(
  update: ShotListUpdate
): Promise<void> {
  if (!update.row || update.row < 4) throw new Error("Ligne Shot List invalide.");

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const row = update.row;

  const currentResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: `'19_ShotLists'!A${row}:L${row}`,
  });

  const current = currentResponse.data.values?.[0] ?? [];
  const next = Array.from({ length: 12 }, (_, index) => current[index] ?? "");

  if (update.category !== undefined) next[5] = update.category;
  if (update.title !== undefined) next[6] = update.title;
  if (update.priority !== undefined) next[7] = update.priority;
  if (update.done !== undefined) next[8] = update.done ? "Oui" : "Non";
  if (update.notes !== undefined) next[9] = update.notes;
  if (update.order !== undefined) next[10] = update.order;

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range: `'19_ShotLists'!A${row}:L${row}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [next] },
  });
}
export async function getPartnersFromGoogleSheets(): Promise<Partner[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const normalizeHeader = (value: unknown) =>
    normalize(value)
      .replace(/[?]/g, "")
      .replace(/[()]/g, " ")
      .replace(/[\\/|]/g, " ")
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const parseRows = (rows: string[][], sheetName: string): Partner[] => {
    if (rows.length < 2) return [];

    const headerRowIndex = rows.findIndex((row) => {
      const normalizedRow = row.map(normalizeHeader);
      return normalizedRow.some((cell) => cell === "nom" || cell.startsWith("nom "))
        && normalizedRow.some((cell) => cell.includes("contact principal") || cell.includes("statut") || cell.includes("categorie"));
    });

    if (headerRowIndex < 0) return [];

    if (sheetName === "06_Partenaires") {
      const valueAt = (sheetRow: unknown[], index: number): string => String(sheetRow[index] ?? "").trim();

      const branchHeaders = (rows[headerRowIndex] ?? []).map((value) => normalizeHeader(value));
      const findBranchColumn = (candidate: string): number =>
        branchHeaders.findIndex((header) => header === normalizeHeader(candidate));
      const firstContactDateColumn = findBranchColumn("Date premier contact");
      const kliqueArrivalDateColumn = findBranchColumn("Date arrivée KLIQUE");
      const lastContactColumn = findBranchColumn("Dernier contact");
      const collaborationStartColumn = findBranchColumn("Début collaboration");
      const collaborationEndColumn = findBranchColumn("Fin collaboration");
      const partnerIdColumn = findBranchColumn("Partner ID");
      const dateAt = (sheetRow: unknown[], index: number): string => (index >= 0 ? valueAt(sheetRow, index) : "");

      const toPartner = (sheetRow: unknown[], index: number): Partner => ({
        row: headerRowIndex + 2 + index,
        id: isPartnerUuid(valueAt(sheetRow, partnerIdColumn))
          ? valueAt(sheetRow, partnerIdColumn)
          : valueAt(sheetRow, 0) || `partner-${headerRowIndex + 2 + index}`,
        name: valueAt(sheetRow, 0),
        relationType: normalizeBusinessRelationType(valueAt(sheetRow, 1)),
        category: valueAt(sheetRow, 2) || "Non renseigne",
        expertKlique: normalize(valueAt(sheetRow, 1)).includes("expert"),
        contact: valueAt(sheetRow, 3),
        contactRole: valueAt(sheetRow, 4),
        email: valueAt(sheetRow, 5),
        phone: sheetRow[6] != null && sheetRow[6] !== "" ? String(sheetRow[6]) : "",
        website: valueAt(sheetRow, 7),
        instagram: "",
        description: valueAt(sheetRow, 8),
        benefitType: "",
        benefits: valueAt(sheetRow, 8),
        benefitDetails: valueAt(sheetRow, 8),
        firstContactDate: dateAt(sheetRow, firstContactDateColumn),
        kliqueArrivalDate: dateAt(sheetRow, kliqueArrivalDateColumn),
        lastContact: dateAt(sheetRow, lastContactColumn),
        nextFollowUp: "",
        nextAction: "",
        estimatedValueChf: "",
        contractSigned: "",
        collaborationStart: dateAt(sheetRow, collaborationStartColumn),
        collaborationEnd: dateAt(sheetRow, collaborationEndColumn),
        collaboration: "",
        communicationConsent: "",
        logoUrl: "",
        counterparts: "",
        notes: "",
        status: valueAt(sheetRow, 10) || "Actif",
        usageType: undefined,
        usageLimit: undefined,
        strategicPriority: "",
        potential: "",
        nextContactObjective: "",
        athletes: valueAt(sheetRow, 9),
      });

      return rows
        .slice(headerRowIndex + 1)
        .map((sheetRow, index) => toPartner(sheetRow, index))
        .filter((partner) => partner.name.trim().length > 0);
    }

    const headers = (rows[headerRowIndex] ?? []).map((value) => String(value ?? ""));
    const normalizedHeaders = headers.map(normalizeHeader);

    const findPartnerColumn = (candidates: string[], fallback = -1): number => {
      const normalizedCandidates = candidates.map((item) => normalizeHeader(item));
      const index = normalizedHeaders.findIndex((header) =>
        normalizedCandidates.some((candidate) => header === candidate || header.includes(candidate))
      );
      return index >= 0 ? index : fallback;
    };

    const findPartnerColumnExact = (candidates: string[], fallback = -1): number => {
      const normalizedCandidates = candidates.map((item) => normalizeHeader(item));
      const index = normalizedHeaders.findIndex((header) =>
        normalizedCandidates.some((candidate) => header === candidate)
      );
      return index >= 0 ? index : fallback;
    };

    const column = {
      id: findPartnerColumnExact(["partner id", "id partenaire", "partner uuid"], -1),
      name: findPartnerColumn(["nom", "nom partenaire"], 0),
      relationType: findPartnerColumnExact(["type de relation", "type", "relation type"], -1),
      category: findPartnerColumn(["categorie"], -1),
      expert: findPartnerColumn(["expert klique", "expert"], -1),
      contact: findPartnerColumn(["contact principal", "contact"], -1),
      role: findPartnerColumn(["fonction", "role"], -1),
      email: findPartnerColumn(["e mail", "email"], -1),
      phone: findPartnerColumn(["telephone", "tel"], -1),
      siteInstagram: findPartnerColumn(["site instagram", "site", "instagram"], -1),
      website: findPartnerColumn(["site web", "site internet", "website"], -1),
      instagram: findPartnerColumn(["instagram"], -1),
      benefitType: findPartnerColumn(["type avantage", "benefit type", "avantage propose", "avantages proposes"], -1),
      benefits: findPartnerColumn(["offre avantage membres", "offre", "avantage membres", "benefits"], -1),
      athletes: findPartnerColumn(["athletes concernes", "athletes"], -1),
      status: findPartnerColumn(["statut"], -1),
      usageType: findPartnerColumn(["usage type", "usage", "type d'utilisation", "type d’utilisation", "frequence d'utilisation", "fréquence d'utilisation"], -1),
      usageLimit: findPartnerColumn(["usage limit", "limite d'utilisation", "limite d’utilisation", "nombre de fois", "limite"], -1),
      description: findPartnerColumn(["description", "presentation", "présentation", "presentez votre activite en quelques mots", "présentez votre activité en quelques mots"], -1),
      services: findPartnerColumn(["services", "prestations", "offre de services"], -1),
      firstContactDate: findPartnerColumn(["date premier contact", "premier contact"], -1),
      kliqueArrivalDate: findPartnerColumnExact(["date arrivee klique"], -1),
      lastContact: findPartnerColumn(["dernier contact"], -1),
      nextFollowUp: findPartnerColumn(["prochaine relance", "relance"], -1),
      nextAction: findPartnerColumn(["prochaine action"], -1),
      estimatedValueChf: findPartnerColumn(["valeur estimee chf", "valeur estimee"], -1),
      contractSigned: findPartnerColumn(["contrat signe"], -1),
      collaborationStart: findPartnerColumn(["debut collaboration"], -1),
      collaborationEnd: findPartnerColumn(["fin collaboration"], -1),
      collaboration: findPartnerColumn(["collaboration", "types de collaborations", "quels types de collaborations vous interessent", "quels types de collaborations vous intéressent", "quels types de collaborations souhaitez vous", "quels types de collaborations souhaitez-vous"], -1),
      counterparts: findPartnerColumn(["contenus contreparties", "contreparties"], -1),
      benefitDetails: findPartnerColumn(["detail des avantages", "details des avantages", "merci de preciser les details des avantages", "merci de préciser les détails des avantages"], -1),
      communicationConsent: findPartnerColumn(["communication", "acceptez vous que klique utilise votre logo"], -1),
      logoUrl: findPartnerColumn(["logo", "logo hd"], -1),
      notes: findPartnerColumn(["notes"], -1),
      strategicPriority: findPartnerColumn(["priorite strategique", "priorite"], -1),
      potential: findPartnerColumn(["potentiel"], -1),
      nextContactObjective: findPartnerColumn(["objectif du prochain contact", "objectif prochain contact"], -1),
    };

    const rowFromSheet = (sheetRow: unknown[], col: number) => {
      if (col < 0) return "";
      return String(sheetRow[col] ?? "").trim();
    };

    const parseUsageType = (value: string): Partner["usageType"] | undefined => {
      const normalized = normalize(value);
      if (["once", "one-time", "une seule fois", "1 fois", "single use", "single-use"].includes(normalized)) return "once";
      if (["limited", "limited use", "nombre limite", "nombre limité", "plusieurs fois", "plusieurs"].includes(normalized)) return "limited";
      if (["unlimited", "illimite", "illimité", "sans limite", "unlimited use"].includes(normalized)) return "unlimited";
      return undefined;
    };

    const parseUsageLimit = (value: string): number | undefined => {
      const trimmed = value.trim();
      if (!trimmed) return undefined;
      const numericMatch = trimmed.match(/\b(\d+)\b/);
      if (!numericMatch) return undefined;
      return Number(numericMatch[1]);
    };

    return rows
      .slice(headerRowIndex + 1)
      .map((sheetRow, index) => {
        const name = rowFromSheet(sheetRow, column.name);
        const relationType = normalizeBusinessRelationType(rowFromSheet(sheetRow, column.relationType));
        const category = rowFromSheet(sheetRow, column.category);

        const combinedSiteInstagram = rowFromSheet(sheetRow, column.siteInstagram);
        const websiteRaw = rowFromSheet(sheetRow, column.website);
        const instagramRaw = rowFromSheet(sheetRow, column.instagram);

        const website = websiteRaw || (!combinedSiteInstagram.toLowerCase().includes("instagram") ? combinedSiteInstagram : "");
        const instagram = instagramRaw || (combinedSiteInstagram.toLowerCase().includes("instagram") ? combinedSiteInstagram : "");

        const explicitId = rowFromSheet(sheetRow, column.id);
        const resolvedId = isPartnerUuid(explicitId) ? explicitId : stableKey(name);

        const expertRaw = rowFromSheet(sheetRow, column.expert);
        const isExpert = expertRaw ? boolValue(expertRaw) : relationType === "Expert";
        const usageTypeRaw = rowFromSheet(sheetRow, column.usageType);
        const usageLimitRaw = rowFromSheet(sheetRow, column.usageLimit);
        const parsedUsageType = parseUsageType(usageTypeRaw);
        const parsedUsageLimit = parsedUsageType === "limited" ? parseUsageLimit(usageLimitRaw) : undefined;

        return {
          row: headerRowIndex + 2 + index,
          id: resolvedId || `partner-${headerRowIndex + 2 + index}`,
          name,
          relationType,
          category: category || "Non renseigne",
          expertKlique: isExpert,
          contact: rowFromSheet(sheetRow, column.contact),
          contactRole: rowFromSheet(sheetRow, column.role),
          email: rowFromSheet(sheetRow, column.email),
          phone: rowFromSheet(sheetRow, column.phone),
          website,
          instagram,
          description: rowFromSheet(sheetRow, column.description) || rowFromSheet(sheetRow, column.counterparts),
          services: rowFromSheet(sheetRow, column.services),
          benefitType: rowFromSheet(sheetRow, column.benefitType),
          benefits: rowFromSheet(sheetRow, column.benefits),
          benefitDetails: rowFromSheet(sheetRow, column.benefitDetails),
          firstContactDate: rowFromSheet(sheetRow, column.firstContactDate),
          kliqueArrivalDate: rowFromSheet(sheetRow, column.kliqueArrivalDate),
          lastContact: rowFromSheet(sheetRow, column.lastContact),
          nextFollowUp: rowFromSheet(sheetRow, column.nextFollowUp),
          nextAction: rowFromSheet(sheetRow, column.nextAction),
          estimatedValueChf: rowFromSheet(sheetRow, column.estimatedValueChf),
          contractSigned: rowFromSheet(sheetRow, column.contractSigned),
          collaborationStart: rowFromSheet(sheetRow, column.collaborationStart),
          collaborationEnd: rowFromSheet(sheetRow, column.collaborationEnd),
          collaboration: rowFromSheet(sheetRow, column.collaboration),
          communicationConsent: rowFromSheet(sheetRow, column.communicationConsent),
          logoUrl: rowFromSheet(sheetRow, column.logoUrl),
          counterparts: rowFromSheet(sheetRow, column.counterparts),
          notes: rowFromSheet(sheetRow, column.notes),
          status: (rowFromSheet(sheetRow, column.status) || "Actif") as Partner["status"],
          usageType: parsedUsageType,
          usageLimit: parsedUsageLimit,
          strategicPriority: rowFromSheet(sheetRow, column.strategicPriority),
          potential: rowFromSheet(sheetRow, column.potential),
          nextContactObjective: rowFromSheet(sheetRow, column.nextContactObjective),
          athletes: rowFromSheet(sheetRow, column.athletes),
        } satisfies Partner;
      })
      .filter((partner) => partner.name.trim().length > 0);
  };

  const sheetCandidates = ["06_Partenaires", "20_Partenaires", "10_Fiche Partenaire"];
  const diagnostics: string[] = [];
  let partners: Partner[] = [];

  for (const sheetName of sheetCandidates) {
    try {
      const result = await sheets.spreadsheets.values.get({
        spreadsheetId: getSpreadsheetId(),
        range: `'${sheetName}'!A1:AZ300`,
      });
      const parsed = parseRows((result.data.values ?? []) as string[][], sheetName);
      diagnostics.push(`${sheetName}:${parsed.length}`);
      if (parsed.length > 0) {
        partners = parsed;
        break;
      }
    } catch {
      diagnostics.push(`${sheetName}:error`);
    }
  }

  if (partners.length === 0) {
    console.warn(`[partners] Aucun partenaire trouve. Diagnostics: ${diagnostics.join(", ")}`);
    return [];
  }

  const formEntries = await buildPartnerFormEntries(sheets, getSpreadsheetId());
  const existingKeys = new Set<string>();

  for (const partner of partners) {
    const normalizedPartnerEmail = normalize(partner.email);
    if (normalizedPartnerEmail) {
      existingKeys.add(`email:${normalizedPartnerEmail}`);
    }
    const identity = normalizeNameKey([partner.name, partner.contact].filter(Boolean).join(" "));
    if (identity) {
      existingKeys.add(`identity:${identity}`);
    }
  }

  const findExistingPartnerIndex = (entry: PartnerFormEntry): number => {
    const normalizedEmail = normalize(entry.email);
    if (normalizedEmail) {
      const byEmail = partners.findIndex((partner) => normalize(partner.email) === normalizedEmail);
      if (byEmail >= 0) return byEmail;
    }

    const normalizedIdentity = normalizeNameKey([entry.name, entry.contact].filter(Boolean).join(" "));
    if (normalizedIdentity) {
      const byIdentity = partners.findIndex((partner) => {
        const partnerIdentity = normalizeNameKey([partner.name, partner.contact].filter(Boolean).join(" "));
        return partnerIdentity === normalizedIdentity;
      });
      if (byIdentity >= 0) return byIdentity;
    }

    return -1;
  };

  const fillIfMissing = (current: string, incoming: string): string => {
    const currentText = current.trim();
    if (currentText) return current;
    return incoming.trim();
  };

  const enrichPartnerWithFormEntry = (partner: Partner, entry: PartnerFormEntry): Partner => {
    const relationType = fillIfMissing(partner.relationType ?? "", entry.relationType);
    const type = fillIfMissing(partner.type ?? "", relationType);
    return {
      ...partner,
      name: fillIfMissing(partner.name, entry.name),
      relationType,
      type,
      expertKlique: partner.expertKlique || entry.expertKlique,
      contact: fillIfMissing(partner.contact, entry.contact),
      email: fillIfMissing(partner.email, entry.email),
      phone: fillIfMissing(partner.phone, entry.phone),
      website: fillIfMissing(partner.website, entry.website),
      instagram: fillIfMissing(partner.instagram, entry.instagram),
      description: fillIfMissing(partner.description, entry.description),
      benefitType: fillIfMissing(partner.benefitType ?? "", entry.benefitType) || undefined,
      benefits: fillIfMissing(partner.benefits, entry.benefits),
      collaboration: fillIfMissing(partner.collaboration ?? "", entry.collaboration) || undefined,
      communicationConsent: fillIfMissing(partner.communicationConsent ?? "", entry.communicationConsent) || undefined,
      logoUrl: fillIfMissing(partner.logoUrl ?? "", entry.logoUrl) || undefined,
    };
  };

  for (const entry of formEntries) {
    const normalizedEmail = normalize(entry.email);
    const normalizedIdentity = normalizeNameKey([entry.name, entry.contact].filter(Boolean).join(" "));
    const duplicateByEmail = normalizedEmail && existingKeys.has(`email:${normalizedEmail}`);
    const duplicateByIdentity = normalizedIdentity && existingKeys.has(`identity:${normalizedIdentity}`);

    if (duplicateByEmail || duplicateByIdentity) {
      const existingIndex = findExistingPartnerIndex(entry);
      if (existingIndex >= 0) {
        partners[existingIndex] = enrichPartnerWithFormEntry(partners[existingIndex], entry);
      }
      continue;
    }

      const pendingPartner = {
        row: 0,
        id: stableKey(`${entry.name}-${entry.contact || entry.email || "partner"}`),
        name: entry.name,
        relationType: entry.relationType,
        type: entry.relationType,
        category: "Non renseigne",
        expertKlique: entry.expertKlique,
        contact: entry.contact,
        contactRole: "",
        email: entry.email,
        phone: entry.phone,
        website: entry.website,
        instagram: entry.instagram,
        description: entry.description,
        benefitType: entry.benefitType || undefined,
        benefits: entry.benefits,
        benefitDetails: entry.benefits || undefined,
        collaboration: entry.collaboration || undefined,
        communicationConsent: entry.communicationConsent || undefined,
        logoUrl: entry.logoUrl || undefined,
        notes: "",
        status: entry.moderationStatus === "approved" ? "Actif" : "À valider",
        athletes: "",
        sourceRow: entry.sourceRow,
        moderationStatus: entry.moderationStatus || "pending",
        approvedPartnerRow: entry.approvedPartnerRow ?? null,
        moderatedAt: entry.moderatedAt,
        moderatedBy: entry.moderatedBy,
        moderationNotes: entry.moderationNotes,
      } as Partner & {
        sourceRow: number;
        moderationStatus: string;
        approvedPartnerRow?: number | null;
        moderatedAt?: string;
        moderatedBy?: string;
        moderationNotes?: string;
      };

      partners.push(pendingPartner);
  }

  return partners;
}

export async function getEcosystemPartnersFrom06Partenaires(): Promise<Partner[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: "'06_Partenaires'!A4:Z",
  });

  const valueAt = (sheetRow: unknown[], index: number): string => String(sheetRow[index] ?? "").trim();

  return ((response.data.values ?? []) as string[][])
    .map((sheetRow, index) => {
      const rowNumber = index + 4;
      const relationType = valueAt(sheetRow, 1);
      const memberOffer = valueAt(sheetRow, 19);

      return {
        row: rowNumber,
        id: isPartnerUuid(valueAt(sheetRow, 25))
          ? valueAt(sheetRow, 25)
          : valueAt(sheetRow, 0) || `partner-${rowNumber}`,
        name: valueAt(sheetRow, 0),
        relationType,
        type: relationType,
        category: valueAt(sheetRow, 2) || "Non renseigne",
        expertKlique: normalize(relationType).includes("expert"),
        contactName: valueAt(sheetRow, 3),
        contact: valueAt(sheetRow, 3),
        contactRole: valueAt(sheetRow, 4),
        email: valueAt(sheetRow, 5),
        phone: valueAt(sheetRow, 6),
        website: valueAt(sheetRow, 7),
        instagram: "",
        description: memberOffer,
        benefitType: "",
        benefits: memberOffer,
        benefitDetails: memberOffer,
        firstContactDate: "",
        kliqueArrivalDate: valueAt(sheetRow, 24),
        lastContact: "",
        nextFollowUp: "",
        nextAction: "",
        estimatedValueChf: "",
        contractSigned: "",
        collaborationStart: "",
        collaborationEnd: "",
        collaboration: "",
        communicationConsent: "",
        logoUrl: "",
        counterparts: "",
        notes: "",
        status: valueAt(sheetRow, 10) || "Actif",
        usageType: undefined,
        usageLimit: undefined,
        strategicPriority: "",
        potential: "",
        nextContactObjective: "",
        athletes: valueAt(sheetRow, 9),
        memberOffer,
      } satisfies Partner;
    })
    .filter((partner) => partner.name.trim().length > 0);
}

export async function getAthleteEcosystemPartnersFromGoogleSheets(): Promise<Partner[]> {
  return getEcosystemPartnersFrom06Partenaires();
}

export async function getPartnerApplicationBySourceRow(sourceRow: number): Promise<{
  row: number;
  values: string[];
  headers: string[];
  moderation: Record<string, number>;
}> {
  if (!sourceRow || sourceRow < 2) {
    throw new Error("sourceRow invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "'Forms_Partenaires_Responses'!A1:Z500",
  });

  const rows = (response.data.values ?? []) as string[][];
  if (rows.length < sourceRow) {
    throw new Error("Demande partenaire introuvable.");
  }

  const headers = (rows[0] ?? []).map((value) => String(value ?? ""));
  const row = rows[sourceRow - 1] ?? [];
  const moderation = resolvePartnerModerationMap(headers);

  return {
    row: sourceRow,
    values: row,
    headers,
    moderation,
  };
}

async function updatePartnerApplicationModeration(
  sourceRow: number,
  values: Partial<Record<keyof typeof partnerModerationHeaderNames, string | number | null>>
): Promise<void> {
  if (!sourceRow || sourceRow < 2) {
    throw new Error("sourceRow invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();
  const { columnMap } = await ensurePartnerModerationColumns(sheets, spreadsheetId);

  const headerFields = [
    partnerModerationHeaderNames.moderationStatus,
    partnerModerationHeaderNames.moderatedAt,
    partnerModerationHeaderNames.moderatedBy,
    partnerModerationHeaderNames.moderationNotes,
    partnerModerationHeaderNames.approvedPartnerRow,
  ] as const;

  const writeValues = headerFields.map((fieldName) => {
    const index = columnMap[fieldName === "moderation_status" ? "moderationStatus" : fieldName === "moderated_at" ? "moderatedAt" : fieldName === "moderated_by" ? "moderatedBy" : fieldName === "moderation_notes" ? "moderationNotes" : "approvedPartnerRow"];
    const raw = values[fieldName as keyof typeof values];
    return index >= 0 ? String(raw ?? "") : "";
  });

  const startColumn = Math.min(...Object.values(columnMap).filter((index) => index >= 0));
  const endColumn = Math.max(...Object.values(columnMap).filter((index) => index >= 0));
  const startLetter = toLetters(startColumn + 1);
  const endLetter = toLetters(endColumn + 1);

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'Forms_Partenaires_Responses'!${startLetter}${sourceRow}:${endLetter}${sourceRow}`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [writeValues],
    },
  });
}

export async function approvePartnerApplication({
  sourceRow,
  editedData,
  adminName,
  moderationNotes,
}: {
  sourceRow: number;
  editedData: Partial<{
    name: string;
    contact: string;
    email: string;
    phone: string;
    website: string;
    instagram: string;
    description: string;
    benefits: string;
    benefitType: string;
    collaboration: string;
    communicationConsent: string;
    logoUrl: string;
    relationType: string;
    expertKlique: boolean;
  }>;
  adminName?: string;
  moderationNotes?: string;
}): Promise<{ sourceRow: number; status: "approved"; approvedPartnerRow: number | null; }> {
  if (!sourceRow || sourceRow < 2) {
    throw new Error("sourceRow invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();
  const { values: sourceValues } = await getPartnerApplicationBySourceRow(sourceRow);

  const mergedName = String(editedData.name ?? sourceValues[0] ?? "").trim();
  const mergedContact = String(editedData.contact ?? sourceValues[1] ?? "").trim();
  const mergedEmail = String(editedData.email ?? sourceValues[2] ?? "").trim();
  const mergedPhone = String(editedData.phone ?? sourceValues[3] ?? "").trim();
  const mergedWebsite = String(editedData.website ?? sourceValues[4] ?? "").trim();
  const mergedInstagram = String(editedData.instagram ?? sourceValues[5] ?? "").trim();
  const mergedDescription = String(editedData.description ?? sourceValues[6] ?? "").trim();
  const mergedBenefits = String(editedData.benefits ?? sourceValues[7] ?? "").trim();
  const mergedRelationType = String(editedData.relationType ?? "Partenaire").trim() || "Partenaire";

  const approvedRow = await findOrCreateApprovedPartnerRow({
    name: mergedName,
    contact: mergedContact,
    email: mergedEmail,
    phone: mergedPhone,
    website: mergedWebsite,
    instagram: mergedInstagram,
    description: mergedDescription,
    benefits: mergedBenefits,
    relationType: mergedRelationType,
    expertKlique: Boolean(editedData.expertKlique),
    category: "Non renseigne",
  });

  const timestamp = new Date().toISOString();
  await updatePartnerApplicationModeration(sourceRow, {
    moderationStatus: "approved",
    moderatedAt: timestamp,
    moderatedBy: adminName || "admin",
    moderationNotes: moderationNotes ?? "",
    approvedPartnerRow: String(approvedRow),
  });

  return {
    sourceRow,
    status: "approved",
    approvedPartnerRow: approvedRow,
  };
}

async function findOrCreateApprovedPartnerRow(partner: {
  name: string;
  contact: string;
  email: string;
  phone: string;
  website: string;
  instagram: string;
  description: string;
  benefits: string;
  relationType: string;
  expertKlique: boolean;
  category: string;
}): Promise<number> {
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const spreadsheetId = getSpreadsheetId();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "'06_Partenaires'!A1:Z300",
  });

  const rows = (response.data.values ?? []) as string[][];
  if (rows.length < 2) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: "'06_Partenaires'!A:Z",
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [[
          partner.name,
          partner.relationType,
          partner.category,
          partner.contact,
          "",
          partner.email,
          partner.phone,
          partner.website,
          partner.instagram,
          partner.description,
          "Actif",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          partner.benefits,
          "",
          "",
          "",
          "",
          "",
          "",
        ]],
      },
    });
    return 4;
  }

  const identityKey = normalizeNameKey([partner.name, partner.contact].filter(Boolean).join(" "));
  const emailKey = normalize(partner.email);

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    const candidateName = String(row[0] ?? "").trim();
    const candidateContact = String(row[3] ?? "").trim();
    const candidateEmail = String(row[5] ?? "").trim();
    const candidateIdentity = normalizeNameKey([candidateName, candidateContact].filter(Boolean).join(" "));
    const candidateEmailKey = normalize(candidateEmail);

    if ((emailKey && candidateEmailKey && emailKey === candidateEmailKey) || (identityKey && candidateIdentity && identityKey === candidateIdentity)) {
      return i + 1;
    }
  }

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "'06_Partenaires'!A:Z",
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[
        partner.name,
        partner.relationType,
        partner.category,
        partner.contact,
        "",
        partner.email,
        partner.phone,
        partner.website,
        partner.instagram,
        partner.description,
        "Actif",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        partner.benefits,
        "",
        "",
        "",
        "",
        "",
        "",
      ]],
    },
  });

  return rows.length + 3;
}

export async function rejectPartnerApplication({
  sourceRow,
  adminName,
  moderationNotes,
}: {
  sourceRow: number;
  adminName?: string;
  moderationNotes?: string;
}): Promise<{ sourceRow: number; status: "rejected"; }> {
  if (!sourceRow || sourceRow < 2) {
    throw new Error("sourceRow invalide.");
  }

  const timestamp = new Date().toISOString();
  await updatePartnerApplicationModeration(sourceRow, {
    moderationStatus: "rejected",
    moderatedAt: timestamp,
    moderatedBy: adminName || "admin",
    moderationNotes: moderationNotes ?? "",
    approvedPartnerRow: "",
  });

  return {
    sourceRow,
    status: "rejected",
  };
}

export async function addPartnerToGoogleSheets(
  partner: NewPartner
): Promise<{ partnerId: string; row: number }> {
  const partnerId = randomUUID();
  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const headerResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: "'06_Partenaires'!A1:Z3",
  });
  const headerRows = (headerResponse.data.values ?? []) as unknown[][];
  const normalizePartnerHeader = (value: unknown) => normalize(value)
    .replace(/[?()]/g, "")
    .replace(/[\/|_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const headerRowIndex = headerRows.findIndex((row) => row.some((value) => {
    const header = normalizePartnerHeader(value);
    return header === "nom" || header === "nom partenaire";
  }));
  if (headerRowIndex < 0) {
    throw new Error("En-têtes de la feuille 06_Partenaires introuvables.");
  }

  const headerRow = headerRows[headerRowIndex];
  if (normalizePartnerHeader(headerRow[25]) !== "partner id") {
    await sheets.spreadsheets.values.update({
      spreadsheetId: getSpreadsheetId(),
      range: `'06_Partenaires'!Z${headerRowIndex + 1}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["Partner ID"]] },
    });
  }
  const valuesByHeader: Record<string, string> = {
    nom: partner.name,
    "nom partenaire": partner.name,
    type: partner.relationType ?? partner.type ?? (partner.expertKlique ? "Expert" : "Partenaire"),
    "type de relation": partner.relationType ?? partner.type ?? (partner.expertKlique ? "Expert" : "Partenaire"),
    categorie: partner.category,
    "expert klique": partner.expertKlique ? "Oui" : "Non",
    "contact principal": partner.contact,
    contact: partner.contact,
    email: partner.email,
    "e mail": partner.email,
    telephone: partner.phone,
    tel: partner.phone,
    description: partner.description,
    services: partner.services ?? "",
    prestations: partner.services ?? "",
    "offre avantage membres": partner.benefits,
    "avantage membres": partner.benefits,
    avantages: partner.benefits,
    benefits: partner.benefits,
    "site web": partner.website,
    "site internet": partner.website,
    website: partner.website,
    instagram: partner.instagram,
    statut: partner.status,
    notes: partner.notes,
    "athletes concernes": partner.athletes,
    athletes: partner.athletes,
    "partner id": partnerId,
    "id partenaire": partnerId,
    "partner uuid": partnerId,
  };
  const fixedColumnValues = Array.from({ length: 26 }, () => "");
  fixedColumnValues[0] = partner.name;
  fixedColumnValues[1] = partner.relationType ?? partner.type ?? (partner.expertKlique ? "Expert" : "Partenaire");
  fixedColumnValues[2] = partner.category;
  fixedColumnValues[3] = partner.contact;
  fixedColumnValues[5] = partner.email;
  fixedColumnValues[6] = partner.phone;
  fixedColumnValues[7] = partner.website;
  fixedColumnValues[8] = partner.description || partner.services || "";
  fixedColumnValues[9] = partner.athletes;
  fixedColumnValues[10] = partner.status;
  fixedColumnValues[19] = partner.benefits;
  fixedColumnValues[25] = partnerId;
  const appendValues = Array.from({ length: 26 }, (_, index) => {
    if (index === 25) return partnerId;
    const header = normalizePartnerHeader(headerRow[index]);
    return valuesByHeader[header] ?? fixedColumnValues[index];
  });

  const appendResponse = await sheets.spreadsheets.values.append({
    spreadsheetId: getSpreadsheetId(),
    range: "'06_Partenaires'!A:Z",
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [appendValues],
    },
  });
  const updatedRange = appendResponse.data.updates?.updatedRange ?? "";
  const rowMatch = updatedRange.match(/(\d+)(?::[A-Z]+\d+)?$/i);
  const row = rowMatch ? Number(rowMatch[1]) : 0;
  if (!Number.isInteger(row) || row < 4) {
    throw new Error("La ligne créée dans Google Sheets n’a pas pu être confirmée.");
  }

  const persistedRowResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: `'06_Partenaires'!A${row}:Z${row}`,
  });
  const persistedRow = persistedRowResponse.data.values?.[0] ?? [];
  const persistedPartnerId = String(persistedRow[0] ?? "").trim();
  const persistedEmail = String(persistedRow[5] ?? "").trim();
  const persistedUuid = String(persistedRow[25] ?? "").trim();
  if (!persistedPartnerId || persistedPartnerId !== partner.name.trim() || persistedEmail !== partner.email.trim() || persistedUuid !== partnerId) {
    throw new Error("La ressource créée n’a pas pu être confirmée dans 06_Partenaires.");
  }

  const createdPartner = (await getEcosystemPartnersFrom06Partenaires())
    .find((candidate) => candidate.row === row);
  if (!createdPartner || createdPartner.email.trim() !== persistedEmail) {
    throw new Error("La ressource créée n’est pas disponible dans la source Écosystème.");
  }

  return { partnerId, row };
}

export async function updatePartnerInGoogleSheets(
  update: PartnerUpdate
): Promise<void> {
  if (!update.row || update.row < 4) {
    throw new Error("Ligne partenaire invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const row = update.row;

  const headerResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: "'06_Partenaires'!A1:Z3",
  });
  const headerRows = (headerResponse.data.values ?? []) as unknown[][];
  const headerRow = headerRows.find((candidate) => candidate.some((value) => {
    const header = normalize(value);
    return header === "nom" || header === "nom partenaire";
  })) ?? [];
  const normalizedHeaders = headerRow.map((value) => normalize(value).replace(/[?()]/g, "").replace(/[\/|_-]/g, " ").replace(/\s+/g, " ").trim());
  const columnFor = (names: string[], fallback: number): number => {
    const index = normalizedHeaders.findIndex((header) => names.includes(header));
    return index >= 0 ? index : fallback;
  };

  const currentResponse = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range: `'06_Partenaires'!A${row}:Z${row}`,
  });

  const current = currentResponse.data.values?.[0] ?? [];
  const next = Array.from({ length: 26 }, (_, index) => current[index] ?? "");
  const set = (value: unknown, names: string[], fallback: number) => {
    if (value !== undefined) next[columnFor(names, fallback)] = value;
  };
  set(update.name, ["nom", "nom partenaire"], 0);
  set(update.expertKlique === undefined ? undefined : update.expertKlique ? "Expert" : "Partenaire", ["type", "type de relation"], 1);
  set(update.category, ["categorie"], 2);
  set(update.contact, ["contact principal", "contact"], 3);
  set(update.email, ["email", "e mail"], 5);
  set(update.phone, ["telephone", "tel"], 6);
  set(update.website, ["site", "site web", "site internet", "website"], 7);
  set(update.description, ["description"], 8);
  set(update.athletes, ["athletes concernes", "athletes"], 9);
  set(update.status, ["statut"], 10);
  set(update.benefits, ["offre avantage membres", "avantage membres", "avantages", "benefits"], 19);
  set(update.instagram, ["instagram"], 20);
  set(update.notes, ["notes"], 21);

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range: `'06_Partenaires'!A${row}:Z${row}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [next] },
  });
}

export async function deletePartnerFromGoogleSheets(
  row: number
): Promise<void> {
  if (!row || row < 4) {
    throw new Error("Ligne partenaire invalide.");
  }

  const sheets = google.sheets({ version: "v4", auth: getAuth() });
  const metadata = await sheets.spreadsheets.get({
    spreadsheetId: getSpreadsheetId(),
    fields: "sheets.properties",
  });

  const sheet = metadata.data.sheets?.find(
    (item) => item.properties?.title === "20_Partenaires"
  );

  const sheetId = sheet?.properties?.sheetId;
  if (sheetId === undefined) {
    throw new Error("Onglet 20_Partenaires introuvable.");
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: getSpreadsheetId(),
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: "ROWS",
              startIndex: row - 1,
              endIndex: row,
            },
          },
        },
      ],
    },
  });
}
