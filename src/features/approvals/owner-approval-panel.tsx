"use client";
import { useEffect, useRef, useState } from "react";
import { OWNER_ACCESS_FAILURE, ownerOperationLabels, type OwnerAccessResult } from "@tindio/contracts/owner-access";
import { formatStationCashMinor } from "@tindio/contracts/station-checkout-outcome";
import { ownerAccessAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Challenge = NonNullable<Extract<OwnerAccessResult,{ok:true}>["challenge"]>;
export function OwnerApprovalPanel({ requestId, onApproved }: { requestId: string; onApproved: () => void }) {
  const [challenge,setChallenge] = useState<Challenge|null>(null),[pin,setPin] = useState("");
  const [busy,setBusy] = useState(false),[message,setMessage] = useState("");
  const active = useRef(false);
  const revision = useRef(0), mounted = useRef(false);
  useEffect(()=>{
    mounted.current=true;
    const hide=()=>{if(document.hidden){revision.current+=1;setPin("");setChallenge(null);}};
    document.addEventListener("visibilitychange",hide);
    return()=>{mounted.current=false;revision.current+=1;document.removeEventListener("visibilitychange",hide);};
  },[]);
  async function submit() {
    if (active.current || document.hidden) return;
    const startedAt=revision.current;
    const input=challenge ? {ownerAction:"approve" as const,approvalRequestId:requestId,
      challengeId:challenge.id,digest:challenge.digest,pin} : {ownerAction:"challenge" as const,approvalRequestId:requestId};
    active.current=true;setBusy(true);setMessage("");
    setPin("");
    try {
      const result=await ownerAccessAction(input);
      // Hiding or leaving invalidates the review, including requests still in flight.
      if (!mounted.current || startedAt!==revision.current || document.hidden) return;
      if (!result.ok) {setChallenge(null);setMessage(OWNER_ACCESS_FAILURE);}
      else if (result.challenge) setChallenge(result.challenge);
      else {setChallenge(null);onApproved();}
    } catch {
      if(mounted.current && startedAt===revision.current){setChallenge(null);setMessage(OWNER_ACCESS_FAILURE);}
    }
    finally {active.current=false;if(mounted.current)setBusy(false);}
  }
  return <div className="space-y-3 rounded-md border p-3">
    <p>Authorized owners may approve their own action only when owner approval is enabled.</p>
    {challenge ? <>
      <p>Confirm {ownerOperationLabels[challenge.operation]}. Reason: {challenge.reason}. {challenge.amountMinor!==null ? `Amount: ${formatStationCashMinor(challenge.amountMinor,challenge.currencyCode)}.` : ""}</p>
      <label className="block">Fresh owner PIN<Input type="password" autoComplete="off" inputMode="numeric" maxLength={12}
        value={pin} onChange={event=>setPin(event.target.value.replace(/\D/g,"").slice(0,12))} disabled={busy}/></label>
    </> : null}
    <Button type="button" variant="outline" disabled={busy || (!!challenge && !/^\d{6,12}$/.test(pin))} onClick={()=>{void submit();}}>
      {challenge ? "Approve this action with owner PIN" : "Review owner approval"}
    </Button>
    {message ? <p role="alert">{message}</p> : null}
  </div>;
}
