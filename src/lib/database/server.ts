import "server-only";
import { getNeonReadOnlyToken } from "@/lib/auth/neon-read-only-token";
import { createPosV2DatabaseClient } from "@/lib/database/client";

export async function createClient(options: { headers?: Record<string, string> } = {}) {
  const token = await getNeonReadOnlyToken();
  if (!token) throw new Error("A verified Neon session is required.");
  return createPosV2DatabaseClient(token, options);
}
