import {z} from "zod";
import {posOfflineManifestSuccessSchema} from "@tindio/contracts/station-offline";
import type {OfflineVerifierScope} from "../../../modules/tindio-offline-verifier";
import {secureStorage} from "../../lib/secure-storage";
export type PreparedStationOfflineManifest={version:1;manifest:string;keyId:string;scope:OfflineVerifierScope;preparedAt:string};
const scopeSchema=z.strictObject({
 manifestId:z.uuid(),organizationId:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),deviceId:z.uuid(),employeeId:z.uuid(),verifierId:z.uuid(),
 policyVersion:z.number().int().positive().safe(),permissionVersion:z.number().int().positive().safe(),revocationCheckpoint:z.number().int().nonnegative().safe(),
 trustedTimeAttestationId:z.string().min(16).max(512),trustedTimeMinimumSequence:z.number().int().nonnegative().safe(),
 expiresAtSec:z.number().int().positive().safe(),manifestSha256:z.string().regex(/^[0-9a-f]{64}$/),
});
const storedSchema=z.strictObject({version:z.literal(1),manifest:z.string(),keyId:z.string(),scope:scopeSchema,preparedAt:z.iso.datetime({offset:true})});
const key=(deviceId:string)=>"tindio.pos.offline-manifest."+deviceId;
function validate(deviceId:string,value:unknown):PreparedStationOfflineManifest{
 const parsed=storedSchema.safeParse(value);
 if(!parsed.success||parsed.data.scope.deviceId!==deviceId)throw new Error("Saved offline access could not be verified. Reconnect and ask an authorized manager for help. Saved transactions are retained.");
 const v=parsed.data;
 posOfflineManifestSuccessSchema.parse({ok:true,manifest:v.manifest,manifestId:v.scope.manifestId,expiresAt:new Date(v.scope.expiresAtSec*1000).toISOString(),verifierId:v.scope.verifierId,keyId:v.keyId});
 return v;
}
export async function readPreparedStationOfflineManifest(deviceId:string){
 const raw=await secureStorage.getItem(key(deviceId));if(raw===null)return null;
 try{return validate(deviceId,JSON.parse(raw));}
 catch{throw new Error("Saved offline access could not be read. Reconnect and ask an authorized manager for help. Saved transactions are retained.");}
}
export async function writePreparedStationOfflineManifest(deviceId:string,value:PreparedStationOfflineManifest){
 const valid=validate(deviceId,value);await secureStorage.setItem(key(deviceId),JSON.stringify(valid));
}
export async function clearPreparedStationOfflineManifest(deviceId:string){await secureStorage.removeItem(key(deviceId));}
