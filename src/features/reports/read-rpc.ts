import "server-only";

import type { BusinessContext } from "@/lib/auth/dal";

/** Only for the audited, read-only dashboard and reporting snapshot RPCs. */
export async function retryNeonReportingRead<
  Result extends { error: { code?: string; message: string } | null },
>(
  context: Pick<BusinessContext, "permissions">,
  permission: "dashboard.view" | "reports.view",
  read: () => PromiseLike<Result>,
): Promise<Result> {
  const first = await read();
  if (
    process.env.TINDIO_AUTH_PROVIDER !== "neon"
    || !context.permissions.includes(permission)
    || first.error?.code !== "42501"
    || !["Dashboard access is required.", "Reporting access is required."].includes(first.error.message)
  ) {
    return first;
  }

  // A cold Neon backend can lose claims inside nested identity helpers.
  // Retry this read once with the same JWT; SQL still decides access each time.
  return read();
}
