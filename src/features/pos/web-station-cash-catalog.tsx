"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { initialStationCatalogBrowse, stationCatalogQuery, stationCatalogPageMatches,
  posStationCashCatalogSuccessSchema, type PosStationCashCatalog,
  type StationCatalogBrowse } from "@tindio/contracts/station-cash-catalog";
import type { PosOperatorGrantResponse } from "@tindio/contracts/station-operator";
import type { StationActionGate } from "@tindio/contracts/station-shift";
import type { StationReceiptReference } from "@tindio/contracts/station-receipt";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Barcode, Search, Star } from "lucide-react";
import type { PosDeviceIdentity } from "@/features/offline/offline-store";
import { stationPost } from "@/features/pos/web-station-api";
import { WebStationCashSale } from "@/features/pos/web-station-cash-sale";

import styles from "./web-station.module.css";

type ActiveGrant = Extract<PosOperatorGrantResponse, { ok: true }>;
export function WebStationCashCatalog({ destination="sell", identity, grant, storeId, registerId,
  lockAfterCheckout, onAccessLost, onCartChange, canSell, operationGate, onReceipt, onCurrency }: {
  destination?:string; identity: PosDeviceIdentity; grant: ActiveGrant; storeId: string; registerId: string;
  lockAfterCheckout: boolean; onAccessLost: () => void;
  onCartChange: (hasCart: boolean) => void; canSell: boolean;
  operationGate: StationActionGate; onReceipt: (receipt: StationReceiptReference) => void;
  onCurrency: (currency: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [barcode, setBarcode] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [catalog, setCatalog] = useState<PosStationCashCatalog | null>(null);
  const [status, setStatus] = useState("Loading products…");
  const [loading, setLoading] = useState(true);
  const [pageReady, setPageReady] = useState(false);
  const [attempt, setAttempt] = useState({ query: initialStationCatalogBrowse(), text: "" });
  const generation = useRef(0);
  const catalogCurrency = useRef<string | null>(null);
  const invalidateRequests = useCallback(() => { generation.current += 1; }, []);
  const load = useCallback(async (query: StationCatalogBrowse, text: string) => {
    const request = ++generation.current;
    setAttempt({ query, text });
    setLoading(true); setPageReady(false);
    try {
      const data = await stationPost<unknown>("catalog/cash", identity,
        { grant: grant.grant, search: text.trim(), browse: query,configurationVersion:4 });
      if (request !== generation.current) return;
      const parsed = posStationCashCatalogSuccessSchema.safeParse(data);
      if (!parsed.success) {
        const reason = data && typeof data === "object" && "reason" in data ? data.reason : null;
        if (["GRANT_REVOKED", "GRANT_EXPIRED", "POLICY_CHANGED", "PERMISSION_CHANGED",
          "OPERATOR_LOCKED", "STATION_REVOKED"].includes(String(reason))) onAccessLost();
        throw new Error("Catalog unavailable. Check station access and connection, then retry.");
      }
      if (parsed.data.organizationId !== identity.organizationId || parsed.data.storeId !== storeId
        || parsed.data.registerId !== registerId || parsed.data.operatorSessionId !== grant.sessionId
        || (catalogCurrency.current !== null && parsed.data.currencyCode !== catalogCurrency.current)
        || !stationCatalogPageMatches(parsed.data, query, text)) {
        onAccessLost(); throw new Error("Station catalog scope changed. Verify access again.");
      }
      catalogCurrency.current = parsed.data.currencyCode;
      setCatalog(parsed.data); setPageReady(true); onCurrency(parsed.data.currencyCode);
      setStatus(parsed.data.browse?.barcode
        ? "Exact barcode matches. Choose the item to add."
        : parsed.data.items.length ? "Tap an item to add it. Variants are named on their tiles."
          : "No matching products at this location. Try All items or clear the search.");
    } catch (cause) {
      if (request === generation.current) setStatus(cause instanceof Error ? cause.message : "Could not load products. Retry.");
    } finally { if (request === generation.current) setLoading(false); }
  }, [grant.grant, grant.sessionId, identity, onAccessLost, registerId, storeId, onCurrency]);
  useEffect(() => {
    const timer = setTimeout(() => void load(initialStationCatalogBrowse(), ""), 0);
    return () => { clearTimeout(timer); invalidateRequests(); };
  }, [load, invalidateRequests]);
  const page = catalog?.browse;
  const current = stationCatalogQuery(page);
  const browse = (patch: Partial<StationCatalogBrowse>) => void load({ ...current, ...patch }, page?.search ?? "");
  const controls = <div className="space-y-3" aria-busy={loading}>
    <form className={styles.catalogSearch} onSubmit={event => {
      event.preventDefault();
      void load({ ...current, barcode: null, offset: 0 }, search);
    }}>
      <div className={styles.searchField}><Label className="sr-only" htmlFor="station-catalog-search">Search products</Label>
        <Input id="station-catalog-search" value={search} maxLength={80} autoComplete="off"
          placeholder="Search products, SKU or barcode"
          onChange={event => setSearch(event.target.value)} /></div>
      <Button type="submit" disabled={loading} variant="outline" className="min-w-12" aria-label="Search products"><Search aria-hidden="true" className="size-4" /></Button>
      <Dialog.Root open={scanOpen} onOpenChange={setScanOpen}>
        <DialogTrigger type="button" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border bg-card px-3 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"><Barcode aria-hidden="true" className="size-4" />Scan</DialogTrigger>
        <DialogContent className="space-y-4 p-5">
          <DialogTitle className="pr-8">Find barcode</DialogTitle>
          <Label htmlFor="station-exact-barcode">Scan or enter exact barcode</Label>
          <Input id="station-exact-barcode" value={barcode} maxLength={80} autoComplete="off" onChange={event => setBarcode(event.target.value)} onKeyDown={event => {
            if(event.key==='Enter'){event.preventDefault();if(!loading && barcode.trim()){void load({...initialStationCatalogBrowse(),barcode:barcode.trim()},'');setScanOpen(false);}}
          }} />
          <Button type="button" disabled={loading || !barcode.trim()} onClick={() => { void load({...initialStationCatalogBrowse(),barcode:barcode.trim()},''); setScanOpen(false); }}>Find item</Button>
        </DialogContent>
      </Dialog.Root>
    </form>
    <div className={styles.catalogFilters}>
      <label className="min-w-0"><span className="sr-only">Category</span>
        <select aria-label="Product category" className="w-full min-w-0 rounded-md border px-2" value={current.categoryId ?? ""} disabled={loading}
          onChange={event => browse({ categoryId: event.target.value || null, offset: 0 })}>
          <option value="">All items</option>{page?.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select></label>
      <Button type="button" variant={current.favoritesOnly ? "default" : "outline"} aria-pressed={current.favoritesOnly}
        disabled={loading} onClick={() => browse({ favoritesOnly: !current.favoritesOnly, offset: 0 })}><Star aria-hidden="true" className="size-4" />Favorites</Button>
      {current.categoryId||current.favoritesOnly||current.barcode||page?.search||search||barcode?<Button type="button" variant="outline" disabled={loading} onClick={() => {
        setSearch(""); setBarcode(""); void load(initialStationCatalogBrowse(), "");
      }}>Clear filters</Button>:null}
    </div>
    <p role="status" className={pageReady && !loading && Boolean(catalog?.items.length) ? "sr-only" : "text-sm text-muted-foreground"}>{loading ? "Loading products…" : status}</p>
    {!loading && !pageReady ? <Button type="button" variant="outline" onClick={() => void load(attempt.query, attempt.text)}>Retry products</Button> : null}
    {page?.favoritesOnly ? <p className="text-sm text-muted-foreground">Store favorites use the existing 24-tile configuration. Product managers configure them in Back Office.</p> : null}
    {page?.unsupportedCount ? <p className="text-sm text-muted-foreground">{page.unsupportedCount} items need modifier, variable-price or fractional-quantity workflows that are not yet available on this station.</p> : null}
  </div>;
  const paging = page&&(page.offset>0||page.nextOffset!==null) ? <div className={styles.catalogPaging} aria-label="Product pages">
      <Button type="button" variant="outline" disabled={loading || page.offset === 0}
        aria-label="Previous products" onClick={() => browse({ offset: Math.max(0, page.offset - page.pageSize) })}>Previous</Button>
      <span className="text-sm text-center">{catalog?.items.length ? page.offset + 1 : 0}–{catalog?.items.length ? Math.min(page.offset + page.pageSize, page.total) : 0} of {page.total} items</span>
      <Button type="button" variant="outline" disabled={loading || page.nextOffset === null}
        aria-label="Next products" onClick={() => browse({ offset: page.nextOffset ?? 0 })}>Next</Button>
    </div> : null;
  return <section className="space-y-3" aria-label="Station selling workspace">
    {catalog ? <WebStationCashSale destination={destination} catalog={catalog} catalogControls={controls} catalogPaging={paging} productsAvailable={pageReady && !loading}
      identity={identity} grant={grant} storeId={storeId} registerId={registerId}
      lockAfterCheckout={lockAfterCheckout} onAccessLost={onAccessLost} onCartChange={onCartChange}
      canSell={canSell} operationGate={operationGate} onReceipt={onReceipt} /> : controls}
  </section>;
}
