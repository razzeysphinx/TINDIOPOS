import { notFound } from "next/navigation";

import { WebStationAccess } from "@/features/pos/web-station-access";

export const metadata = { title: "Station access" };
export const dynamic = "force-dynamic";

export default function StationPage() {
  if (process.env.TINDIO_TSO_5_WEB_ENABLED !== "true") notFound();
  return <WebStationAccess />;
}
