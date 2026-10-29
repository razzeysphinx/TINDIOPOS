import { ShiftWorkspacePage } from "@/app/_components/shift-workspace-page";
import { requireBackOfficePermission } from "@/lib/auth/dal";

export const metadata = { title: "Shift Reports" };

export default async function ShiftsPage({
  searchParams,
}: {
  searchParams: Promise<{ employee?: string; end?: string; register?: string; start?: string; store?: string }>;
}) {
  await requireBackOfficePermission(["shifts.view_history", "settings.manage"]);
  return <ShiftWorkspacePage mode="reports" searchParams={await searchParams} />;
}
