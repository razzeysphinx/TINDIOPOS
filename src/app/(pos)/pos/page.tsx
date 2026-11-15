import { PosEntry } from "@/features/pos/pos-entry";

export const metadata = { title: "Point of sale" };
export const dynamic = "force-dynamic";

export default function PosPage() {
  return (
    <PosEntry stationFirst={process.env.TINDIO_TSO_5_WEB_ENABLED === "true"} />
  );
}
