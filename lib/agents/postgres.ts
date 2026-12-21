import { neon } from "@neondatabase/serverless";
import { resolvePostgresTarget } from "@/lib/postgres-config";

export const getAgentSql = () => neon(resolvePostgresTarget().databaseUrl);
