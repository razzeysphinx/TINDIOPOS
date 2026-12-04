import {stationOfflineWorkspaceRequestSchema,stationOfflineWorkspaceResponseSchema} from "@tindio/contracts/station-offline-workspace";
import {authorizeStationOperator} from "./station-authorize.js";
import type {StationDiscoveryDependencies} from "./station-discovery-owned.js";
type Dependencies=StationDiscoveryDependencies&{signingKeyHex:string|undefined;enabled:boolean};
const reply=(body:object,status:number)=>Response.json(body,{status,headers:{"cache-control":"private, no-store"}});
export async function handleOwnedStationOfflineWorkspace(request:Request,d:Dependencies){
 if(!d.enabled)return reply({ok:false,reason:"SERVICE_UNAVAILABLE"},503);
 if(request.method!=="POST")return reply({ok:false,reason:"INVALID_REQUEST"},405);
 let raw:unknown;try{raw=await request.json();}catch{return reply({ok:false,reason:"INVALID_REQUEST"},400);}
 const input=stationOfflineWorkspaceRequestSchema.safeParse(raw);if(!input.success)return reply({ok:false,reason:"INVALID_REQUEST"},400);
 const auth=await authorizeStationOperator(input.data,["sales.create","payments.accept"],d);
 if(!auth.ok)return reply({ok:false,reason:auth.reason},403);
 const p=auth.principal;if(p.kind!=="INDIVIDUAL_OPERATOR")return reply({ok:false,reason:"OFFLINE_UNLOCK_UNAVAILABLE"},403);
 try{
  const result=await d.rpc("get_pos_station_offline_workspace_v1",{target_organization_id:p.organizationId,target_device_id:p.deviceId,target_secret:input.data.device.secret,target_app_version:input.data.device.appVersion,target_session_id:p.sessionId});
  const parsed=stationOfflineWorkspaceResponseSchema.safeParse(result);
  if(!parsed.success){const reason=result&&typeof result==="object"&&"reason" in result?result.reason:null;return reply({ok:false,reason:reason==="OFFLINE_WORKSPACE_UNAVAILABLE"||reason==="OFFLINE_UNLOCK_UNAVAILABLE"?reason:"SERVICE_UNAVAILABLE"},503);}
  const w=parsed.data.workspace;
  if(w.organizationId!==p.organizationId||w.deviceId!==p.deviceId||w.storeId!==p.storeId||w.registerId!==p.registerId||w.employeeId!==p.employeeId||w.operatorSessionId!==p.sessionId||w.policyId!==auth.grant.policyId||w.policyVersion!==auth.grant.policyVersion||w.permissionVersion!==auth.grant.permissionVersion)return reply({ok:false,reason:"SERVICE_UNAVAILABLE"},503);
  return reply(parsed.data,200);
 }catch{return reply({ok:false,reason:"SERVICE_UNAVAILABLE"},503);}
}
