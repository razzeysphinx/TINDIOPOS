"use client";
import {useState,useTransition} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {setEmployeePosPinAction} from "./actions";
export function EmployeePosPinForm({employeeId,employeeName}:{employeeId:string;employeeName:string}){
 const [pin,setPin]=useState(""),[confirmation,setConfirmation]=useState(""),[message,setMessage]=useState("");
 const [pending,startTransition]=useTransition();
 return <section className="space-y-3 rounded-xl border p-4"><h3 className="font-semibold">Four-digit POS PIN</h3>
  <p className="text-sm text-muted-foreground">For routine selling on an explicitly configured four-digit staff station. Your security PIN stays separate for approvals and attendance. Set a security PIN first. Owner quick access keeps its stronger PIN.</p>
  <Input aria-label={"New POS PIN for "+employeeName} type="password" autoComplete="new-password" inputMode="numeric" maxLength={4} value={pin} disabled={pending} onChange={e=>setPin(e.target.value.replace(/\D/g,""))} />
  <Input aria-label={"Confirm POS PIN for "+employeeName} type="password" autoComplete="new-password" inputMode="numeric" maxLength={4} value={confirmation} disabled={pending} onChange={e=>setConfirmation(e.target.value.replace(/\D/g,""))} />
  <Button type="button" disabled={pending||pin.length!==4||pin!==confirmation} onClick={()=>startTransition(async()=>{
   const result=await setEmployeePosPinAction({employeeId,pin});setMessage(result.message);setPin("");setConfirmation("");
  })}>Save four-digit POS PIN</Button>
  {message?<p role="status">{message}</p>:null}
 </section>;
}
