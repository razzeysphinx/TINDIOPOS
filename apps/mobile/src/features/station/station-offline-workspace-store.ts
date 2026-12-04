import * as Crypto from "expo-crypto";
import {z} from "zod";
import {stationOfflineWorkspaceSchema,type StationOfflineWorkspace} from "@tindio/contracts/station-offline-workspace";
import type {OfflineVerifierScope} from "../../../modules/tindio-offline-verifier";
import {getTindioDatabase} from "../../db/database";
import {secureStorage} from "../../lib/secure-storage";
const pointerSchema=z.strictObject({version:z.literal(1),organizationId:z.uuid(),deviceId:z.uuid(),manifestId:z.uuid(),verifierId:z.uuid(),sha256:z.string().regex(/^[a-f0-9]{64}$/),pinLength:z.number().int().min(6).max(12)});
export type PreparedOfflineWorkspace={pointer:z.infer<typeof pointerSchema>;workspace:StationOfflineWorkspace};
const key=(deviceId:string)=>"tindio.pos.offline-workspace."+deviceId;
export const offlineWorkspaceDigest=(json:string)=>Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,json);
export async function readPreparedOfflineWorkspace(deviceId:string):Promise<PreparedOfflineWorkspace|null>{
 const raw=await secureStorage.getItem(key(deviceId));if(raw===null)return null;
 const pointer=pointerSchema.parse(JSON.parse(raw));if(pointer.deviceId!==deviceId)throw Error("Saved offline scope needs review.");
 const row=await(await getTindioDatabase()).getFirstAsync<{workspace_json:string;workspace_sha256:string;organization_id:string;device_id:string;manifest_id:string}>("SELECT * FROM station_offline_workspaces WHERE verifier_id=?",pointer.verifierId);
 if(!row||row.organization_id!==pointer.organizationId||row.device_id!==deviceId||row.manifest_id!==pointer.manifestId||row.workspace_sha256!==pointer.sha256||await offlineWorkspaceDigest(row.workspace_json)!==pointer.sha256)throw Error("Saved offline items could not be verified. Connect to prepare them again. Saved sales are retained.");
 const workspace=stationOfflineWorkspaceSchema.parse(JSON.parse(row.workspace_json));
 if(workspace.organizationId!==pointer.organizationId||workspace.deviceId!==deviceId)throw Error("Saved offline scope changed.");
 return {pointer,workspace};
}
export async function persistPreparedOfflineWorkspace(workspace:StationOfflineWorkspace,scope:OfflineVerifierScope,pinLength:number){
 const w=stationOfflineWorkspaceSchema.parse(workspace);
 if(w.organizationId!==scope.organizationId||w.deviceId!==scope.deviceId||w.storeId!==scope.storeId||w.registerId!==scope.registerId||w.employeeId!==scope.employeeId||w.policyVersion!==scope.policyVersion||w.permissionVersion!==scope.permissionVersion)throw Error("Offline scope changed. Prepare again online.");
 const json=JSON.stringify(w),sha256=await offlineWorkspaceDigest(json),pointer=pointerSchema.parse({version:1,organizationId:w.organizationId,deviceId:w.deviceId,manifestId:scope.manifestId,verifierId:scope.verifierId,sha256,pinLength});
 const db=await getTindioDatabase();
 await db.withExclusiveTransactionAsync(async tx=>{
  const old=await tx.getFirstAsync<{workspace_sha256:string}>("SELECT workspace_sha256 FROM station_offline_workspaces WHERE verifier_id=?",scope.verifierId);
  if(old&&old.workspace_sha256!==sha256)throw Error("Existing offline items cannot be replaced.");
  if(!old)await tx.runAsync("INSERT INTO station_offline_workspaces(verifier_id,organization_id,device_id,manifest_id,workspace_json,workspace_sha256) VALUES(?,?,?,?,?,?)",scope.verifierId,w.organizationId,w.deviceId,scope.manifestId,json,sha256);
 });
 await secureStorage.setItem(key(w.deviceId),JSON.stringify(pointer));
 return {pointer,workspace:w};
}
