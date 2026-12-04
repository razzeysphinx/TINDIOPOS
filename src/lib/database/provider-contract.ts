export type DatabaseProvider = "neon";

export function resolveDatabaseProvider(environment: NodeJS.ProcessEnv): DatabaseProvider {
  if (environment.TINDIO_DATABASE_PROVIDER && environment.TINDIO_DATABASE_PROVIDER !== "neon") {
    throw new Error("TINDIO requires the Neon database provider.");
  }
  const url = new URL(environment.NEON_DATA_API_URL ?? "");
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Neon database mode requires a valid server-side NEON_DATA_API_URL.");
  }
  return "neon";
}
