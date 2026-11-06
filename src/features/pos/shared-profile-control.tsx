"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { saveSharedProfileAction } from "./shared-profile-actions";
import type { SharedProfileValue } from "./shared-profile-schema";

const choices = [
  { code: "pos.edit_quantity", label: "Edit cart quantities" },
  { code: "pos.remove_item", label: "Remove cart items" },
  { code: "sales.create", label: "Create ordinary sales" },
  { code: "payments.accept", label: "Accept ordinary payments" },
  { code: "receipts.view", label: "View receipts" },
  { code: "receipts.reprint", label: "Reprint receipts" },
] as const;

export function SharedProfileControl({ profile, canManage }: {
  profile: SharedProfileValue;
  canManage: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(profile?.permissionCodes ?? ["pos.access"]);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  return <Card>
    <CardHeader>
      <CardTitle>Shared operator permissions</CardTitle>
      <CardDescription>Only the capabilities selected here can be granted to a shared location session.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4 text-sm">
      <p>Shared access never grants refunds, manager approval, attendance, Back Office, device administration, or exports.</p>
      <fieldset disabled={!canManage || isPending} className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-medium">Allowed ordinary POS tasks</legend>
        <label className="flex items-center gap-2"><input type="checkbox" checked readOnly />Open POS</label>
        {choices.map((choice) => <label className="flex items-center gap-2" key={choice.code}>
          <input type="checkbox" checked={selected.includes(choice.code)}
            onChange={(event) => setSelected((current) => event.target.checked
              ? [...current, choice.code] : current.filter((code) => code !== choice.code))} />
          {choice.label}
        </label>)}
      </fieldset>
      {canManage ? <Button disabled={isPending} variant="outline" onClick={() => {
        setMessage("");
        startTransition(async () => {
          const result = await saveSharedProfileAction({
            permissionCodes: selected, expectedVersion: profile?.version ?? null,
          });
          setMessage(result.message);
          if (result.ok) router.refresh();
        });
      }}>{isPending ? "Saving…" : "Save shared permissions"}</Button>
        : <p className="text-muted-foreground">An organization-wide manager controls this profile.</p>}
      <p role="status" aria-live="polite">{message}</p>
    </CardContent>
  </Card>;
}
