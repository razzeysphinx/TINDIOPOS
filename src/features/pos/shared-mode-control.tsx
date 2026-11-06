"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { setSharedModeControlAction } from "./shared-mode-control-actions";
import type { SharedModeControlValue } from "./shared-mode-control-schema";

export function SharedModeControl({ control, canManage }: {
  control: SharedModeControlValue;
  canManage: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  return <Card>
    <CardHeader>
      <CardTitle>Shared location access</CardTitle>
      <CardDescription>
        {control.allowed ? "Permitted by organization policy" : "Disabled for this organization"}
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4 text-sm">
      <p>Shared access records sales as a shared location operator. It cannot identify which employee performed each ordinary sale. A shared PIN never grants Back Office, manager approval, attendance, or device administration.</p>
      {canManage ? <Button disabled={isPending} variant={control.allowed ? "destructive" : "outline"}
        onClick={() => {
          const prompt = control.allowed
            ? "Disable shared access for the whole organization? This will revoke shared sessions and PINs and switch shared policies to individual access."
            : "Permit shared access? Ordinary sales will lose individual cashier attribution wherever a shared policy and location PIN are later configured.";
          if (!window.confirm(prompt)) return;
          setMessage("");
          startTransition(async () => {
            const result = await setSharedModeControlAction({
              allowed: !control.allowed, expectedVersion: control.version,
            });
            setMessage(result.message);
            if (result.ok) router.refresh();
          });
        }}>
        {isPending ? "Saving…" : control.allowed ? "Disable shared access" : "Permit shared access"}
      </Button> : <p className="text-muted-foreground">An organization-wide manager controls this setting.</p>}
      <p role="status" aria-live="polite">{message}</p>
    </CardContent>
  </Card>;
}
