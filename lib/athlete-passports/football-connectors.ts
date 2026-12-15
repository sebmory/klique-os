export const isAsfAffFootballConnectorEnabled = (
  value: string | undefined =
    process.env.KLIQUE_FOOTBALL_ASF_AFF_CONNECTOR_ENABLED,
): boolean => value === "true";

export const isFootstatsFootballConnectorEnabled = (
  value: string | undefined =
    process.env.KLIQUE_FOOTBALL_FOOTSTATS_CONNECTOR_ENABLED,
): boolean => value === "true";

export const footballConnectorState = () => ({
  asfAff: {
    enabled: isAsfAffFootballConnectorEnabled(),
    environmentVariable: "KLIQUE_FOOTBALL_ASF_AFF_CONNECTOR_ENABLED",
  },
  footstats: {
    enabled: isFootstatsFootballConnectorEnabled(),
    environmentVariable: "KLIQUE_FOOTBALL_FOOTSTATS_CONNECTOR_ENABLED",
  },
});
