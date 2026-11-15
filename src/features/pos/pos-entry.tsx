"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { listPosDeviceIdentities } from "@/features/offline/offline-store";
import { PosV2TerminalShell } from "@/features/pos/pos-v2-terminal-shell";

export function PosEntry({ stationFirst }: { stationFirst: boolean }) {
  const router = useRouter();
  const [checking, setChecking] = useState(stationFirst);
  useEffect(() => {
    if (!stationFirst) return;
    let cancelled = false;
    void listPosDeviceIdentities().then((identities) => {
      if (cancelled) return;
      if (identities.length) router.replace("/pos/station");
      else setChecking(false);
    }).catch(() => { if (!cancelled) setChecking(false); });
    return () => { cancelled = true; };
  }, [router, stationFirst]);
  if (checking) return <main className="grid min-h-svh place-items-center p-6">
    <p role="status" className="text-sm text-muted-foreground">Checking station enrollment…</p>
  </main>;
  return <PosV2TerminalShell />;
}
