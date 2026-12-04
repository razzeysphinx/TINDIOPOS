"use client";
import {Button} from "@/components/ui/button";
export function WebStationPinPad({value,length,minimum,disabled,label,onChange,onComplete,clean=false}:{
 value:string;length:number|null;minimum:number;disabled:boolean;label:string;
 onChange(value:string):void;onComplete(value:string):void;
 clean?:boolean;
}){
 if(length&&length<minimum)return <p role="alert">Your PIN needs an update for this station. Ask an authorized manager.</p>;
 const update=(next:string)=>{if(disabled)return;onChange(next);if(length&&next.length===length)onComplete(next);};
 return <div className="mx-auto w-full max-w-lg space-y-3" onKeyDown={event=>{
  if(/^[0-9]$/.test(event.key)&&value.length<(length??12)){event.preventDefault();update(value+event.key);}
  else if(event.key==="Backspace"){event.preventDefault();update(value.slice(0,-1));}
 }} role="group" aria-label={label+" number pad"} tabIndex={0}>
  <p className="text-center">{clean?"Enter PIN":length?"Enter your "+length+"-digit PIN":label}</p>
  <p aria-label={label+", "+value.length+" digits entered"} className="min-h-10 text-center text-2xl tracking-widest text-primary">{"●".repeat(value.length)+"○".repeat(Math.max(0,(length??minimum)-value.length))}</p>
  {!clean?<p className="text-center text-sm text-muted-foreground">{length?"POS opens automatically when your PIN is correct.":"Existing PIN: enter it in full, then Continue once. Future unlocks can open automatically."}</p>:null}
  <div className="grid grid-cols-3">{(clean?["1","2","3","4","5","6","7","8","9","","0","clear"]:["1","2","3","4","5","6","7","8","9","clear","0","delete"]).map(key=>key===""?<div key="blank" className="min-h-20 border border-gray-100" />:<Button key={key}
   type="button" variant="outline" className={clean?"min-h-20 rounded-none border-gray-100 text-xl shadow-none":"min-h-16 text-2xl"}
   aria-label={key==="clear"?"Clear PIN":key==="delete"?"Delete last PIN digit":"Enter "+key}
   disabled={disabled||((key==="clear"||key==="delete")?!value.length:value.length>=(length??12))}
   onClick={()=>update(key==="clear"?"":key==="delete"?value.slice(0,-1):value+key)}>
   {key==="clear"?"Clear":key==="delete"?"⌫":key}
  </Button>)}</div>
  {!length&&!clean?<Button type="button" disabled={disabled||value.length<minimum} onClick={()=>onComplete(value)} className="w-full">Continue</Button>:null}
  {disabled?<p role="status" className="text-center">Checking PIN…</p>:null}
 </div>;
}
