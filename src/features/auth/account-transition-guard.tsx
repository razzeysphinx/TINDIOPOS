"use client";
import {useRef,useState,type ReactNode,type FormEvent} from "react";
import Link from "next/link";
import {assertAccountTransitionAllowed} from "./account-transition-custody";
export function AccountTransitionGuard({children}:{children:ReactNode}){
  const [message,setMessage]=useState("");const checking=useRef(false),allowed=useRef(false);
  const check=async(event:FormEvent<HTMLDivElement>)=>{
    if(allowed.current){allowed.current=false;return;}
    event.preventDefault();event.stopPropagation();
    if(checking.current)return;
    const form=event.target;if(!(form instanceof HTMLFormElement))return;
    const submitter=(event.nativeEvent as SubmitEvent).submitter;
    checking.current=true;setMessage("");
    try{await assertAccountTransitionAllowed();allowed.current=true;form.requestSubmit(submitter instanceof HTMLButtonElement?submitter:undefined);}
    catch(cause){setMessage(cause instanceof Error?cause.message:"Saved work could not be checked.");}
    finally{checking.current=false;}
  };
  return <div onSubmitCapture={event=>void check(event)}>{children}{message?<div className="mt-4 space-y-2 rounded-lg border p-3" role="alert"><p>{message}</p><Link className="underline" href="/pos/station">Open prepared POS</Link></div>:null}</div>;
}
