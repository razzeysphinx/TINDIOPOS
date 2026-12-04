import {isStationAccessDenial} from "@tindio/contracts/station-connectivity";
import type {PosStationPolicy} from "@tindio/contracts/station-operator";
import {deleteOfflineVerifier} from "../../../modules/tindio-offline-verifier";
import type {MobileDeviceIdentity} from "../device/device-store";
import {getTransactionCustodySummary} from "../offline/transaction-custody";
import {revalidateStationOfflineManifest,StationApiError} from "./station-api";
import {clearPreparedStationOfflineManifest,readPreparedStationOfflineManifest} from "./station-offline-store";
export async function invalidatePreparedStationOfflineAccess(identity:MobileDeviceIdentity,reason:string){
 const prepared=await readPreparedStationOfflineManifest(identity.credential.deviceId);
 if(!prepared)return {state:"NONE" as const};
 const custodyBefore=await getTransactionCustodySummary(identity.organizationId).catch(()=>null);
 await clearPreparedStationOfflineManifest(identity.credential.deviceId);
 try{await deleteOfflineVerifier(prepared.scope.verifierId);}catch{/* Manifest pointer is already unreachable; no financial data is removed. */}
 const custodyAfter=await getTransactionCustodySummary(identity.organizationId).catch(()=>null);
 return {state:"REVOKED" as const,reason,custodyBefore,custodyAfter};
}
export async function reconcilePreparedStationOfflineAccess(identity:MobileDeviceIdentity,policy?:PosStationPolicy){
 const prepared=await readPreparedStationOfflineManifest(identity.credential.deviceId);
 if(!prepared)return {state:"NONE" as const};
 if(policy&&(policy.mode!=="INDIVIDUAL_OPERATOR_PIN"||policy.pinMinLength<6||!policy.offlineUnlockEnabled))return invalidatePreparedStationOfflineAccess(identity,"POLICY_CHANGED");
 let result;
 try{result=await revalidateStationOfflineManifest(identity,prepared.scope.manifestId,prepared.scope.verifierId);}
 catch(error){
  if(error instanceof StationApiError&&isStationAccessDenial(error.reason))return invalidatePreparedStationOfflineAccess(identity,error.reason);
  throw error;
 }
 const matches=result.state==="CURRENT"&&result.manifestId===prepared.scope.manifestId&&result.verifierId===prepared.scope.verifierId
  &&result.policyVersion===prepared.scope.policyVersion&&result.permissionVersion===prepared.scope.permissionVersion
  &&result.revocationCheckpoint===prepared.scope.revocationCheckpoint&&Date.parse(result.expiresAt)===prepared.scope.expiresAtSec*1000;
 return matches&&result.state==="CURRENT"?{state:"CURRENT" as const,expiresAt:result.expiresAt}:invalidatePreparedStationOfflineAccess(identity,result.state==="REVOKE"?result.reason:"AUTHORITATIVE_MISMATCH");
}
