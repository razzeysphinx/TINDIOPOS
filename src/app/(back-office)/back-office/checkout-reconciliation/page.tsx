import { notFound } from "next/navigation";

import { PageHeader } from "@/components/back-office/page-header";
import { StationCheckoutReconciliation } from
  "@/features/pos/station-checkout-reconciliation";
import { requireBackOfficePermission } from "@/lib/auth/dal";

export const metadata = { title: "Station Sale Reconciliation" };

export default async function CheckoutReconciliationPage({ searchParams }: {
  searchParams: Promise<{ key?: string | string[]; session?: string | string[] }>;
}) {
  if (process.env.TINDIO_TSO_5_WEB_ENABLED !== "true") notFound();
  await requireBackOfficePermission("approvals.authorize");
  const query = await searchParams;
  const key = typeof query.key === "string" && /^[0-9a-f-]{36}$/i.test(query.key)
    ? query.key : "";
  const sessionId = typeof query.session === "string" && /^[0-9a-f-]{36}$/i.test(query.session)
    ? query.session : "";
  return <div className="space-y-6">
    <PageHeader eyebrow="Station custody" title="Station sale reconciliation"
      description="Resolve a station cash sale whose checkout result is still unknown." />
    <StationCheckoutReconciliation initialKey={key} initialSessionId={sessionId} />
  </div>;
}
