"use client";

import { useCallback, useEffect, useState } from "react";

import { posStationCashCatalogSuccessSchema,
  type PosStationCashCatalog } from "@tindio/contracts/station-cash-catalog";
import type { PosOperatorGrantResponse } from "@tindio/contracts/station-operator";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PosDeviceIdentity } from "@/features/offline/offline-store";
import { stationPost } from "@/features/pos/web-station-api";

type ActiveGrant = Extract<PosOperatorGrantResponse, { ok: true }>;

export function WebStationCashCatalog({ identity, grant, storeId, registerId, onAccessLost }: {
  identity: PosDeviceIdentity;
  grant: ActiveGrant;
  storeId: string;
  registerId: string;
  onAccessLost: () => void;
}) {
  const [search, setSearch] = useState("");
  const [catalog, setCatalog] = useState<PosStationCashCatalog | null>(null);
  const [status, setStatus] = useState("Loading cash catalog…");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (query: string) => {
    setLoading(true);
    try {
      const data = await stationPost<unknown>("catalog/cash", identity,
        { grant: grant.grant, search: query, limit: 50 });
      const parsed = posStationCashCatalogSuccessSchema.safeParse(data);
      if (!parsed.success) {
        const reason = data && typeof data === "object" && "reason" in data
          ? data.reason : null;
        if (["GRANT_REVOKED", "GRANT_EXPIRED", "POLICY_CHANGED",
          "PERMISSION_CHANGED", "OPERATOR_LOCKED", "STATION_REVOKED"].includes(String(reason))) {
          onAccessLost();
        }
        setCatalog(null);
        setStatus("Cash catalog is unavailable. Verify station access and retry.");
        return;
      }
      if (parsed.data.organizationId !== identity.organizationId
        || parsed.data.storeId !== storeId
        || parsed.data.registerId !== registerId
        || parsed.data.operatorSessionId !== grant.sessionId) {
        onAccessLost();
        setCatalog(null);
        setStatus("Station scope changed. Verify access again.");
        return;
      }
      setCatalog(parsed.data);
      setStatus(parsed.data.items.length ? "Available products for this location."
        : "No matching products at this location.");
    } catch {
      setCatalog(null);
      setStatus("Cash catalog is unavailable. Check the connection and retry.");
    } finally { setLoading(false); }
  }, [grant.grant, grant.sessionId, identity, onAccessLost, registerId, storeId]);

  useEffect(() => { void load(""); }, [load]);

  const formatMoney = (minor: number) => catalog
    ? new Intl.NumberFormat(undefined, { style: "currency",
      currency: catalog.currencyCode }).format(minor / 100) : String(minor);

  return <section className="space-y-3 border-t pt-4" aria-labelledby="station-catalog-title">
    <h2 id="station-catalog-title" className="font-semibold">Cash sale catalog</h2>
    <form className="flex gap-2" onSubmit={(event) => {
      event.preventDefault(); void load(search);
    }}>
      <div className="min-w-0 flex-1 space-y-1"><Label htmlFor="station-catalog-search">Search products</Label>
        <Input id="station-catalog-search" value={search} maxLength={80}
          onChange={(event) => setSearch(event.target.value)} /></div>
      <Button type="submit" disabled={loading} className="self-end">Search</Button>
    </form>
    <p role="status" className="text-sm text-muted-foreground">{status}</p>
    {catalog ? <>
      <ul className="max-h-72 space-y-2 overflow-y-auto text-sm">
        {catalog.items.map((item) => <li key={`${item.productId}:${item.variantId ?? "simple"}`}
          className="flex items-center justify-between gap-3 rounded-md border p-2">
          <span className="min-w-0 truncate">{item.name}</span>
          <span className="shrink-0">{formatMoney(item.priceMinor)}</span>
        </li>)}
      </ul>
      <p className="text-xs text-muted-foreground">
        {catalog.cashPaymentMethods.length} cash method{catalog.cashPaymentMethods.length === 1 ? "" : "s"} available.
        Checkout will be enabled after the station sale flow is connected.
      </p>
    </> : null}
  </section>;
}
