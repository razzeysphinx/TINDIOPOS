import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState,BackHandler,Text} from 'react-native';
import type {RequestManagerApprovalValues} from '@tindio/contracts/approval-control';import type {OwnerAccessResult} from '@tindio/contracts/owner-access';
import {prepareActionApproval,checkActionApproval,verifyActionManager} from './action-approval-api';import {ownerAccess} from './owner-access-api';
import {TindioScreen} from '../../ui/tindio-screen';import {TindioButton} from '../../ui/tindio-button';import {TindioInput} from '../../ui/tindio-input';

type Challenge=NonNullable<Extract<OwnerAccessResult,{ok:true}>['challenge']>;
export type ActionApprovalServices={prepare:typeof prepareActionApproval;status:typeof checkActionApproval;verify:typeof verifyActionManager;owner:typeof ownerAccess};
export function ActionApprovalScreen({organizationId,request,summary,onExecute,onCancel,initialRequestId=null,initialSubmitted=false,onPrepared,services}:{services?:Partial<ActionApprovalServices>;initialRequestId?:string|null;initialSubmitted?:boolean;onPrepared?:(requestId:string)=>Promise<void>;organizationId:string;request:RequestManagerApprovalValues;summary:string;onExecute:(requestId:string|null)=>Promise<boolean>;onCancel:()=>void}){
 const [requestId,setRequestId]=useState<string|null>(initialRequestId),[decision,setDecision]=useState('REVIEW'),[employee,setEmployee]=useState(''),[pin,setPin]=useState(''),[challenge,setChallenge]=useState<Challenge|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[submitted,setSubmitted]=useState(initialSubmitted);
 const active=useRef(false),live=useRef(false),epoch=useRef(0),sent=useRef(initialSubmitted),cancelRef=useRef(onCancel),busyRef=useRef(false);
 const invalidate=useCallback(()=>{epoch.current++;},[]);
 useEffect(()=>{cancelRef.current=onCancel;},[onCancel]);
 useEffect(()=>{live.current=true;const blur=AppState.addEventListener('blur',()=>{invalidate();setPin('');setChallenge(null);});const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(!sent.current&&!busyRef.current)cancelRef.current();return true;});return()=>{live.current=false;invalidate();blur.remove();back.remove();};},[invalidate]);
 async function run(mode:'prepare'|'status'|'manager'|'owner'|'retry'){
  if(active.current)return;active.current=true;busyRef.current=true;const started=epoch.current;const current=()=>live.current&&epoch.current===started;setBusy(true);setMessage('');setPin('');
  async function execute(id:string|null){if(!current())return;sent.current=true;setSubmitted(true);if(!await onExecute(id)&&current())setMessage('Execution is not confirmed. Retry only this unchanged action or verify its receipt/shift record.');}
  try{
   if(mode==='retry'){await execute(requestId);return;}
   if(mode==='prepare'){
    const result=await (services?.prepare??prepareActionApproval)(organizationId,request);if(!current())return;
    if(!result.ok){setDecision('DENIED');setMessage(result.message);return;}
    if(result.decision==='ALLOWED'){setDecision('ALLOWED');await execute(null);return;}
    if(!result.data.approvalRequestId)throw Error('The approval request identity is missing.');if(onPrepared)await onPrepared(result.data.approvalRequestId);if(!live.current)return;setRequestId(result.data.approvalRequestId);if(!current())return;setDecision('PENDING');setMessage(result.message);return;
   }
   if(!requestId)throw Error('Review the original action first.');
   if(mode==='manager'){const result=await (services?.verify??verifyActionManager)(organizationId,requestId,employee,pin);if(!current())return;if(!result.ok){setMessage(result.message);return;}}
   if(mode==='owner'){
    const result=await (services?.owner??ownerAccess)(organizationId,challenge?{ownerAction:'approve',approvalRequestId:requestId,challengeId:challenge.id,digest:challenge.digest,pin}:{ownerAction:'challenge',approvalRequestId:requestId});if(!current())return;if(!result.ok)throw Error('Owner approval unavailable or denied.');if(result.challenge){setChallenge(result.challenge);return;}setChallenge(null);
   }
   const status=await (services?.status??checkActionApproval)(organizationId,requestId);if(!current())return;if(!status.ok)throw Error(status.message);setDecision(status.status);if(status.status==='APPROVED')await execute(requestId);else setMessage('Approval status: '+status.status.toLowerCase());
  }catch(error){if(current())setMessage(error instanceof Error?error.message:'Approval unavailable. Keep the original action.');}
  finally{active.current=false;busyRef.current=false;if(live.current)setBusy(false);}
 }
 return <TindioScreen scroll><Text accessibilityRole="header" style={{fontSize:24,fontWeight:'700'}}>Review {request.operationCode==='sales.refund'?'refund':'pay-out'}</Text><Text>{summary}</Text><Text>{request.reason}</Text>
  {submitted?<><Text>The original action and key are frozen until its outcome is confirmed.</Text><TindioButton disabled={busy} onPress={()=>void run('retry')}>Retry original action</TindioButton></>:<>
   {!requestId?<TindioButton disabled={busy||decision==='DENIED'} onPress={()=>void run('prepare')}>Continue action review</TindioButton>:<>
    <TindioButton disabled={busy} onPress={()=>void run('status')}>Check approval</TindioButton><Text>An authorized manager can approve in Back Office or verify this action here. Routine POS PIN does not approve sensitive actions.</Text>
    <TindioInput editable={!busy} label="Manager employee number" autoCapitalize="characters" value={employee} onChangeText={setEmployee} maxLength={32}/><TindioInput editable={!busy} label={challenge?'Fresh owner approval PIN':'Fresh manager approval PIN'} secureTextEntry keyboardType="number-pad" autoComplete="off" maxLength={12} value={pin} onChangeText={value=>setPin(value.replace(/\D/g,''))}/>
    <TindioButton disabled={busy||!employee||!/^\d{6,12}$/.test(pin)} onPress={()=>void run('manager')}>Verify manager approval</TindioButton>
    <TindioButton variant="secondary" disabled={busy||!!challenge&&!/^\d{6,12}$/.test(pin)} onPress={()=>void run('owner')}>{challenge?'Confirm owner approval':'Review owner approval'}</TindioButton>
   </>}
   <TindioButton variant="ghost" disabled={busy} onPress={onCancel}>Return without submitting</TindioButton>
  </>}{message?<Text accessibilityRole="alert">{message}</Text>:null}
 </TindioScreen>;
}
