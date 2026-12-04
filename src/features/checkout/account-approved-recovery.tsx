'use client';
import {useEffect,useRef,useState} from 'react';
import {isConfirmedAccountCheckout,POS_CHECKOUT_PATH,type CheckoutSaleActionResult} from '@tindio/contracts/checkout';
import {resolveAccountCheckout} from './account-discount-api';
import {Button} from '@/components/ui/button';
import {fetchPosV2Command} from '@/features/pos/pos-v2-browser-api';
import type {PosDeviceCredential} from '@/features/devices/device-schema';
import {readAccountApprovedCheckout,releaseAccountApprovedCheckout,withAccountApprovedCheckoutLock,type AccountApprovedCheckout} from './account-discount-custody';
export function useAccountApprovedCheckoutRecovery({organizationId,accountScope,device}:{organizationId:string;accountScope:string;device:PosDeviceCredential|null}){
 const [loaded,setLoaded]=useState(false),[saved,setSaved]=useState<AccountApprovedCheckout|null>(null),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState<string|null>(null);
 useEffect(()=>{let alive=true;const load=()=>{if(!alive)return;try{setSaved(readAccountApprovedCheckout());setError(null);setLoaded(true);}catch(e){setError(e instanceof Error?e.message:'Saved checkout unavailable.');}};queueMicrotask(load);window.addEventListener('storage',load);return()=>{alive=false;window.removeEventListener('storage',load);};},[]);
 const live=useRef(false),scopeRef=useRef('');const scope=organizationId+':'+accountScope+':'+(device?.deviceId??'');
 useEffect(()=>{live.current=true;scopeRef.current=scope;queueMicrotask(()=>{if(live.current&&scopeRef.current===scope)setBusy(false);});return()=>{live.current=false;};},[scope]);
 const own=!!saved&&saved.organizationId===organizationId&&saved.accountScope===accountScope&&saved.deviceId===(device?.deviceId??null);
 async function retry(){if(busy||!saved||!own)return;setBusy(true);setError(null);try{
   await withAccountApprovedCheckoutLock(async()=>{
     if(!live.current||scopeRef.current!==scope)throw Error("Checkout context changed while waiting. Payment was not sent.");
     const current=readAccountApprovedCheckout();if(!current||JSON.stringify(current)!==JSON.stringify(saved))throw Error('The saved sale changed in another tab. Reload to read its latest state.');
     const response=await fetchPosV2Command(POS_CHECKOUT_PATH,{method:'POST',organizationId,headers:{'Content-Type':'application/json'},body:JSON.stringify({checkout:saved.checkout,device})});
     const result=await response.json() as CheckoutSaleActionResult;
     if(!live.current||scopeRef.current!==scope)return;
     if(!result||result.ok!==true){throw Error(result&&'message' in result?result.message:'Sale status remains unknown. Retry only this original sale.');}
     if(!isConfirmedAccountCheckout(result,saved.checkout))throw Error("The checkout response did not confirm the original sale. Keep its saved recovery.");
     releaseAccountApprovedCheckout(saved.checkout.idempotencyKey);setReceipt(String(result.data.receiptNumber));
   });
 }catch(e){if(live.current&&scopeRef.current===scope)setError(e instanceof Error?e.message:'Original sale could not be confirmed.');}finally{if(live.current&&scopeRef.current===scope)setBusy(false);}}
 async function resolve(action:'check'|'cancel'){
   if(busy||!saved||!own)return;setBusy(true);setError(null);
   try{await withAccountApprovedCheckoutLock(async()=>{
     if(!live.current||scopeRef.current!==scope)throw Error('Checkout context changed. Keep its recovery.');
     const current=readAccountApprovedCheckout();if(!current||JSON.stringify(current)!==JSON.stringify(saved))throw Error('Saved sale changed in another tab. Reload its recovery.');
     const result=await resolveAccountCheckout(organizationId,saved.checkout,action);
     if(!live.current||scopeRef.current!==scope)return;
     if(result.decision==='UNRESOLVED'){setError('Sale is not confirmed. Retry its original checkout, or cancel the uncompleted sale to block delayed requests.');return;}
     releaseAccountApprovedCheckout(saved.checkout.idempotencyKey);
     if(result.decision==='COMPLETED')setReceipt(String(result.checkoutResult.data.receiptNumber));else{setSaved(null);setError(null);}
   });}catch(e){if(live.current&&scopeRef.current===scope)setError(e instanceof Error?e.message:'Original sale could not be resolved.');}finally{if(live.current&&scopeRef.current===scope)setBusy(false);}
 }
 const screen=!loaded||saved||error||receipt?<section className="grid min-h-dvh place-content-center gap-4 bg-background p-6"><h1>{receipt?'Original sale confirmed':'Recover the original sale'}</h1>{receipt?<><p>Receipt #{receipt}. The original checkout key was retained.</p><Button onClick={()=>{setReceipt(null);setSaved(null);setError(null);}}>Return to POS</Button></>:<><p>{!loaded?'Checking saved checkout…':saved?own?'An interrupted approved checkout is saved. Confirm it before another sale.':'This checkout belongs to another account, business or device. Return to its original context.':null}</p>{error?<p role="alert">{error}</p>:null}{saved&&own?<><Button disabled={busy} onClick={()=>void resolve('check')}>Check original sale</Button><Button disabled={busy} onClick={()=>void retry()}>Retry original approved sale</Button><Button variant="outline" disabled={busy} onClick={()=>void resolve('cancel')}>Cancel uncompleted sale</Button><p>Cancellation keeps any completed receipt and blocks this key from selling later.</p></>:null}</>}</section>:null;
 return {screen};
}
