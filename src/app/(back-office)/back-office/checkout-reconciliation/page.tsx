import { notFound } from "next/navigation";

import { PageHeader } from "@/components/back-office/page-header";
import { StationCheckoutReconciliation } from
  "@/features/pos/station-checkout-reconciliation";
import { requireBackOfficePermission } from "@/lib/auth/dal";

export const metadata = { title: "Station Sale Reconciliation" };

export default async function CheckoutReconciliationPage() {
  if (process.env.TINDIO_TSO_5_WEB_ENABLED !== "true") notFound();
  await requireBackOfficePermission("approvals.authorize");
  return <div className="space-y-6">
    <PageHeader eyebrow="Station custody" title="Station sale reconciliation"
      description="Resolve a station cash sale whose checkout result is still unknown." />
    <StationCheckoutReconciliation />
  </div>;
}
