import { z } from "zod";

const publicEnvironmentSchema = z.object({ NEXT_PUBLIC_APP_URL: z.url() });
export function getPublicEnvironment() {
  const result = publicEnvironmentSchema.safeParse({ NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL });
  if (!result.success) throw new Error("TINDIO requires a valid NEXT_PUBLIC_APP_URL.");
  return result.data;
}
