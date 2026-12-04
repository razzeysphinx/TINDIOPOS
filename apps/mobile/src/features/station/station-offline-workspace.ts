import {Platform} from "react-native";
import {stationOfflinePlatformEnabled} from "./station-platform-policy";
import {stationOfflineWorkspaceResponseSchema,STATION_OFFLINE_WORKSPACE_PATH} from "@tindio/contracts/station-offline-workspace";
import {getOfflineVerifierCapabilities,consumeOfflineTrustedTimeProof} from "../../../modules/tindio-offline-verifier";
import {mobileEnvironment} from "../../lib/env";
import type {MobileDeviceIdentity} from "../device/device-store";
import {canReleaseTransactionCustody} from "../offline/transaction-custody";
import {stationWorkspacePost,type StationBootstrap,type StationGrant} from "./station-api";
import {prepareStationOfflineAccess} from "./station-offline-preparation";
import {readPreparedStationOfflineManifest} from "./station-offline-store";
import {invalidatePreparedStationOfflineAccess} from "./station-offline-reconnect";
import {readPreparedOfflineWorkspace,persistPreparedOfflineWorkspace} from "./station-offline-workspace-store";
import {unlockPreparedStationOffline} from "./station-offline-session";
export type OfflinePreparationStatus={ready:boolean;reason:string};
export async function stationOfflinePreparationStatus(station:StationBootstrap):Promise<OfflinePreparationStatus>{
 if(!stationOfflinePlatformEnabled(Platform.OS))return {ready:false,reason:"Offline selling is unavailable on this platform. Connect to sell."};
 if(!mobileEnvironment.stationOfflineWorkspaceEnabled)return {ready:false,reason:"Offline selling is not enabled for this app."};
 if(station.policy.mode!=="INDIVIDUAL_OPERATOR_PIN"||station.policy.pinMinLength<6||!station.policy.offlineUnlockEnabled)return {ready:false,reason:"This register is not configured for offline PIN access."};
 const caps=await getOfflineVerifierCapabilities();
 if(!caps.offlineUnlockAvailable||!caps.trustedTimeAvailable||!caps.rollbackResistantCounterAvailable||!caps.hardwareBackedKeyAvailable)return {ready:false,reason:"Secure offline access is unavailable on this device."};
 if(!mobileEnvironment.offlineManifestKeyId||!mobileEnvironment.offlineManifestPublicKeySpkiBase64)return {ready:false,reason:"Offline access needs to be configured for this app."};
 return {ready:true,reason:"Cash only. Eligible items must be prepared for this register."};
}
export async function prepareStationOfflineWorkspace(identity:MobileDeviceIdentity,station:StationBootstrap,grant:StationGrant,pin:string,isCurrent:()=>boolean=()=>true){
 if(!isCurrent())throw Error("Offline preparation was cancelled.");
 const status=await stationOfflinePreparationStatus(station);if(!status.ready)throw Error(status.reason);
 if(!/^[0-9]{6,12}$/.test(pin)||pin.length<station.policy.pinMinLength||grant.operator.kind!=="INDIVIDUAL_OPERATOR")throw Error("Choose a 6–12 digit offline PIN.");
 const custody=await canReleaseTransactionCustody(identity.organizationId);if(!custody.ok)throw Error(custody.message);
 const raw=await stationWorkspacePost(STATION_OFFLINE_WORKSPACE_PATH,identity,{grant:grant.grant});
 const workspace=stationOfflineWorkspaceResponseSchema.parse(raw).workspace;
 if(workspace.employeeId!==grant.operator.employeeId||workspace.operatorSessionId!==grant.sessionId||workspace.policyId!==station.policy.id||workspace.policyVersion!==station.policy.version||workspace.storeId!==station.storeId||workspace.registerId!==station.registerId)throw Error("Register access changed. Prepare again online.");
 let prepared=false;
 try{
  const scope=await prepareStationOfflineAccess(identity,grant,pin);prepared=true;
  const proof=await consumeOfflineTrustedTimeProof(scope);
  if(proof.attestationId!==scope.trustedTimeAttestationId||proof.trustedTimeSec>=scope.expiresAtSec||Math.abs(proof.trustedTimeSec-Date.parse(workspace.preparedAt)/1000)>120)throw Error("Offline preparation could not be verified. Retry online.");
  if(!isCurrent())throw Error("Offline preparation was cancelled.");
  const saved=await persistPreparedOfflineWorkspace(workspace,scope,pin.length);
  if(!isCurrent())throw Error("Offline preparation was cancelled.");
  return saved;
 }catch(error){if(prepared)await invalidatePreparedStationOfflineAccess(identity,"WORKSPACE_PREPARATION_FAILED").catch(()=>undefined);throw error;}
}
export async function inspectPreparedOfflineEntry(identity:MobileDeviceIdentity){
 if(!stationOfflinePlatformEnabled(Platform.OS)||!mobileEnvironment.stationOfflineWorkspaceEnabled)return null;
 const caps=await getOfflineVerifierCapabilities();
 if(!caps.offlineUnlockAvailable||!caps.trustedTimeAvailable||!caps.rollbackResistantCounterAvailable||!caps.hardwareBackedKeyAvailable)return null;
 const manifest=await readPreparedStationOfflineManifest(identity.credential.deviceId);if(!manifest)return null;
 const proof=await consumeOfflineTrustedTimeProof(manifest.scope);
 if(proof.attestationId!==manifest.scope.trustedTimeAttestationId||proof.trustedTimeSec>=manifest.scope.expiresAtSec)return null;
 const prepared=await readPreparedOfflineWorkspace(identity.credential.deviceId);
 return prepared&&manifest.scope.verifierId===prepared.pointer.verifierId&&manifest.scope.manifestId===prepared.pointer.manifestId?prepared:null;
}
export async function unlockOfflineWorkspace(identity:MobileDeviceIdentity,pin:string){
 const prepared=await inspectPreparedOfflineEntry(identity);if(!prepared)throw Error("Connect to prepare offline access first.");
 const verified=await unlockPreparedStationOffline(identity,pin);if(!verified.ok)throw Error(verified.reason==="PIN_INVALID"?"That PIN was not accepted. Try again.":"Offline access is unavailable. Connect to TINDIO.");
 const {session}=verified,w=prepared.workspace;
 if(w.employeeId!==session.employeeId||w.organizationId!==session.organizationId||w.storeId!==session.storeId||w.registerId!==session.registerId||w.deviceId!==session.deviceId||w.policyId!==session.policyId||w.policyVersion!==session.policyVersion||w.permissionVersion!==session.permissionVersion)throw Error("Offline access changed. Connect to TINDIO.");
 return {...prepared,session};
}
