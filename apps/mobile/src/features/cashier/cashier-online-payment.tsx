import {useEffect,useRef,useState} from 'react';
import {Text,View} from 'react-native';
import type {PosCustomer,PosLoyaltyProgram,CheckoutSaleValues} from '@tindio/contracts';
import {reviewLoyaltyRedemption} from '@tindio/contracts/cart';
import {TindioButton} from '../../ui/tindio-button';import {TindioInput} from '../../ui/tindio-input';
import {formatMoney} from './cashier-format';
export type OnlineTender={payments:CheckoutSaleValues['payments'];loyaltyRedemptionPoints:number};
type Method={id:string;name:string;type:string;requiresReference:boolean};
type Entry={method:Method;appliedMinor:number;tenderedMinor:number|null;referenceNumber:string;note:string};
export function parseTenderMoney(input:string){const m=/^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(input.trim());return m?Number(m[1])*100+Number(((m[2]??'')+'00').slice(0,2)):null;}
const moneyInput=(n:number)=>(n/100).toFixed(2);
export function CashierOnlinePayment({totalMinor,currencyCode,methods,customer,loyaltyProgram,disabled,onSubmit}:{totalMinor:number;currencyCode:string;methods:Method[];customer:PosCustomer|null;loyaltyProgram:PosLoyaltyProgram|null;disabled:boolean;onSubmit:(tender:OnlineTender)=>Promise<void>}){
 const [entries,setEntries]=useState<Entry[]>([]),[methodId,setMethodId]=useState(methods.find(m=>m.type==='CASH')?.id??methods[0]?.id??''),[amount,setAmount]=useState(moneyInput(totalMinor)),[reference,setReference]=useState(''),[note,setNote]=useState(''),[points,setPoints]=useState(''),[split,setSplit]=useState(false),[message,setMessage]=useState('');
 const submitting=useRef(false),adding=useRef(false);
 useEffect(()=>{adding.current=false;},[entries]);
 const loyalty=reviewLoyaltyRedemption(totalMinor,points,customer?.loyaltyPoints??null,loyaltyProgram);
 const paid=entries.reduce((sum,e)=>sum+e.appliedMinor,0),remaining=totalMinor-loyalty.redemptionMinor-paid;
 const method=methods.find(m=>m.id===methodId);
 function add(){
  if(disabled||submitting.current||adding.current||!method)return;const value=parseTenderMoney(amount);
  if(value===null||value<=0||remaining<=0||value<remaining&&!split||method.type!=='CASH'&&value>remaining||method.requiresReference&&!reference.trim()){setMessage('Check the amount and required reference. Choose Split payment for a partial payment.');return;}
  if(entries.length>=(loyalty.points?9:10)){setMessage('The maximum number of payment entries has been reached.');return;}
  adding.current=true;const applied=Math.min(value,remaining);setEntries(current=>[...current,{method,appliedMinor:applied,tenderedMinor:method.type==='CASH'?value:null,referenceNumber:reference.trim(),note:note.trim()}]);setReference('');setNote('');setAmount('');setMessage('');
 }
 async function complete(){if(submitting.current||disabled||remaining!==0||!loyalty.valid||!entries.length&&!loyalty.points)return;submitting.current=true;setMessage('');try{await onSubmit({loyaltyRedemptionPoints:loyalty.points,payments:entries.map(e=>({paymentMethodId:e.method.id,...(e.tenderedMinor!==null?{tenderedAmount:moneyInput(e.tenderedMinor)}:{amount:moneyInput(e.appliedMinor)}),referenceNumber:e.referenceNumber,note:e.note}))});}catch(e){setMessage(e instanceof Error?e.message:'Payment could not be prepared. Keep the original sale.');}finally{submitting.current=false;}}
 return <View style={{gap:12}}><Text accessibilityRole="header" style={{fontSize:24,fontWeight:'700'}}>Payment</Text><Text>Total {formatMoney(totalMinor,currencyCode)}</Text><Text accessibilityLiveRegion="polite">Remaining {formatMoney(Math.max(0,remaining),currencyCode)} · Change {formatMoney(entries.reduce((sum,e)=>sum+(e.tenderedMinor===null?0:e.tenderedMinor-e.appliedMinor),0),currencyCode)}</Text>
  {customer&&loyaltyProgram?.isEnabled?<><TindioInput label="Loyalty points to redeem" keyboardType="number-pad" editable={!disabled&&!entries.length} value={points} onChangeText={value=>{setPoints(value);setMessage('');}} error={!loyalty.valid?'Check available points and the program minimum.':undefined}/><Text>Available for this sale: {loyalty.maximumPoints} points · {formatMoney(loyalty.redemptionMinor,currencyCode)} applied</Text></>:null}
  {remaining>0?<><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{methods.map(m=><TindioButton key={m.id} disabled={disabled} variant={m.id===methodId?'primary':'secondary'} onPress={()=>{setMethodId(m.id);setAmount(moneyInput(remaining));setReference('');setNote('');}}>{m.name}</TindioButton>)}</View>
   {!methods.length?<Text>No eligible payment method is configured for this store.</Text>:null}
   <TindioButton disabled={disabled} variant="secondary" onPress={()=>setSplit(v=>!v)}>{split?'Split payment on':'Split payment'}</TindioButton>
   <TindioInput editable={!disabled} label={method?.type==='CASH'?'Cash received':'Payment amount'} keyboardType="decimal-pad" value={amount} onChangeText={setAmount}/>
   {method?.requiresReference?<TindioInput editable={!disabled} label="Required reference" maxLength={120} value={reference} onChangeText={setReference}/>:null}
   <TindioInput editable={!disabled} label="Payment note (optional)" maxLength={500} value={note} onChangeText={setNote}/>
   {method&&method.type!=='CASH'?<Text>Record this payment after it is confirmed through your payment provider.</Text>:null}
   <TindioButton disabled={disabled||!method||!loyalty.valid} onPress={add}>Add payment</TindioButton>
  </>:null}
  {entries.map((e,index)=><View key={index} style={{gap:4}}><Text>{e.method.name} · {formatMoney(e.appliedMinor,currencyCode)}{e.referenceNumber?' · '+e.referenceNumber:''}</Text><TindioButton disabled={disabled} variant="ghost" onPress={()=>{setEntries(current=>current.filter((_,i)=>i!==index));setMessage('');}}>{'Remove payment '+(index+1)}</TindioButton></View>)}
  <TindioButton disabled={disabled||remaining!==0||!loyalty.valid||!entries.length&&!loyalty.points} onPress={()=>void complete()}>Complete sale</TindioButton>{message?<Text accessibilityRole="alert">{message}</Text>:null}
 </View>;
}
