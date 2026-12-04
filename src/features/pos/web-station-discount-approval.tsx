'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {PosStationCashCheckoutRequest} from '@tindio/contracts/station-checkout';
import {stationDiscountApprovalSchema,type StationDiscountApproval,type StationOperation} from '@tindio/contracts/station-operations';
import {discountApprovalReviewSchema,discountApprovalMatchesCheckout,type DiscountApprovalReview,type DiscountApprovalCommand} from '@tindio/contracts/approval-control';
import {formatStationCashMinor} from '@tindio/contracts/station-checkout-outcome';
import {OwnerApprovalPanel} from '@/features/approvals/owner-approval-panel';
import {Dialog,DialogContent,DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';import {Input} from '@/components/ui/input';
export function WebDiscountApproval({candidate,initial,send,onReady,onCancel}:{candidate:{idempotencyKey:string;expectedTotalMinor:number};initial:DiscountApprovalReview|null;send:(operation:DiscountApprovalCommand)=>Promise<unknown>;onReady:(value:DiscountApprovalReview)=>void;onCancel:()=>void}){
 const [review,setReview]=useState(initial),[employee,setEmployee]=useState(''),[pin,setPin]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const active=useRef(false),live=useRef(true),epoch=useRef(0),cancelRef=useRef(onCancel);
 useEffect(()=>{cancelRef.current=onCancel;},[onCancel]);
 const invalidate=useCallback(()=>{live.current=false;epoch.current++;},[]);
 useEffect(()=>{live.current=true;const hide=()=>{if(document.hidden){epoch.current++;setPin('');cancelRef.current();}};document.addEventListener('visibilitychange',hide);return()=>{invalidate();document.removeEventListener('visibilitychange',hide);};},[invalidate]);
 async function run(manager=false){
  if(active.current||document.hidden)return;active.current=true;const started=epoch.current;setBusy(true);setPin('');setMessage('');
  try{const operation:DiscountApprovalCommand=manager&&review?.requestId?{action:'approval-manager',requestId:review.requestId,employeeNumber:employee,pin}:review?.requestId?{action:'approval-status',requestId:review.requestId}:{action:'approval-prepare'};
   const next=discountApprovalReviewSchema.parse(await send(operation));if(!live.current||started!==epoch.current||document.hidden)return;
   if(!discountApprovalMatchesCheckout(next,candidate.idempotencyKey,candidate.expectedTotalMinor))throw Error('Approval does not match this checkout.');setReview(next);
   if(next.decision==='APPROVED'||next.decision==='ALLOWED')onReady(next);else setMessage(next.verificationFailed?'Manager verification failed or is locked.':'Approval status: '+next.decision.toLowerCase());
  }catch(error){if(live.current&&started===epoch.current)setMessage(error instanceof Error?error.message:'Approval unavailable.');}finally{active.current=false;if(live.current&&started===epoch.current)setBusy(false);}
 }
 return <Dialog.Root open onOpenChange={open=>{if(!open&&!busy)onCancel();}}><DialogContent closeLabel="Return to sale" showCloseButton={!busy} className="max-h-[90dvh] overflow-y-auto"><div className="space-y-4">
  <DialogTitle>Approve sale discount</DialogTitle>{review?<p>Discount {formatStationCashMinor(review.quote.discountMinor,review.quote.currencyCode)} · Final sale {formatStationCashMinor(review.quote.totalMinor,review.quote.currencyCode)}</p>:<p>Confirm the original request before taking payment.</p>}
  <p>Approval applies to this cart, tender and operator only.</p><Button disabled={busy} onClick={()=>void run()}>Check approval</Button>
  {review?.requestId?<><label>Manager employee number<Input autoComplete="off" maxLength={32} value={employee} onChange={event=>setEmployee(event.target.value)}/></label>
   <label>Fresh manager approval PIN<Input type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={pin} onChange={event=>setPin(event.target.value.replace(/\D/g,'').slice(0,12))}/></label>
   <Button disabled={busy||!employee||!/^\d{6,12}$/.test(pin)} onClick={()=>void run(true)}>Verify manager approval</Button>
   <OwnerApprovalPanel requestId={review.requestId} onApproved={()=>void run()}/>
  </>:null}{message?<p role="alert">{message}</p>:null}<Button variant="outline" disabled={busy} onClick={onCancel}>Return to sale</Button>
 </div></DialogContent></Dialog.Root>;
}

export function WebStationDiscountApproval({candidate,initial,send,onReady,onCancel}:{candidate:PosStationCashCheckoutRequest['checkout'];initial:StationDiscountApproval|null;send:(operation:StationOperation)=>Promise<unknown>;onReady:(value:StationDiscountApproval)=>void;onCancel:()=>void}){
 return <WebDiscountApproval candidate={{idempotencyKey:candidate.idempotencyKey,expectedTotalMinor:candidate.expectedTotalMinor??NaN}} initial={initial} send={command=>send({...command,checkout:candidate})} onReady={value=>onReady(stationDiscountApprovalSchema.parse(value))} onCancel={onCancel}/>;
}
