import {
  agentMandatePermissions,
  type AgentMandatePermission,
} from "./domain";

export const agentPermissionDetails: Record<
  AgentMandatePermission,
  { label: string; description: string }
> = {
  profile: {
    label: "Profil sportif",
    description: "Parcours, club, poste et informations sportives autorisées.",
  },
  statistics: {
    label: "Statistiques",
    description: "Résultats, performances et évolution disponibles dans le Player Passport.",
  },
  media: {
    label: "Médias",
    description: "Consultation des photos et vidéos présentes dans les espaces autorisés.",
  },
  contact: {
    label: "Coordonnées",
    description: "Droit prévu pour les coordonnées autorisées, sans partage automatique.",
  },
  availability: {
    label: "Disponibilité",
    description: "Situation sportive actuelle et disponibilité future communiquée.",
  },
  documents: {
    label: "Documents",
    description: "Droit prévu pour les documents autorisés, sans partage automatique.",
  },
  exports: {
    label: "Exports",
    description: "Téléchargement des présentations sportives lorsque l’export est disponible.",
  },
  third_party_presentation: {
    label: "Présentation à des tiers",
    description: "Partage dans les dossiers sécurisés destinés aux clubs et recruteurs.",
  },
};

export const agentProfileDependentPermissions: AgentMandatePermission[] = [
  "statistics",
  "media",
  "documents",
  "exports",
  "third_party_presentation",
];

export const hasValidAgentPermissionDependencies = (
  permissions: AgentMandatePermission[],
): boolean => {
  const selected = new Set(permissions);
  return agentProfileDependentPermissions.every((permission) =>
    !selected.has(permission) || selected.has("profile"));
};

export const normalizeAgentPermissionSelection = (
  permissions: AgentMandatePermission[],
  allowedPermissions: AgentMandatePermission[],
): AgentMandatePermission[] => {
  const allowed = new Set(allowedPermissions);
  const selected = new Set(
    permissions.filter((permission) => allowed.has(permission)),
  );
  if (
    agentProfileDependentPermissions.some((permission) => selected.has(permission))
    && allowed.has("profile")
  ) {
    selected.add("profile");
  }
  if (!selected.has("profile")) {
    agentProfileDependentPermissions.forEach((permission) => selected.delete(permission));
  }
  return agentMandatePermissions.filter((permission) => selected.has(permission));
};
