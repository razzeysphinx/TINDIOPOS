"use client";

import { useRouter } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { StationAccessEvent } from "./station-access-history-schema";

type Store = { id: string; name: string };

export function StationAccessHistory({ events, stores, selectedStoreId }: {
  events: StationAccessEvent[];
  stores: Store[];
  selectedStoreId: string | null;
}) {
  const router = useRouter();
  const storeNames = new Map(stores.map((store) => [store.id, store.name]));
  const last = events.at(-1);
  const next = new URLSearchParams();
  if (selectedStoreId) next.set("store", selectedStoreId);
  if (last) {
    next.set("beforeAt", last.createdAt);
    next.set("beforeId", last.eventId);
  }
  return <div className="space-y-6">
    <Card>
      <CardHeader><CardTitle>History scope</CardTitle>
        <CardDescription>Access events are shown only for locations within your permissions.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Label htmlFor="station-history-store">Location</Label>
        <select id="station-history-store"
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          value={selectedStoreId ?? ""}
          onChange={(event) => router.push(event.target.value
            ? `/back-office/station-access-history?store=${encodeURIComponent(event.target.value)}`
            : "/back-office/station-access-history")}>
          <option value="">All authorized locations</option>
          {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
        </select>
      </CardContent>
    </Card>
    {events.length === 0 ? <Card><CardContent className="py-6 text-sm text-muted-foreground">
      No station access events were found in this scope.
    </CardContent></Card> : <div className="grid gap-3">
      {events.map((event) => <Card key={event.eventId}><CardContent className="space-y-2 py-4 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <strong>{event.eventCode.replaceAll("_", " ")}</strong>
          <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString()}</time>
        </div>
        <p className="text-muted-foreground">
          {event.storeId ? storeNames.get(event.storeId) ?? "Authorized location" : "Organization-wide"}
          {event.reasonCode ? ` · ${event.reasonCode.replaceAll("_", " ")}` : ""}
          {event.policyVersion ? ` · Policy version ${event.policyVersion}` : ""}
        </p>
        <p className="break-all font-mono text-xs text-muted-foreground">
          Event {event.eventId}
          {event.actorEmployeeId ? ` · Employee ${event.actorEmployeeId}` : ""}
          {event.deviceId ? ` · Device ${event.deviceId}` : ""}
        </p>
      </CardContent></Card>)}
    </div>}
    {events.length === 50 && <a className="inline-flex min-h-10 items-center text-sm font-medium underline"
      href={`/back-office/station-access-history?${next.toString()}`}>Older events</a>}
  </div>;
}
