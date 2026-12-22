import { neon } from "@neondatabase/serverless";
import { resolvePostgresTarget } from "@/lib/postgres-config";

export const getAgentSql = () => {
  const sql = neon(resolvePostgresTarget().databaseUrl);
  return new Proxy(sql, {
    apply(target, thisArgument, argumentsList) {
      const result = Reflect.apply(target, thisArgument, argumentsList);
      return Promise.resolve(result).catch((error: unknown) => {
        const errorCode = typeof error === "object" && error !== null && "code" in error
          ? String(error.code)
          : "unknown";
        console.error("[agent_postgres] query failed", { errorCode });
        throw new Error("Le service Agent est momentanément indisponible.");
      });
    },
  });
};
