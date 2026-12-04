import "server-only";
import { z } from "zod";
import { resolveDatabaseProvider } from "@/lib/database/provider-contract";

const schema = z.object({ TINDIO_DATABASE_PROVIDER: z.literal("neon"), NEON_DATA_API_URL: z.url() });
export type DatabaseEnvironment = z.infer<typeof schema>;
export function getDatabaseEnvironment(): DatabaseEnvironment {
  return schema.parse({ TINDIO_DATABASE_PROVIDER: resolveDatabaseProvider(process.env), NEON_DATA_API_URL: process.env.NEON_DATA_API_URL });
}
