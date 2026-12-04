"use client";
import { useRef, useState } from "react";
import { ownerAccessAction } from "./actions";
import { Button } from "@/components/ui/button";
export function OwnerPolicyPanel() {
  const [version,setVersion]=useState<number|null>(null),[enabled,setEnabled]=useState(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");const active=useRef(false);
  async function execute(save=false){
    if(active.current)return;active.current=true;setBusy(true);
    try{const result=await ownerAccessAction(save&&version!==null ? {ownerAction:"save",enabled,expectedVersion:version}:{ownerAction:"read"});
      if(result.ok){setEnabled(result.enabled);setVersion(result.version);setMessage("Owner policy verified.");}
      else setMessage("Owner policy is unavailable or you are not authorized. Reload before saving.");
    }catch{setMessage("Owner policy could not be confirmed. Reload before saving.");}
    finally{active.current=false;setBusy(false);}
  }
  return <section className="space-y-3 rounded-md border p-4"><h3 className="font-semibold">Owner action approval</h3>
    <p>Default off. An authorized owner uses a fresh 6–12 digit PIN for one pending action. Staff separation and existing approval rules remain enforced. Biometric approval is unavailable.</p>
    <Button type="button" variant="outline" disabled={busy} onClick={()=>{void execute();}}>Load owner policy</Button>
    {version!==null ? <><label className="block"><input type="checkbox" checked={enabled} disabled={busy} onChange={event=>setEnabled(event.target.checked)}/> Allow action-bound owner self-approval</label>
      <Button type="button" disabled={busy} onClick={()=>{void execute(true);}}>Save owner policy</Button></>:null}
    {message?<p role="status">{message}</p>:null}
  </section>;
}
