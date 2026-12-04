import {useEffect,useRef,useState} from 'react';
import {isConfirmedAccountCheckout} from '@tindio/contracts/checkout';
import {checkoutPosV2} from '../../lib/tindio-api';
import {Text} from 'react-native';
import {accountCheckoutResolutionMatches,type AccountCheckoutResolution} from '@tindio/contracts/approval-control';
import {markOnlineCheckoutIntentSubmitting,markOnlineCheckoutIntentUnknown,applyAccountCheckoutResolution,type DurableOnlineCheckoutIntent} from '../../db/checkout-intents';
import {resolveAccountCheckout} from './account-discount-api';
import {TindioScreen} from '../../ui/tindio-screen';import {TindioCard} from '../../ui/tindio-card';import {TindioButton} from '../../ui/tindio-button';
export function AccountCheckoutRecovery({intent,employeeId,deviceId,online,submitting,onResolved}:{intent:DurableOnlineCheckoutIntent;employeeId:string;deviceId:string;online:boolean;submitting:boolean;onResolved:(result:AccountCheckoutResolution)=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');const active=useRef(false),live=useRef(false),scopeRef=useRef('');const scope=intent.organizationId+':'+employeeId+':'+deviceId+':'+intent.idempotencyKey;
 useEffect(()=>{live.current=true;scopeRef.current=scope;return()=>{live.current=false;};},[scope]);
 const own=intent.employeeId===employeeId&&intent.deviceId===deviceId;
 async function resolve(action:'check'|'cancel'|'retry'){
  if(active.current||!own||!online||submitting)return;active.current=true;setBusy(true);setMessage('');
  try{
   let result:AccountCheckoutResolution;
   if(action==='retry'){
     await markOnlineCheckoutIntentSubmitting(intent.organizationId,intent.intentId);
     if(!live.current||scopeRef.current!==scope)return;
     const checkout=await checkoutPosV2(intent.organizationId,intent.payload);
     if(!checkout.ok||!isConfirmedAccountCheckout(checkout,intent.payload)){await markOnlineCheckoutIntentUnknown(intent.organizationId,intent.intentId,checkout.ok?'Original receipt not confirmed.':checkout.message);throw Error(checkout.ok?'Original receipt not confirmed.':checkout.message);}
     result={ok:true,decision:'COMPLETED',organizationId:intent.organizationId,employeeId:intent.employeeId,checkoutKey:intent.idempotencyKey,storeId:intent.storeId,registerId:intent.registerId,approvalRequestId:intent.payload.discountApproval!.requestId,expectedTotalMinor:intent.payload.discountApproval!.expectedTotalMinor,checkoutResult:checkout};
   }else result=await resolveAccountCheckout(intent.organizationId,intent.payload,action);
   if(!live.current||scopeRef.current!==scope)return;
   if(!accountCheckoutResolutionMatches(result,intent.organizationId,intent.payload,employeeId))throw Error('Original sale resolution does not match.');
   if(result.decision==='UNRESOLVED'){setMessage('Sale is not confirmed. Check again or cancel the uncompleted sale to block delayed requests.');return;}
   await applyAccountCheckoutResolution(intent,result);
   if(live.current&&scopeRef.current===scope)onResolved(result);
  }catch(error){if(action==='retry')await markOnlineCheckoutIntentUnknown(intent.organizationId,intent.intentId,'Original checkout remains unresolved.').catch(()=>undefined);if(live.current&&scopeRef.current===scope)setMessage(error instanceof Error?error.message:'Original sale could not be resolved.');}finally{active.current=false;if(live.current&&scopeRef.current===scope)setBusy(false);}
 }
 return <TindioScreen edges={[]}><TindioCard><Text accessibilityRole="header" style={{fontSize:24,fontWeight:'700'}}>Recover the original sale</Text>
 <Text>{own?'Confirm the saved original sale before another payment.':'Return to the original employee account and device to recover this sale.'}</Text>
 {own?<><TindioButton disabled={busy||submitting||!online} onPress={()=>void resolve('check')}>Check original sale</TindioButton><TindioButton disabled={busy||submitting||!online} onPress={()=>void resolve('retry')}>Retry original checkout</TindioButton><TindioButton variant="secondary" disabled={busy||submitting||!online} onPress={()=>void resolve('cancel')}>Cancel uncompleted sale</TindioButton><Text>Cancellation preserves a completed receipt and blocks this key from selling later. Your cart stays available when cancellation is confirmed.</Text></>:null}
 {submitting?<Text>Waiting for the original checkout response…</Text>:null}{!online?<Text>Reconnect to confirm or cancel the original sale.</Text>:null}{message?<Text accessibilityRole="alert">{message}</Text>:null}
 </TindioCard></TindioScreen>;
}
