"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { revokeStationSessionAction } from "./station-sessions-actions";
import type { StationSession } from "./station-sessions-schema";

type Store = { id: string; name: string };
function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Unknown" : date.toLocaleString();
}

export function StationSessionsManager({ sessions, stores, selectedStoreId }: {
  sessions: StationSession[];
  stores: Store[];
  selectedStoreId: string | null;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  return <div className="space-y-6">
    <Card>
      <CardHeader>
        <CardTitle>Session scope</CardTitle>
        <CardDescription>Only sessions at locations you can manage are shown.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Label htmlFor="station-session-store">Location</Label>
        <select id="station-session-store"
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          value={selectedStoreId ?? ""}
          onChange={(event) => router.push(event.target.value
            ? `/back-office/station-sessions?store=${encodeURIComponent(event.target.value)}`
            : "/back-office/station-sessions")}>
          <option value="">All authorized locations</option>
          {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
        </select>
      </CardContent>
    </Card>
    <div role="status" aria-live="polite" className="text-sm">{message}</div>
    {sessions.length === 0 ? <Card><CardContent className="py-6 text-sm text-muted-foreground">
      No station sessions were found in this scope.
    </CardContent></Card> : <div className="grid gap-4">
      {sessions.map((session) => <Card key={session.sessionId}>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <span>{session.deviceName}</span>
            <span className="rounded-full border px-2 py-0.5 text-xs font-medium">{session.state}</span>
          </CardTitle>
          <CardDescription>
            {session.operatorKind === "SHARED_LOCATION_OPERATOR" ? "Shared location" : "Individual operator"}
            {session.employeeId ? ` · Employee ${session.employeeId.slice(0, 8)}` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end justify-between gap-4 text-sm">
          <dl className="grid gap-x-5 gap-y-1 sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Opened</dt><dd>{formatTime(session.openedAt)}</dd></div>
            <div><dt className="text-muted-foreground">Last activity</dt><dd>{formatTime(session.lastSeenAt)}</dd></div>
            <div><dt className="text-muted-foreground">Expires</dt><dd>{formatTime(session.expiresAt)}</dd></div>
            <div><dt className="text-muted-foreground">Session ID</dt><dd className="font-mono text-xs">{session.sessionId}</dd></div>
          </dl>
          <Button variant="destructive" disabled={isPending || session.state === "REVOKED"}
            onClick={() => {
              if (!window.confirm(`Revoke the session on ${session.deviceName}? This will stop further POS actions from this session.`)) return;
              setMessage("");
              setPendingId(session.sessionId);
              startTransition(async () => {
                const result = await revokeStationSessionAction(session.sessionId);
                setMessage(result.message);
                setPendingId(null);
                if (result.ok) router.refresh();
              });
            }}>
            {pendingId === session.sessionId ? "Revoking…" : "Revoke session"}
          </Button>
        </CardContent>
      </Card>)}
    </div>}
  </div>;
}
