import {stationOutagePermitSchema} from '@tindio/contracts/station-outage';
import {getTindioDatabase} from '../../db/database';
import {listUnresolvedOutboxEvents} from '../../db/outbox';
import {invalidateStationOutagePermit} from '../../../modules/tindio-offline-verifier';
import {mobileEnvironment} from '../../lib/env';
import type {MobileDeviceIdentity} from '../device/device-store';
import {syncStationOfflineOutboxBatches} from '../outbox/outbox-sync';
import {closeStationOutagePermit,inspectStationOutageRecovery,StationApiError,type StationGrant} from './station-api';
import {readStationOutageClosure} from './station-outage-store';

// Recovery reads persisted evidence; it never installs it as live process authority.
export async function recoverStationOutagePermits(identity:MobileDeviceIdentity,grant:StationGrant):Promise<{ready:boolean;message:string;waiting?:boolean}>{
 const db=await getTindioDatabase(),org=identity.organizationId,device=identity.credential.deviceId;
 const locals=await db.getAllAsync<{permit_id:string;claims_json:string}>("SELECT permit_id,claims_json FROM station_outage_permits WHERE organization_id=? AND device_id=? AND state='OPEN'",org,device);
 const unresolved=await listUnresolvedOutboxEvents(org,device);
 const hasOutage=unresolved.some(row=>row.payload.offline.outage!==undefined);
 if(!mobileEnvironment.stationOutageEnabled&&!locals.length&&!hasOutage)return {ready:false,message:''};
 if(grant.operator.kind!=='INDIVIDUAL_OPERATOR')throw Error('The original employee must recover saved outage sales.');
 if(hasOutage){
  await syncStationOfflineOutboxBatches(org,device);
  if((await listUnresolvedOutboxEvents(org,device)).length)throw Error('Saved sales need synchronization or review before another payment.');
 }
 let open;
 try{open=await inspectStationOutageRecovery(identity,grant);}catch(e){if(!locals.length&&!hasOutage)return {ready:false,message:'Offline cash is not prepared. Online selling remains available.'};throw e;}
 const candidates=[...locals.map(row=>row.permit_id),...(open.permit&&!locals.some(row=>row.permit_id===open.permit!.permitId)?[open.permit.permitId]:[])];
 for(const permitId of candidates){
  const remote=open.permit?.permitId===permitId?open:await inspectStationOutageRecovery(identity,grant,permitId);
  const p=remote.permit;if(!p)throw Error('Saved outage authority needs review.');
  const local=locals.find(row=>row.permit_id===permitId);
  if(local&&JSON.stringify(stationOutagePermitSchema.parse(JSON.parse(local.claims_json)))!==JSON.stringify(p))throw Error('Saved outage evidence differs from its original server record.');
  invalidateStationOutagePermit();
  const closure=local?await readStationOutageClosure(p):{permitId,acceptedEvents:[],acceptedTotalMinor:0};
  if(!local&&(remote.usedSales!==0||(await listUnresolvedOutboxEvents(org,device)).length))throw Error('Missing original local outage evidence needs review.');
  const expected=remote.events.map(e=>({eventId:e.eventId,idempotencyKey:e.idempotencyKey})).sort((a,b)=>a.eventId.localeCompare(b.eventId));
  const actual=closure.acceptedEvents.toSorted((a,b)=>a.eventId.localeCompare(b.eventId));
  if(remote.events.some(e=>e.state!=='APPLIED')||JSON.stringify(actual)!==JSON.stringify(expected)||closure.acceptedTotalMinor!==remote.usedTotalMinor)throw Error('The original outage sale inventory needs review.');
  if(remote.state==='OPEN'){
   try{await closeStationOutagePermit(identity,grant,closure);}
   catch(e){if(e instanceof StationApiError&&e.reason==='OUTAGE_STILL_ACTIVE')return {ready:false,waiting:true,message:'Online sales are available. The earlier offline allowance must expire before it can be replaced.'};throw e;}
  }
  if(local){const updated=await db.runAsync("UPDATE station_outage_permits SET state='CLOSED' WHERE permit_id=? AND organization_id=? AND device_id=? AND used_sales=? AND used_total_minor=?",permitId,org,device,remote.usedSales,remote.usedTotalMinor);if(updated.changes!==1)throw Error('Outage recovery changed. Keep the saved evidence.');}
 }
 return {ready:true,message:''};
}
