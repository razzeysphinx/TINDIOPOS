import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState,ScrollView,Text,TextInput} from 'react-native';
import type {PosStationCashCheckoutRequest} from '@tindio/contracts/station-checkout';
import {stationDiscountApprovalSchema,type StationDiscountApproval,type StationOperation} from '@tindio/contracts/station-operations';
import {discountApprovalReviewSchema,discountApprovalMatchesCheckout,type DiscountApprovalReview,type DiscountApprovalCommand} from '@tindio/contracts/approval-control';
import type {OwnerAccessInput,OwnerAccessResult} from '@tindio/contracts/owner-access';
import {formatStationCashMinor} from '@tindio/contracts/station-checkout-outcome';
import {TindioButton} from '../../ui/tindio-button';
type Candidate=PosStationCashCheckoutRequest['checkout'];
type Challenge=NonNullable<Extract<OwnerAccessResult,{ok:true}>['challenge']>;
export function DiscountApprovalPanel({candidate,initial,send,owner,onReady,onCancel}:{candidate:{idempotencyKey:string;expectedTotalMinor:number};initial:DiscountApprovalReview|null;send:(operation:DiscountApprovalCommand)=>Promise<unknown>;owner:(input:OwnerAccessInput)=>Promise<OwnerAccessResult>;onReady:(value:DiscountApprovalReview)=>void;onCancel:()=>void}){
 const [review,setReview]=useState(initial),[employee,setEmployee]=useState(''),[pin,setPin]=useState(''),[challenge,setChallenge]=useState<Challenge|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const active=useRef(false),live=useRef(true),epoch=useRef(0),cancelRef=useRef(onCancel);
 useEffect(()=>{cancelRef.current=onCancel;},[onCancel]);
 const invalidate=useCallback(()=>{live.current=false;epoch.current++;},[]);
 useEffect(()=>{live.current=true;const blur=AppState.addEventListener('blur',()=>{epoch.current++;setPin('');setChallenge(null);cancelRef.current();});return()=>{invalidate();blur.remove();};},[invalidate]);
 async function run(mode:'status'|'manager'|'owner'){
  if(active.current)return;active.current=true;const started=epoch.current;setBusy(true);setMessage('');setPin('');
  const current=()=>live.current&&started===epoch.current;
  try{
   if(mode==='owner'){
    if(!review?.requestId)throw Error('Check the approval request first.');
    const result=await owner(challenge?{ownerAction:'approve',approvalRequestId:review.requestId,challengeId:challenge.id,digest:challenge.digest,pin}:{ownerAction:'challenge',approvalRequestId:review.requestId});
    if(!current())return;if(!result.ok)throw Error('Owner verification is unavailable or denied. Keep this request pending.');
    if(result.challenge){setChallenge(result.challenge);return;}
   }
   const operation:DiscountApprovalCommand=mode==='manager'&&review?.requestId?{action:'approval-manager',requestId:review.requestId,employeeNumber:employee,pin}:review?.requestId?{action:'approval-status',requestId:review.requestId}:{action:'approval-prepare'};
   const next=discountApprovalReviewSchema.parse(await send(operation));if(!current())return;
   if(!discountApprovalMatchesCheckout(next,candidate.idempotencyKey,candidate.expectedTotalMinor))throw Error('Approval does not match this checkout.');
   setReview(next);setChallenge(null);
   if(next.decision==='APPROVED'||next.decision==='ALLOWED')onReady(next);else setMessage(next.verificationFailed?'Manager verification failed or is locked. Keep this request pending.':'Approval status: '+next.decision.toLowerCase());
  }catch(error){if(current()){setChallenge(null);setMessage(error instanceof Error?error.message:'Approval unavailable.');}}
  finally{active.current=false;if(current())setBusy(false);}
 }
 const quote=review?.quote;
 return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:24,gap:14}}><Text accessibilityRole="header" style={{fontSize:24,fontWeight:'700'}}>Approve sale discount</Text>
  {quote?<Text>Discount {formatStationCashMinor(quote.discountMinor,quote.currencyCode)} · Final sale {formatStationCashMinor(quote.totalMinor,quote.currencyCode)}</Text>:<Text>Confirm the original request before taking payment.</Text>}
  <Text>This approval applies to this cart, tender and operator only. Changing them requires a new review.</Text>
  <TindioButton disabled={busy} onPress={()=>void run('status')}>Check approval</TindioButton>
  {review?.requestId?<><Text>Another qualified manager may approve with their employee number and fresh PIN.</Text>
   <TextInput accessibilityLabel="Approving manager employee number" autoCapitalize="characters" autoComplete="off" value={employee} onChangeText={setEmployee} maxLength={32} style={{minHeight:48,padding:12,borderWidth:1,borderRadius:8}}/>
   <TextInput accessibilityLabel={challenge?'Fresh owner approval PIN':'Fresh manager approval PIN'} secureTextEntry autoComplete="off" keyboardType="number-pad" value={pin} onChangeText={value=>setPin(value.replace(/\D/g,'').slice(0,12))} maxLength={12} style={{minHeight:48,padding:12,borderWidth:1,borderRadius:8}}/>
   <TindioButton disabled={busy||!employee||!/^\d{6,12}$/.test(pin)} onPress={()=>void run('manager')}>Verify manager approval</TindioButton>
   <Text>Owners use their signed-in owner account and a fresh action PIN when owner self-approval is enabled.</Text>
   {challenge?<Text>Owner review: {challenge.reason}</Text>:null}
   <TindioButton variant="secondary" disabled={busy||!!challenge&&!/^\d{6,12}$/.test(pin)} onPress={()=>void run('owner')}>{challenge?'Confirm owner approval':'Review owner approval'}</TindioButton>
  </>:null}
  {message?<Text accessibilityRole="alert">{message}</Text>:null}<TindioButton disabled={busy} variant="ghost" onPress={onCancel}>Return to sale</TindioButton>
 </ScrollView>;
}

export function StationDiscountApprovalPanel({candidate,initial,send,owner,onReady,onCancel}:{candidate:Candidate;initial:StationDiscountApproval|null;send:(operation:StationOperation)=>Promise<unknown>;owner:(input:OwnerAccessInput)=>Promise<OwnerAccessResult>;onReady:(value:StationDiscountApproval)=>void;onCancel:()=>void}){
 return <DiscountApprovalPanel candidate={{idempotencyKey:candidate.idempotencyKey,expectedTotalMinor:candidate.expectedTotalMinor??NaN}} initial={initial} send={command=>send({...command,checkout:candidate})} owner={owner} onReady={value=>onReady(stationDiscountApprovalSchema.parse(value))} onCancel={onCancel}/>;
}
