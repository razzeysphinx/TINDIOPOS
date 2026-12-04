import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {mobileEnvironment} from '../../lib/env';
import {readStationOutageAcceptance,invalidateStationOutagePermit} from '../../../modules/tindio-offline-verifier';
import {prepareStationOutage} from './station-outage-preparation';
import type {StationOutageContext} from './station-outage-store';
import {outageDraftItems} from './station-outage-cashier-custody';
import type {MobileDeviceIdentity} from '../device/device-store';
import type {StationGrant} from './station-api';
import type {WorkspaceDraft} from './station-workspace-store';
import {stationConnection} from './station-connection';
import {recoverStationOutagePermits} from './station-outage-recovery';

type Input={identity:MobileDeviceIdentity;grant:StationGrant;shiftId:string|null;loaded:boolean;canPrepare:boolean;
 isActive:()=>boolean;canTakeover:()=>boolean;draft:()=>WorkspaceDraft;onPaymentClose:()=>void;
 register?: (handler:(()=>boolean)|null)=>void};
export function useStationOutageCashier(input:Input){
 const [context,setContext]=useState<StationOutageContext|null>(null),[mode,setMode]=useState<'ONLINE'|'CHECKING'|'OFFLINE'>('ONLINE'),[status,setStatus]=useState(''),[attempt,setAttempt]=useState(0);
 const latest=useRef(input);
 const contextRef=useRef<StationOutageContext|null>(null),modeRef=useRef(mode);
 useLayoutEffect(()=>{latest.current=input;modeRef.current=mode;},[input,mode]);
 const register=input.register;
 const key=JSON.stringify([input.identity.organizationId,input.identity.credential.deviceId,input.grant.sessionId,input.shiftId]);
 useEffect(()=>{
  if(!mobileEnvironment.stationOutageEnabled||!input.loaded||!input.canPrepare||!input.shiftId||modeRef.current!=='ONLINE')return;
  let active=true,retry:ReturnType<typeof setTimeout>|undefined;
  void (async()=>{
   const recovered=await recoverStationOutagePermits(input.identity,input.grant);
   if(!active||!latest.current.isActive()||!latest.current.canPrepare)return;
   if(!recovered.ready){setStatus(recovered.message);if(recovered.waiting)retry=setTimeout(()=>{if(active&&modeRef.current==='ONLINE')setAttempt(value=>value+1);},5000);return;}
   const value=await prepareStationOutage(input.identity,input.grant,input.shiftId!);
   if(active&&latest.current.isActive()&&latest.current.canPrepare){contextRef.current=value;setContext(value);setStatus('Short-outage cash ready.');}
  })().catch(()=>{if(active){contextRef.current=null;setContext(null);setStatus('Offline cash is not prepared. Connect and retry preparation.');}});
  return()=>{active=false;if(retry)clearTimeout(retry);contextRef.current=null;invalidateStationOutagePermit();};
 // Authority belongs to this captured online session and shift, not each cart edit.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,input.loaded,input.canPrepare,attempt]);
 useEffect(()=>{
  if(!register)return;
  let subscribed=true;
  const fail=()=>{if(!subscribed)return;invalidateStationOutagePermit();stationConnection.report({organizationId:latest.current.identity.organizationId,deviceId:latest.current.identity.credential.deviceId,kind:'ACCESS_CHANGED'});};
  register(()=>{
   const value=contextRef.current,current=latest.current;
   if(!value||modeRef.current!=='ONLINE'||!current.canTakeover())return false;
   try{outageDraftItems(value,current.draft());}catch{return false;}
   modeRef.current='CHECKING';setMode('CHECKING');current.onPaymentClose();
   void readStationOutageAcceptance(value.permit.permitId).then(proof=>{
    if(!subscribed||contextRef.current!==value)return;
    if(proof.processNonce!==value.permit.processNonce)throw Error('Outage scope changed.');
    modeRef.current='OFFLINE';setMode('OFFLINE');setStatus('Offline cash · saved on this device until sync.');
   }).catch(fail);
   return true;
  });
  return()=>{subscribed=false;register(null);};
 },[register,key]);
 useEffect(()=>{
  if(!context||!input.canPrepare)return;
  let active=true,checking=false;
  const timer=setInterval(()=>{
   if(checking)return;checking=true;
   void readStationOutageAcceptance(context.permit.permitId).catch(()=>{if(active){invalidateStationOutagePermit();contextRef.current=null;setContext(null);if(modeRef.current==='ONLINE')setAttempt(value=>value+1);else stationConnection.report({organizationId:input.identity.organizationId,deviceId:input.identity.credential.deviceId,kind:'ACCESS_CHANGED'});}}).finally(()=>{checking=false;});
  },mode==='OFFLINE'?1000:5000);
  return()=>{active=false;clearInterval(timer);};
 },[mode,context,input.identity,input.canPrepare]);
 return {context,mode,status,offline:mode!=='ONLINE',checking:mode==='CHECKING',retry:()=>setAttempt(value=>value+1)};
}
